-- Clasificación: REQUERIDA POR EL BACKEND — ronda 3 de suscripciones/pagos (2026-12-03).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- TIPOS DE COMPRA (compra / renovación / ampliación prorrateada / cambio de plan):
--   1) registrar_intencion_pago(): redefine el cuerpo vigente (20261203000003) añadiendo
--      p_modo ('individual'|'empresarial') y p_tipo_compra ('compra'|'renovacion'|
--      'ampliacion'|'cambio_plan'), ambos default null por compatibilidad con llamadas
--      de 6 y 7 argumentos (se sueltan las sobrecargas viejas para evitar ambigüedad).
--   2) activar_modulo_tramos(): corrige el FIN de la ampliación para alinearlo al fin del
--      tramo base vigente (cupo extra SOLO mientras corre el base — coherente con el cobro
--      prorrateado; sin base vigente cae a now() + v_delta como respaldo y materializa la
--      base legada si la suscripción es pre-tramos para no perder el cupo previo). Además,
--      cambio_plan cierra también las ampliaciones vigentes del mismo entorno y la
--      ampliación conserva app_suscripciones.periodo del plan base.
--   3) activar_suscripciones(): misma firma (text, text) e idempotencia intacta; ahora
--      respeta app_pagos.tipo_compra (cuando viene informado) y traduce la ampliación de
--      puestos totales pedidos a cupo ADICIONAL (pedidos − cupo actual) para
--      activar_modulo_tramos; dentro de una orden de cambio de plan, un módulo cuyo cupo
--      sube se activa como ampliación al fin del base nuevo. Órdenes sin tipo_compra (null)
--      conservan la inferencia previa.
--   4) Bump de deployment_schema_version() → 20261203000006.
--
-- Re-ejecutable. Dollar-quoting anónimo ($$) por compatibilidad con PGlite.
begin;

-- ═══ 1) registrar_intencion_pago: persiste modo y tipo_compra desde el edge ═════════════
-- Suelta las firmas previas de 6 (20261006000000) y 7 (20261203000003) argumentos para
-- dejar UNA sola firma con defaults en los últimos 3 parámetros (6, 7 y 9 args resuelven
-- sin ambigüedad). Solo service_role puede invocarla.
drop function if exists public.registrar_intencion_pago(uuid, text, text[], text, bigint, jsonb);
drop function if exists public.registrar_intencion_pago(uuid, text, text[], text, bigint, jsonb, text);

create or replace function public.registrar_intencion_pago(
  p_uid uuid,
  p_referencia text,
  p_modulos text[],
  p_periodo text,
  p_monto bigint,
  p_puestos jsonb,
  p_entorno text default null,
  p_modo text default null,
  p_tipo_compra text default null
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
  if p_modo is not null and p_modo not in ('individual', 'empresarial') then
    raise exception 'modo_invalido';
  end if;
  if p_tipo_compra is not null
     and p_tipo_compra not in ('compra', 'renovacion', 'ampliacion', 'cambio_plan') then
    raise exception 'tipo_compra_invalido';
  end if;

  insert into public.app_pagos
    (referencia, user_id, modulos, periodo, monto_centavos, moneda, estado,
     puestos_por_modulo, paddle_entorno, modo, tipo_compra)
  values
    (p_referencia, p_uid, p_modulos, p_periodo, p_monto, 'USD', 'pendiente',
     p_puestos, p_entorno, p_modo, p_tipo_compra);
  return true;
end;
$$;
revoke execute on function
  public.registrar_intencion_pago(uuid, text, text[], text, bigint, jsonb, text, text, text)
from public, anon, authenticated;
grant execute on function
  public.registrar_intencion_pago(uuid, text, text[], text, bigint, jsonb, text, text, text)
to service_role;

-- ═══ 2) activar_modulo_tramos: ampliación alineada al fin del tramo base vigente ════════
-- En 20261203000004 una ampliación usaba v_fin := now() + v_delta, lo que regalaba un
-- período entero (y empujaba app_suscripciones.fecha_fin) cuando se cobra prorrateado a los
-- días restantes del tramo base. Aquí la ampliación cubre desde now() hasta el fin del
-- tramo base vigente (cupo extra SOLO mientras el base corre), y cambio_plan cierra también
-- cualquier ampliación previa del mismo entorno para que una reducción a individual no deje
-- puestos extra colgados.
create or replace function public.activar_modulo_tramos(
  p_user_id uuid,
  p_modulo text,
  p_tipo text,
  p_cupo int,
  p_periodo text,
  p_pago_id bigint,
  p_entorno text
)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  v_delta interval;
  v_inicio timestamptz;
  v_fin timestamptz;
  v_fin_base timestamptz;
  v_fin_proyectado timestamptz;
  v_cupo_hoy int;
  v_legado public.app_suscripciones%rowtype;
begin
  if p_tipo not in ('compra', 'renovacion', 'ampliacion', 'cambio_plan', 'venta_manual') then
    raise exception 'tipo_compra_invalido';
  end if;
  if p_cupo is null or p_cupo < 1 then raise exception 'cupo_invalido'; end if;
  if p_periodo not in ('mensual', 'semestral', 'anual') then
    raise exception 'periodo_invalido';
  end if;
  if p_entorno is not null and p_entorno not in ('sandbox', 'production') then
    raise exception 'entorno_invalido';
  end if;

  v_delta := case p_periodo
               when 'anual' then interval '12 months'
               when 'semestral' then interval '6 months'
               else interval '1 month'
             end;

  if p_tipo = 'cambio_plan' then
    -- Revocación suave de base y ampliaciones vigentes del mismo entorno: no borra, deja
    -- rastro auditable en 'historico' y el nuevo plan arranca hoy desde cero.
    update public.app_vigencia_tramos t
      set estado = 'historico', revocado_por_pago_id = p_pago_id
      where t.user_id = p_user_id and t.modulo = p_modulo
        and t.estado = 'vigente'
        and t.tipo_compra in ('compra', 'renovacion', 'ampliacion', 'cambio_plan', 'venta_manual')
        and (p_entorno is null or t.entorno is null or t.entorno = p_entorno);
    v_inicio := now();
    v_fin := now() + v_delta;
  elsif p_tipo = 'ampliacion' then
    -- Ampliación: cupo extra SOLO mientras corre el tramo base vigente (prorrateado hasta su fin).
    v_inicio := now();
    select max(t.fin) into v_fin_base
      from public.app_vigencia_tramos t
      where t.user_id = p_user_id and t.modulo = p_modulo
        and t.estado = 'vigente'
        and t.tipo_compra in ('compra', 'renovacion', 'cambio_plan', 'venta_manual')
        and t.fin > now()
        and (p_entorno is null or t.entorno is null or t.entorno = p_entorno);

    if v_fin_base is null
       and (p_entorno is null or p_entorno = public.entorno_pagos_configurado()) then
      -- Usuario legado (proyección sin tramo base en app_vigencia_tramos): materializa su
      -- base para que cupo_efectivo_en sume base + ampliación sin perder el cupo previo.
      select * into v_legado
        from public.app_suscripciones s
        where s.user_id = p_user_id and s.modulo = p_modulo
          and s.estado = 'activa' and s.fecha_fin > now();
      if found then
        v_fin_base := v_legado.fecha_fin;
        insert into public.app_vigencia_tramos
          (user_id, modulo, pago_id, tipo_compra, inicio, fin, cupo, estado, entorno)
        values
          (p_user_id, p_modulo, null, 'compra', now(), v_legado.fecha_fin,
           greatest(coalesce(v_legado.puestos, 1), 1), 'vigente', p_entorno);
      end if;
    end if;

    v_fin := coalesce(v_fin_base, now() + v_delta);
  else
    -- compra / renovacion / venta_manual: el TIEMPO se acumula igual que siempre —
    -- renovar antes de vencer no pierde días (arranca donde termina la proyección).
    select greatest(now(), s.fecha_fin) into v_inicio
      from public.app_suscripciones s
      where s.user_id = p_user_id and s.modulo = p_modulo;
    v_inicio := coalesce(v_inicio, now());
    v_fin := v_inicio + v_delta;
  end if;

  insert into public.app_vigencia_tramos
    (user_id, modulo, pago_id, tipo_compra, inicio, fin, cupo, estado, entorno)
  values
    (p_user_id, p_modulo, p_pago_id, p_tipo, v_inicio, v_fin, p_cupo, 'vigente', p_entorno)
  returning fin into v_fin;

  -- Reproyección: SOLO tramos del entorno configurado (y ventas manuales, sin entorno)
  -- alimentan app_suscripciones — un pago sandbox no da acceso ni fecha en producción.
  select max(t.fin) into v_fin_proyectado
    from public.app_vigencia_tramos t
    where t.user_id = p_user_id and t.modulo = p_modulo
      and t.estado = 'vigente' and t.fin > now()
      and (t.entorno is null or t.entorno = public.entorno_pagos_configurado());

  if v_fin_proyectado is not null then
    v_cupo_hoy := public.cupo_efectivo_en(p_user_id, p_modulo, now());
    insert into public.app_suscripciones (user_id, modulo, periodo, fecha_fin, puestos, estado)
    values (p_user_id, p_modulo, p_periodo, v_fin_proyectado, greatest(v_cupo_hoy, 1), 'activa')
    on conflict (user_id, modulo) do update
      set periodo = case
                      when p_tipo = 'ampliacion' then public.app_suscripciones.periodo
                      else excluded.periodo
                    end,
          estado = 'activa',
          updated_at = now(),
          fecha_fin = excluded.fecha_fin,
          puestos = greatest(excluded.puestos, 1);
  end if;
  return v_fin;
end;
$$;
revoke execute on function public.activar_modulo_tramos(uuid, text, text, int, text, bigint, text)
  from public, anon, authenticated;
grant execute on function public.activar_modulo_tramos(uuid, text, text, int, text, bigint, text)
  to service_role;

-- ═══ 3) activar_suscripciones: respeta app_pagos.tipo_compra y calcula delta en ampliación ═
-- Misma firma (text, text) e idempotencia intacta (FOR UPDATE + estado='pendiente'). Cuando
-- el edge selló tipo_compra en app_pagos, cada módulo del pedido se activa con su tipo real:
--   · tipo_compra null → compatibilidad previa (activa → renovacion; si no → compra).
--   · módulo sin suscripción activa → siempre 'compra' (incluso en órdenes mixtas).
--   · 'ampliacion' con puestos pedidos > cupo actual → tramo 'ampliacion' con cupo ADICIONAL
--     (pedidos − actual), alineado al fin del tramo base; si no sube cupo, 'renovacion'.
--   · 'cambio_plan' → cierra base/ampliaciones previas a 'historico' y abre tramo nuevo hoy
--     (en orden multi-módulo solo el módulo que cambia de modalidad recibe 'cambio_plan';
--     los demás se comportan como renovación/ampliación según su cupo).
create or replace function public.activar_suscripciones(p_referencia text, p_txn_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_pago public.app_pagos%rowtype;
  v_mod text;
  v_cupo int;
  v_cupo_actual int;
  v_cupo_tramo int;
  v_hay_activa boolean;
  v_cambia_modalidad boolean;
  v_tipo text;
begin
  -- FOR UPDATE: la segunda tx concurrente ESPERA aquí y al re-evaluar lee 'aprobado' → return.
  select * into v_pago from public.app_pagos where referencia = p_referencia for update;
  if not found then raise exception 'pago_no_encontrado'; end if;
  if v_pago.estado = 'aprobado' then return; end if;

  update public.app_pagos
  set estado = 'aprobado', txn_id = p_txn_id, aprobado_at = now()
  where id = v_pago.id and estado = 'pendiente';
  -- Cierre definitivo del race aunque alguien quite el FOR UPDATE.
  if not found then return; end if;

  foreach v_mod in array v_pago.modulos loop
    v_cupo := greatest(coalesce((v_pago.puestos_por_modulo ->> v_mod)::int, 1), 1);
    select exists (
      select 1 from public.app_suscripciones s
      where s.user_id = v_pago.user_id and s.modulo = v_mod
        and s.estado = 'activa' and s.fecha_fin > now()
    ) into v_hay_activa;

    v_cupo_tramo := v_cupo;
    if v_pago.tipo_compra is null then
      v_tipo := case when v_hay_activa then 'renovacion' else 'compra' end;
    elsif not v_hay_activa then
      v_tipo := 'compra';
    elsif v_pago.tipo_compra = 'cambio_plan' then
      v_cupo_actual := greatest(public.cupo_efectivo_en(v_pago.user_id, v_mod, now()), 1);
      v_cambia_modalidad :=
        (v_cupo_actual = 1 and v_pago.modo = 'empresarial')
        or (v_cupo_actual > 1 and v_pago.modo = 'individual');
      if v_cambia_modalidad or v_pago.modo is null then
        v_tipo := 'cambio_plan';
      elsif v_cupo > v_cupo_actual then
        v_tipo := 'ampliacion';
        v_cupo_tramo := v_cupo - v_cupo_actual;
      else
        v_tipo := 'renovacion';
      end if;
    elsif v_pago.tipo_compra = 'ampliacion' then
      v_cupo_actual := greatest(public.cupo_efectivo_en(v_pago.user_id, v_mod, now()), 1);
      if v_cupo > v_cupo_actual then
        v_tipo := 'ampliacion';
        v_cupo_tramo := v_cupo - v_cupo_actual;
      else
        v_tipo := 'renovacion';
      end if;
    else
      v_tipo := 'renovacion';
    end if;

    perform public.activar_modulo_tramos(
      v_pago.user_id, v_mod, v_tipo, v_cupo_tramo, v_pago.periodo, v_pago.id, v_pago.paddle_entorno);
  end loop;
end;
$$;
revoke execute on function public.activar_suscripciones(text, text) from public, anon, authenticated;
grant execute on function public.activar_suscripciones(text, text) to service_role;

-- ═══ 4) Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ══════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261203000006::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                -- 20261203000006
-- select public.registrar_intencion_pago(
--   '<uid>', 'ref-amp', array['flow'], 'anual', 12000, '{"flow":5}'::jsonb,
--   'production', 'empresarial', 'ampliacion');                             -- true
-- select modo, tipo_compra from public.app_pagos where referencia = 'ref-amp';
-- select public.confirmar_pago_paddle('ref-amp', 'txn_...', 'ctm_...', 'production');
-- select tipo_compra, cupo, fin from public.app_vigencia_tramos order by id desc limit 2;
