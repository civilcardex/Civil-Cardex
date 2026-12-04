-- Clasificación: REQUERIDA POR EL BACKEND — ronda de remediación H-02 (2026-12-04).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- RESERVA DE CREACIÓN DE LA TRANSACCIÓN: dos requests paralelas de crear-checkout podían
-- pasar juntas el paso de orden reutilizable con la MISMA orden 'pendiente' sin txn,
-- llamar AMBAS a Paddle y dejar DOS transacciones cobrables para una orden (solo una
-- ganaba el UPDATE de vinculación; la perdedora respondía 500 con un cobro huérfano
-- flotando). Ahora la creación está RESERVADA en la fila de la orden:
--
--   creacion_estado  'preparando' (una request la está creando AHORA) · 'vinculada'
--                    (ya hay txn atada) · 'rechazada' · 'incierto' (red murió sin
--                    respuesta: puede existir una txn huérfana que conciliar) · NULL
--                    (orden vieja o primera creación).
--   creacion_en      cuándo se tomó el estado — la FRESCURA se juzga con el RELOJ DE LA
--                    BD (now()): los relojes de las edge functions no son de confianza.
--   creacion_detalle jsonb de auditoría (url del checkout, motivo del rechazo…).
--
-- RPCs (solo service_role; el único canal es la edge function crear-checkout):
--   · reservar_creacion_transaccion(ref, txn_conocido default null) → jsonb
--       vinculada → {"estado":"vinculada","txn_id":…}      (ya hay txn: devuélvela)
--       preparando fresca (< 60 s) → {"estado":"preparando"}  (OTRA request va en camino:
--         el cliente recibe 409 creacion_en_curso y reintenta solo)
--       preparando vencida / incierto / rechazada / NULL → la reserva se TOMA (set
--         'preparando' + reloj) y responde conciliar si hay motivo para buscar una txn
--         huérfana (txn_id ya atado, o un intento previo que murió sin respuesta) o
--         reservada si es la primera creación (nada que conciliar).
--       txn_conocido: si el caller ya recuperó el txn por otro canal, lo ADOPTA de una
--         vez (atómico con la reserva).
--   · vincular_creacion_orden(ref, txn, detalle) → ata el txn (creacion_estado
--     'vinculada'); SOLO acepta la condición estado='pendiente' y un txn_id previo igual
--     (distinto → excepción 'txn_distinto': jamás se pisa el txn de otra request).
--   · liberar_creacion_orden(ref, estado in ('rechazada','incierto'), detalle) → suelta la
--     reserva; 'rechazada' sobre una orden pendiente sin txn TAMBIÉN la anula (misma
--     semántica de 20261203000003: el rechazo definitivo no consume el cap de intenciones).
--
-- Consumidores del estado: confirmar_pago_paddle y el webhook NO leen creacion_* (la
-- activación sigue gobernada por estado + txn_id); cerrar_avisos_agotados lee estado
-- actual → una orden que pasa revision→aprobado deja de contar gratis.
-- Re-ejecutable. Dollar-quoting anónimo ($$) por compatibilidad con PGlite. Regla del
-- repo: redefine deployment_schema_version() (gate de deploy, scripts/schemaGate.mjs).
begin;

-- ═══ 1) Columnas de reserva en app_pagos ═══════════════════════════════════════════════
alter table public.app_pagos add column if not exists creacion_estado text;
alter table public.app_pagos add column if not exists creacion_en timestamptz;
alter table public.app_pagos add column if not exists creacion_detalle jsonb;

-- Nombre de CHECK estable (patrón 20261023000000): se borra CUALQUIER check previo sobre
-- la columna y se recrea. (Dollar-quoting anónimo sin etiqueta: el replay de PGlite en los
-- tests no soporta etiquetas de dollar-quoting.)
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.app_pagos'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%creacion_estado%'
  loop
    execute format('alter table public.app_pagos drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.app_pagos
  add constraint app_pagos_creacion_estado_check
  check (creacion_estado in ('preparando', 'vinculada', 'rechazada', 'incierto'));

-- ═══ 2) reservar_creacion_transaccion: UNA sola request crea la transacción ═══════════
-- El FOR UPDATE serializa: la segunda request concurrente ESPERA aquí y al re-evaluar lee
-- 'preparando' fresca (o 'vinculada') → nunca dos creaciones para la misma orden.
create or replace function public.reservar_creacion_transaccion(
  p_referencia text,
  p_txn_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pago public.app_pagos%rowtype;
  v_previo text;
begin
  if p_referencia is null or btrim(p_referencia) = '' then
    raise exception 'pago_no_encontrado';
  end if;

  select * into v_pago from public.app_pagos where referencia = p_referencia for update;
  if not found then raise exception 'pago_no_encontrado'; end if;
  -- Reservar es operación de CHECKOUT: las órdenes que ya salieron de 'pendiente'
  -- (aprobada por el webhook, en revisión, anulada) ya no crean transacciones.
  if v_pago.estado <> 'pendiente' then raise exception 'orden_no_reservable'; end if;

  -- El caller ya conoce el txn (lo recuperó por otro canal): adóptalo con la reserva.
  if p_txn_id is not null and btrim(p_txn_id) <> '' and v_pago.txn_id is null then
    update public.app_pagos
      set txn_id = p_txn_id, creacion_estado = 'vinculada', creacion_en = now()
      where id = v_pago.id;
    return jsonb_build_object('estado', 'vinculada', 'txn_id', p_txn_id);
  end if;

  if v_pago.creacion_estado = 'vinculada' then
    return jsonb_build_object('estado', 'vinculada', 'txn_id', v_pago.txn_id);
  end if;
  -- Frescura con el RELOJ DE LA BD: una reserva de hace < 60 s sigue viva (el fetch del
  -- edge vence a los 20 s; el margen cubre reintentos internos de red).
  if v_pago.creacion_estado = 'preparando'
     and v_pago.creacion_en > now() - interval '60 seconds' then
    return jsonb_build_object('estado', 'preparando');
  end if;

  -- Reserva vencida, incierta, rechazada o primera vez: TOMA la reserva.
  v_previo := v_pago.creacion_estado;
  update public.app_pagos
    set creacion_estado = 'preparando', creacion_en = now()
    where id = v_pago.id;

  if v_pago.txn_id is not null then
    -- Hay txn atada sin estado 'vinculada' (p. ej. atada por el webhook): concilia.
    return jsonb_build_object('estado', 'conciliar', 'txn_id', v_pago.txn_id, 'previo', v_previo);
  end if;
  if v_previo is not null then
    -- Un intento previo murió sin respuesta (incierto) o su reserva venció: puede existir
    -- una txn huérfana en Paddle → el edge concilia ANTES de crear otra.
    return jsonb_build_object('estado', 'conciliar', 'txn_id', null, 'previo', v_previo);
  end if;
  return jsonb_build_object('estado', 'reservada');
end;
$$;
revoke execute on function public.reservar_creacion_transaccion(text, text)
  from public, anon, authenticated;
grant execute on function public.reservar_creacion_transaccion(text, text) to service_role;

-- ═══ 3) vincular_creacion_orden: ata el txn ganador ═══════════════════════════════════
create or replace function public.vincular_creacion_orden(
  p_referencia text,
  p_txn_id text,
  p_detalle jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pago public.app_pagos%rowtype;
begin
  if p_referencia is null or p_txn_id is null or btrim(p_txn_id) = '' then
    raise exception 'vinculo_incompleto';
  end if;

  select * into v_pago from public.app_pagos where referencia = p_referencia for update;
  if not found then raise exception 'pago_no_encontrado'; end if;
  -- NUNCA se pisa el txn de otra request: si la orden ya lleva OTRO txn, error claro.
  if v_pago.txn_id is not null and v_pago.txn_id <> p_txn_id then
    raise exception 'txn_distinto';
  end if;

  update public.app_pagos
    set txn_id = p_txn_id,
        creacion_estado = 'vinculada',
        creacion_en = now(),
        creacion_detalle = coalesce(p_detalle, '{}'::jsonb)
    where id = v_pago.id and estado = 'pendiente';
  if not found then
    -- El webhook ganó la carrera y aprobó la orden con ESTE txn: la vinculación ya es
    -- efectiva (mismo txn) → éxito; con otro estado/txn sí es un conflicto real.
    if v_pago.estado = 'aprobado' and v_pago.txn_id = p_txn_id then
      return jsonb_build_object('estado', 'vinculada', 'txn_id', p_txn_id);
    end if;
    raise exception 'orden_no_pendiente';
  end if;
  return jsonb_build_object('estado', 'vinculada', 'txn_id', p_txn_id);
end;
$$;
revoke execute on function public.vincular_creacion_orden(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.vincular_creacion_orden(text, text, jsonb) to service_role;

-- ═══ 4) liberar_creacion_orden: suelta la reserva (y anula si el rechazo es definitivo) ═
create or replace function public.liberar_creacion_orden(
  p_referencia text,
  p_estado text,
  p_detalle jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pago public.app_pagos%rowtype;
  v_anulada boolean := false;
begin
  if p_estado not in ('rechazada', 'incierto') then
    raise exception 'estado_liberacion_invalido';
  end if;

  select * into v_pago from public.app_pagos where referencia = p_referencia for update;
  if not found then raise exception 'pago_no_encontrado'; end if;

  if p_estado = 'rechazada' and v_pago.estado = 'pendiente' and v_pago.txn_id is null then
    -- Rechazo DEFINITIVO de la pasarela sobre una orden sin txn: anula (NO consume el cap
    -- de intenciones/h — registrar_intencion_pago solo cuenta 'pendiente') y el siguiente
    -- intento del usuario abre orden nueva.
    update public.app_pagos
      set estado = 'anulada',
          creacion_estado = 'rechazada',
          creacion_en = now(),
          creacion_detalle = coalesce(p_detalle, '{}'::jsonb)
      where id = v_pago.id;
    v_anulada := true;
  else
    -- 'incierto' (o rechazo sobre una orden ya cobrada/aprobada por el webhook: solo deja
    -- la marca de creación — el estado de la orden lo gobierna el circuito de pagos).
    update public.app_pagos
      set creacion_estado = p_estado,
          creacion_en = now(),
          creacion_detalle = coalesce(p_detalle, '{}'::jsonb)
      where id = v_pago.id;
  end if;
  return jsonb_build_object(
    'creacion_estado', p_estado,
    'estado', case when v_anulada then 'anulada' else v_pago.estado end
  );
end;
$$;
revoke execute on function public.liberar_creacion_orden(text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.liberar_creacion_orden(text, text, jsonb) to service_role;

-- ═══ 5) Índice de auditoría: rastrear reservas por orden ya es por PK; índice por estado ═
create index if not exists app_pagos_creacion_idx
  on public.app_pagos (creacion_estado, creacion_en);

-- ═══ 6) Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261204000001::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                              -- 20261204000001
-- Orden pendiente nueva → reserva:
-- select public.reservar_creacion_transaccion('ref');                     -- {"estado":"reservada"}
-- Segunda reserva inmediata (paralela simulada) → ocupada:
-- select public.reservar_creacion_transaccion('ref');                     -- {"estado":"preparando"}
-- El ganador vincula:
-- select public.vincular_creacion_orden('ref', 'txn_01...', '{"url":"…"}'); -- {"estado":"vinculada",…}
-- Reintento del perdedor → recupera el txn:
-- select public.reservar_creacion_transaccion('ref');                     -- {"estado":"vinculada","txn_id":"txn_01…"}
-- Rechazo definitivo anula:
-- select public.liberar_creacion_orden('ref2', 'rechazada');              -- {"estado":"anulada",…}
-- Vincular otro txn sobre una orden ya vinculada → error:
-- select public.vincular_creacion_orden('ref', 'txn_otro');               -- excepción txn_distinto
