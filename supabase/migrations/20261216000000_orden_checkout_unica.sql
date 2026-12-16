-- Clasificación: REQUERIDA POR EL BACKEND — ronda de remediación H-03 (2026-12-16).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- ORDEN DE CHECKOUT ÚNICA: dos checkouts simultáneos del MISMO intento creaban DOS
-- órdenes porque la búsqueda de orden abierta corría en el edge FUERA de todo lock
-- (SELECT de app_pagos en index.ts antes de registrar_intencion_pago): ambas requests
-- veían "sin orden" e insertaban. Además la reutilización ignoraba paddle_entorno y
-- el alcance aceptado (una orden cotizada en sandbox o con otro fin/cupo se reusaba).
--
-- Ahora la búsqueda vive DENTRO de obtener_o_crear_orden_checkout, bajo el MISMO
-- advisory lock por usuario que ya usa registrar_intencion_pago
-- (pg_advisory_xact_lock(hashtextextended(p_uid,0))): la segunda request espera, y al
-- reevaluar YA ve la orden insertada por la primera (commiteada) y la REUTILIZA.
--
-- Equivalencia (misma orden) = usuario + 'pendiente' + sin txn_id + < 2 h +
-- modulos (conjunto) + periodo + monto + puestos_por_modulo + modo + tipo_compra +
-- paddle_entorno estricto + alcance ECONÓMICO (tipo/cupoBase/incremento/cupoObjetivo/
-- finCotizado/importeCentavos/moneda/entorno por módulo; fechaEfecto se ignora: es el
-- instante de cotización y difiere segundos entre reintentos, no el contenido).
-- Entorno o alcance distinto → NO reutiliza (inserta nueva vigente, respeta el cap).
--
-- Sin UNIQUE INDEX a propósito: la ventana de 2 h no puede entrar a un predicado de
-- índice (now() no es inmutable) y un único permanente prohibiría un pedido idéntico
-- legítimo > 2 h después mientras la anterior siga 'pendiente'. El lock por usuario
-- por-transacción ya serializa; el flujo de reserva de la transacción única por
-- referencia (reservar_creacion_transaccion) se conserva intacto.
--
-- Firma/retorno: {"referencia": <uuid>, "reutilizada": true|false} o NULL si agota el
-- cap de 5 intenciones/h (misma semántica boolean false de registrar_intencion_pago).
-- registrar_intencion_pago NO se toca (compatibilidad: otros contratos lo usan).
--
-- Re-ejecutable. Dollar-quoting anónimo ($$) por compatibilidad con PGlite. Regla del
-- repo: redefine deployment_schema_version() (gate de deploy, scripts/schemaGate.mjs).
begin;

-- ═══ obtener_o_crear_orden_checkout: buscar-y-crear atómico bajo el lock de usuario ══
create or replace function public.obtener_o_crear_orden_checkout(
  p_uid uuid,
  p_referencia text,
  p_modulos text[],
  p_periodo text,
  p_monto bigint,
  p_puestos jsonb,
  p_entorno text default null,
  p_modo text default null,
  p_tipo_compra text default null,
  p_alcance jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recientes bigint;
  v_candidata public.app_pagos%rowtype;
  v_ok boolean;
  v_a jsonb;
  v_b jsonb;
  v_mod text;
  v_campo text;
  v_campos text[] := array['tipo', 'cupoBase', 'incremento', 'cupoObjetivo',
                          'finCotizado', 'importeCentavos', 'moneda', 'entorno'];
begin
  -- Serializa los checkouts del MISMO usuario (lock suelto al commit): la request
  -- paralela espera y al reevaluar ve la orden que la primera insertó.
  perform pg_advisory_xact_lock(hashtextextended(p_uid::text, 0));

  if p_entorno is not null and p_entorno not in ('sandbox', 'production') then
    raise exception 'entorno_invalido';
  end if;
  if p_modo is not null and p_modo not in ('individual', 'empresarial') then
    raise exception 'modo_invalido';
  end if;
  if p_tipo_compra is not null
     and p_tipo_compra not in ('compra', 'renovacion', 'ampliacion', 'cambio_plan') then
    raise exception 'tipo_compra_invalido';
  end if;
  if p_alcance is not null and jsonb_typeof(p_alcance) <> 'object' then
    raise exception 'alcance_invalido';
  end if;

  -- ── 1) ¿Ya hay una orden EQUIVALENTE abierta? (dentro del lock: sin TOCTOU) ──
  for v_candidata in
    select * from public.app_pagos
     where user_id = p_uid
       and estado = 'pendiente'
       and txn_id is null
       and created_at > now() - interval '2 hours'
       and periodo = p_periodo
       and monto_centavos = p_monto
       and modulos @> p_modulos
       and p_modulos @> modulos
       and puestos_por_modulo is not distinct from p_puestos
       and modo is not distinct from p_modo
       and tipo_compra is not distinct from p_tipo_compra
       and paddle_entorno is not distinct from p_entorno
     order by created_at desc
  loop
    v_ok := true;
    if (v_candidata.alcance is null) <> (p_alcance is null) then
      v_ok := false;
    elsif v_candidata.alcance is not null then
      if (v_candidata.alcance ->> 'version') is distinct from (p_alcance ->> 'version') then
        v_ok := false;
      end if;
      if v_ok
         and (select count(*) from jsonb_object_keys(
               coalesce(v_candidata.alcance -> 'modulos', '{}'::jsonb)))
             <> (select count(*) from jsonb_object_keys(
               coalesce(p_alcance -> 'modulos', '{}'::jsonb))) then
        v_ok := false;
      end if;
      if v_ok then
        for v_mod in select unnest(p_modulos) loop
          v_a := v_candidata.alcance -> 'modulos' -> v_mod;
          v_b := p_alcance -> 'modulos' -> v_mod;
          if (v_a is null) <> (v_b is null)
             or jsonb_typeof(coalesce(v_a, 'null'::jsonb)) <> 'object'
             or jsonb_typeof(coalesce(v_b, 'null'::jsonb)) <> 'object' then
            v_ok := false; exit;
          end if;
          if v_a is null then continue; end if;
          for v_campo in select unnest(v_campos) loop
            if (v_a ->> v_campo) is distinct from (v_b ->> v_campo) then
              v_ok := false; exit;
            end if;
          end loop;
          if not v_ok then exit; end if;
        end loop;
      end if;
    end if;
    if v_ok then
      return jsonb_build_object('referencia', v_candidata.referencia, 'reutilizada', true);
    end if;
  end loop;

  -- ── 2) Sin equivalente: cap (idéntico a registrar_intencion_pago) e inserta ──
  v_recientes := (select count(*)
  from public.app_pagos
  where user_id = p_uid
    and estado = 'pendiente'
    and created_at > now() - interval '1 hour');
  if v_recientes >= 5 then
    return null;
  end if;

  insert into public.app_pagos
    (referencia, user_id, modulos, periodo, monto_centavos, moneda, estado,
     puestos_por_modulo, paddle_entorno, modo, tipo_compra, alcance)
  values
    (p_referencia, p_uid, p_modulos, p_periodo, p_monto, 'USD', 'pendiente',
     p_puestos, p_entorno, p_modo, p_tipo_compra, p_alcance);
  return jsonb_build_object('referencia', p_referencia, 'reutilizada', false);
end;
$$;
revoke execute on function public.obtener_o_crear_orden_checkout(
  uuid, text, text[], text, bigint, jsonb, text, text, text, jsonb)
from public, anon, authenticated;
grant execute on function public.obtener_o_crear_orden_checkout(
  uuid, text, text[], text, bigint, jsonb, text, text, text, jsonb)
to service_role;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261216000000::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ══════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                  -- 20261216000000
-- Mismo intento x2 (paralelo simulado secuencial) → misma referencia, 1 fila:
-- select public.obtener_o_crear_orden_checkout('<uid>', gen_random_uuid()::text,
--   array['flow'], 'mensual', 2500, '{"flow":1}'::jsonb, 'sandbox', 'individual',
--   'compra', '{"version":1,"modulos":{...}}'::jsonb);
--   → {"referencia":"<la misma>","reutilizada":false} y luego true.
-- Otro entorno o alcance distinto → {"reutilizada":false} (fila nueva).
-- 6 intenciones distintas → NULL (cap); reutilizar una existente NO consume cap.
