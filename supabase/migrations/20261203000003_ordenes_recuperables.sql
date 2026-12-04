-- Clasificación: REQUERIDA POR EL BACKEND — ronda 2 de suscripciones/pagos (2026-12-03).
-- 6 piezas en una migración:
--   1) Órdenes reutilizables: estado 'anulada' en app_pagos (crear-checkout anula la fila
--      cuando Paddle rechaza la transacción; una 'anulada' NO cuenta para el cap de
--      5 intenciones/h — el usuario puede reintentar sin quedar bloqueado).
--   2) Registro de eventos de webhook: tabla app_webhook_eventos + RPC
--      registrar_evento_webhook (idempotente por event_id, marca duplicados). Los
--      cobros inválidos ya no dejan 200 silenciosos: estado 'revision' + motivo_revision.
--   3) Sellado de entorno: registrar_intencion_pago sella paddle_entorno AL INSERTAR
--      (parámetro p_entorno que pasa el edge desde PADDLE_API_BASE) y
--      confirmar_pago_paddle exige que el entorno del webhook coincida con el de la orden
--      (históricas sin entorno: solo production activa). verificar-pago reporta el entorno.
--   4) Portal por titular: app_paddle_customers.user_id (nullable, FK auth.users) + backfill
--      desde pagos aprobados; el vínculo definitivo lo establece confirmar_pago_paddle.
--   5) Correo de pago fallido: columna detalle en app_subscription_emails +
--      cerrar_avisos_agotados() para dejar rastro final de avisos que salen de su ventana
--      sin enviarse (el edge cierra con 'cobro_exitoso' cuando el cobro ya entró).
--   6) Permisos: revokes explícitos a authenticated de los RPC de pago (defensa — solo
--      service_role los ejecuta vía las edge functions).
-- Re-ejecutable. NO toca la semántica de activación de activar_suscripciones (ronda 3
-- se ocupa de los tramos de vigencia).
--
-- Regla del repo: toda migración nueva redefine deployment_schema_version() (la consume
-- el gate de deploy, scripts/schemaGate.mjs, antes de publicar el cliente).
begin;

-- ═══ 1) Estado 'anulada' en el ledger de pagos ══════════════════════════════════════════
-- El nombre del CHECK es estable (patrón 20261023000000): se borra CUALQUIER check sobre
-- estado y se recrea con el valor nuevo. (Dollar-quoting anónimo sin etiqueta: el replay
-- de PGlite en los tests no soporta etiquetas de dollar-quoting.)
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.app_pagos'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%estado%'
  loop
    execute format('alter table public.app_pagos drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.app_pagos
  add constraint app_pagos_estado_check
  check (estado in ('pendiente', 'aprobado', 'revision', 'anulada'));

-- Por qué pasó a revisión/anulación: rastro operable para soporte (el webhook lo escribe;
-- las filas históricas quedan null).
alter table public.app_pagos add column if not exists motivo_revision text;

-- ═══ 2) Registro de eventos de webhook ══════════════════════════════════════════════════
-- UNA fila por event_id de Paddle: el primer registro queda, los reintentos del mismo
-- evento actualizan resultado/detalle marcando duplicado. Sin grants de escritura a
-- roles de cliente: el único canal es el RPC (SECURITY DEFINER, service_role).
create table if not exists public.app_webhook_eventos (
  event_id text primary key,
  tipo_evento text not null,
  referencia text,
  txn_id text,
  occurred_at timestamptz,
  entorno text check (entorno in ('sandbox', 'production')),
  resultado text not null,
  detalle jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.app_webhook_eventos enable row level security;
revoke all on public.app_webhook_eventos from public, anon, authenticated;
grant select, insert, update on public.app_webhook_eventos to service_role;

create index if not exists app_webhook_eventos_referencia_idx
  on public.app_webhook_eventos (referencia, created_at desc);

-- Devuelve TRUE si el evento era nuevo; FALSE si ya estaba registrado (reintento de
-- Paddle). En duplicado marca detalle.duplicado = true y conserva el resultado anterior
-- como precedente; el edge registra el resultado FINAL tras procesar.
create or replace function public.registrar_evento_webhook(
  p_event_id text,
  p_tipo_evento text,
  p_resultado text,
  p_referencia text default null,
  p_txn_id text default null,
  p_occurred_at timestamptz default null,
  p_entorno text default null,
  p_detalle jsonb default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_duplicado boolean;
begin
  if p_event_id is null or p_tipo_evento is null or p_resultado is null then
    raise exception 'evento_incompleto';
  end if;
  select exists (
    select 1 from public.app_webhook_eventos where event_id = p_event_id
  ) into v_duplicado;

  insert into public.app_webhook_eventos as e
    (event_id, tipo_evento, resultado, referencia, txn_id, occurred_at, entorno, detalle)
  values (
    p_event_id, p_tipo_evento, p_resultado, p_referencia, p_txn_id, p_occurred_at, p_entorno,
    coalesce(p_detalle, '{}'::jsonb) || jsonb_build_object('duplicado', false)
  )
  on conflict (event_id) do update
    set tipo_evento = excluded.tipo_evento,
        resultado = excluded.resultado,
        referencia = coalesce(excluded.referencia, e.referencia),
        txn_id = coalesce(excluded.txn_id, e.txn_id),
        occurred_at = coalesce(excluded.occurred_at, e.occurred_at),
        entorno = coalesce(excluded.entorno, e.entorno),
        detalle = excluded.detalle || jsonb_build_object('duplicado', true);
  return not v_duplicado;
end;
$$;

-- ═══ 3) Sellado de entorno en la intención de pago ══════════════════════════════════════
-- Cuerpo vigente (20261006000000) + parámetro p_entorno (default null por compatibilidad):
-- el edge lo deriva de PADDLE_API_BASE y la orden nace con su entorno de pasarela; las
-- filas históricas con null quedan como origen incierto. Solo 'pendiente' cuenta para el
-- cap de 5/h: las 'anulada' (pasarela rechazó la transacción) NO consumen intentos.
create or replace function public.registrar_intencion_pago(
  p_uid uuid,
  p_referencia text,
  p_modulos text[],
  p_periodo text,
  p_monto bigint,
  p_puestos jsonb,
  p_entorno text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recientes bigint;
begin
  -- Serializa las intenciones del MISMO usuario (lock suelto al commit): dos
  -- requests paralelas ya no ven ambas el mismo count.
  perform pg_advisory_xact_lock(hashtextextended(p_uid::text, 0));

  -- Cap de intenciones VIVAS/h. Solo 'pendiente' cuenta: 'anulada' cerró por fallo de
  -- la pasarela y 'aprobado'/'revision' ya salieron de la ventana de compra.
  select count(*) into v_recientes
  from public.app_pagos
  where user_id = p_uid
    and estado = 'pendiente'
    and created_at > now() - interval '1 hour';
  if v_recientes >= 5 then
    return false;
  end if;

  if p_entorno is not null and p_entorno not in ('sandbox', 'production') then
    raise exception 'entorno_invalido';
  end if;

  insert into public.app_pagos
    (referencia, user_id, modulos, periodo, monto_centavos, moneda, estado,
     puestos_por_modulo, paddle_entorno)
  values
    (p_referencia, p_uid, p_modulos, p_periodo, p_monto, 'USD', 'pendiente',
     p_puestos, p_entorno);
  return true;
end;
$$;

-- ═══ 3b) confirmar_pago_paddle: candado de entorno + vínculo titular↔facturación ════════
-- Cambia el RETURN (void → text: el webhook registra el resultado), así que no aplica
-- create or replace — se suelta y se recrea (patrón de firma nueva). La llamada de 3
-- argumentos sigue válida vía el default de p_entorno (sin candado, compatibilidad).
-- Resultados: 'activado' | 'ya_vinculado' | 'entorno_distinto' | 'ignorado'.
drop function if exists public.confirmar_pago_paddle(text, text, text);
create function public.confirmar_pago_paddle(
  p_referencia text, p_txn_id text, p_customer_id text, p_entorno text default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_pago public.app_pagos%rowtype;
  v_estado0 text;
begin
  select * into v_pago
  from public.app_pagos
  where referencia = p_referencia and txn_id = p_txn_id
  for update;

  if not found or v_pago.estado not in ('pendiente', 'aprobado') then
    return 'ignorado';
  end if;

  -- Candado de entorno: el webhook solo activa órdenes de SU entorno. Históricas sin
  -- paddle_entorno (origen incierto) solo aceptan production. El rastro del rechazo lo
  -- deja el webhook en app_webhook_eventos (resultado 'entorno_distinto') — aquí no se
  -- activa nada.
  if p_entorno is not null then
    if v_pago.paddle_entorno is null then
      if p_entorno <> 'production' then
        return 'entorno_distinto';
      end if;
    elsif v_pago.paddle_entorno <> p_entorno then
      return 'entorno_distinto';
    end if;
  end if;

  v_estado0 := v_pago.estado;
  if v_pago.estado = 'pendiente' then
    perform public.activar_suscripciones(p_referencia, p_txn_id);
  end if;

  -- La orden ya tiene el ID que devolvió Paddle (idempotente: solo primer vínculo).
  update public.app_pagos
  set paddle_customer_id = p_customer_id
  where id = v_pago.id and estado = 'aprobado' and paddle_customer_id is null;

  -- Vínculo titular↔cliente de facturación (autoriza el portal): SOLO desde un pago
  -- confirmado, y solo si el espejo no tiene titular (nunca se reasigna).
  update public.app_paddle_customers
  set user_id = v_pago.user_id
  where entorno = coalesce(v_pago.paddle_entorno, p_entorno)
    and customer_id = p_customer_id
    and user_id is null;

  return case when v_estado0 = 'pendiente' then 'activado' else 'ya_vinculado' end;
end;
$$;

-- ═══ 4) Portal por titular: user_id en el espejo de facturación + backfill ══════════════
alter table public.app_paddle_customers
  add column if not exists user_id uuid references auth.users(id) on delete set null;

create index if not exists app_paddle_customers_usuario_idx
  on public.app_paddle_customers (entorno, user_id);

-- Backfill: cada (entorno, customer_id) hereda el titular de sus pagos aprobados, SOLO si
-- es único (dos titulares distintos compartiendo cliente → queda null y se audita a mano
-- con la consulta de conflictos del reporte de la ronda). Pagos con paddle_entorno null
-- (históricos de origen incierto) no backfillan ningún espejo.
update public.app_paddle_customers c
set user_id = v.uid
from (
  select paddle_entorno as entorno, paddle_customer_id as customer_id, min(user_id::text)::uuid as uid
  from public.app_pagos
  where estado = 'aprobado'
    and paddle_customer_id is not null
    and paddle_entorno is not null
  group by paddle_entorno, paddle_customer_id
  having count(distinct user_id) = 1
) v
where c.entorno = v.entorno
  and c.customer_id = v.customer_id
  and c.user_id is null;

-- ═══ 5) Cola de correos: detalle + barrido de avisos vencidos ═══════════════════════════
alter table public.app_subscription_emails
  add column if not exists detalle jsonb not null default '{}'::jsonb;

-- Deja el rastro FINAL de avisos de pago fallido que salieron de su ventana de reintento
-- (23 h desde el primer intento / 48 h desde el fallo) o cuyo pago ya no está pendiente
-- (revision/anulada — el caso 'aprobado' lo cierra el edge con 'cobro_exitoso'). Marca
-- enviado_en para que reclamar_correos_suscripcion jamás los recupere.
create or replace function public.cerrar_avisos_agotados()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cerrados bigint;
begin
  update public.app_subscription_emails c
  set enviado_en = now(),
      proveedor_id = case when p.estado in ('revision', 'anulada')
                        then 'pago_' || p.estado
                        else 'agotado_intentos' end,
      detalle = jsonb_build_object(
        'motivo', case when p.estado in ('revision', 'anulada')
                     then 'pago_' || p.estado
                     else 'ventana_agotada' end,
        'intentos', c.intentos)
  from public.app_pagos p
  where p.id = c.pago_id
    and c.enviado_en is null
    and c.tipo = 'pago_fallido'
    and (
      p.estado in ('revision', 'anulada')
      or (c.primer_intento_en is not null
          and c.primer_intento_en <= now() - interval '23 hours')
      or (c.fallo_en is not null and c.fallo_en <= now() - interval '48 hours')
    );
  get diagnostics v_cerrados = row_count;
  return v_cerrados::integer;
end;
$$;

-- ═══ 6) Permisos: solo service_role ejecuta la familia de pago (defensa explícita) ══════
revoke execute on function
  public.registrar_intencion_pago(uuid, text, text[], text, bigint, jsonb, text)
from public, anon, authenticated;
grant execute on function
  public.registrar_intencion_pago(uuid, text, text[], text, bigint, jsonb, text)
to service_role;

revoke execute on function public.confirmar_pago_paddle(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.confirmar_pago_paddle(text, text, text, text) to service_role;

revoke execute on function
  public.registrar_evento_webhook(text, text, text, text, text, timestamptz, text, jsonb)
from public, anon, authenticated;
grant execute on function
  public.registrar_evento_webhook(text, text, text, text, text, timestamptz, text, jsonb)
to service_role;

revoke execute on function public.activar_suscripciones(text, text)
  from public, anon, authenticated;
grant execute on function public.activar_suscripciones(text, text) to service_role;

revoke execute on function public.cerrar_avisos_agotados()
  from public, anon, authenticated;
grant execute on function public.cerrar_avisos_agotados() to service_role;

-- ═══ 7) Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ══════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261203000003::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select conname, pg_get_constraintdef(oid) from pg_constraint
--  where conrelid = 'public.app_pagos'::regclass and contype = 'c';   -- estado con 'anulada'
-- select public.registrar_evento_webhook('e1','transaction.paid','activado');   -- true
-- select public.registrar_evento_webhook('e1','transaction.paid','activado');   -- false
-- select public.confirmar_pago_paddle('ref','txn_...','ctm_...','sandbox');     -- 'activado'
-- select public.cerrar_avisos_agotados();                                       -- n avisos
-- select public.deployment_schema_version();                                    -- 20261203000003
