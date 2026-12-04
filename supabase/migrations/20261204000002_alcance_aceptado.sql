-- Clasificación: REQUERIDA POR EL BACKEND — ronda de remediación H-01 (2026-12-04).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- ALCANCE ACEPTADO: la confirmación del pago reclasificaba la orden con la vigencia del
-- MOMENTO (podía convertir una ampliación en renovación, o aplicar otro importe/fecha que
-- el cotizado) porque activar_suscripciones volvía a inferir el tipo comparando cupos.
-- Ahora el EDGE sella en la orden el alcance que el usuario aceptó (por módulo) y la
-- activación lo APLICA o la manda a revisión si ya no cuadra:
--
--   app_pagos.alcance = { version: 1, modulos: { flow: {
--     tipo, cupoBase, incremento, cupoObjetivo, fechaEfecto, finCotizado,
--     importeCentavos, moneda, entorno } } }
--
-- Reglas:
--   · AMPLIACIÓN: solo se aplica si cupo_efectivo_en(now()) = cupoBase y el fin del tramo
--     base es el finCotizado (tolerancia 1 s); usa el incremento y la fecha/fin GUARDADOS
--     (el usuario pagó por esa ventana, no por la de cuando llegó el webhook).
--   · COMPRA / RENOVACIÓN / CAMBIO DE PLAN: se aplica el cupoObjetivo guardado; el tiempo
--     se acumula como hoy (renovación anticipada no pierde días).
--   · Orden sin alcance (pre-migración): se conserva la inferencia anterior.
--   · Incompatible (cupo/fin/entorno cambiaron): estado 'revision' con
--     motivo_revision='alcance_incompatible:<módulo>:<motivo>' y CERO tramos. La
--     validación recorre TODOS los módulos antes de aplicar el primero (orden de 2
--     módulos entera o en revisión).
--   · Idempotencia intacta: FOR UPDATE de la orden + estado 'aprobado' → return.
--   · Advisory locks por titular+módulo en orden alfabético: dos órdenes del mismo
--     usuario/módulo no validan contra un cupo que la otra está cambiando.
--
-- Re-ejecutable. Dollar-quoting anónimo ($$) por compatibilidad con PGlite. Regla del
-- repo: redefine deployment_schema_version() (gate de deploy, scripts/schemaGate.mjs).
begin;

-- ═══ 1) app_pagos.alcance: el contrato cotizado que el usuario aceptó ═══════════════════
alter table public.app_pagos add column if not exists alcance jsonb;

-- ═══ 2) registrar_intencion_pago: persiste el alcance sellado por el edge ═══════════════
-- Suelta la firma de 9 argumentos (00006) para dejar UNA sola función con defaults;
-- 6/7/9 argumentos siguen resolviendo.
drop function if exists public.registrar_intencion_pago(
  uuid, text, text[], text, bigint, jsonb, text, text, text);

create or replace function public.registrar_intencion_pago(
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
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recientes bigint;
begin
  -- Serializa las intenciones del MISMO usuario (lock suelto al commit).
  perform pg_advisory_xact_lock(hashtextextended(p_uid::text, 0));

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
  if p_alcance is not null and jsonb_typeof(p_alcance) <> 'object' then
    raise exception 'alcance_invalido';
  end if;

  insert into public.app_pagos
    (referencia, user_id, modulos, periodo, monto_centavos, moneda, estado,
     puestos_por_modulo, paddle_entorno, modo, tipo_compra, alcance)
  values
    (p_referencia, p_uid, p_modulos, p_periodo, p_monto, 'USD', 'pendiente',
     p_puestos, p_entorno, p_modo, p_tipo_compra, p_alcance);
  return true;
end;
$$;
revoke execute on function
  public.registrar_intencion_pago(uuid, text, text[], text, bigint, jsonb, text, text, text, jsonb)
from public, anon, authenticated;
grant execute on function
  public.registrar_intencion_pago(uuid, text, text[], text, bigint, jsonb, text, text, text, jsonb)
to service_role;

-- ═══ 3) activar_modulo_tramos: ventana guardada para la ampliación ═════════════════════
-- p_inicio/p_fin solo se usan en 'ampliacion' (la validación de activar_suscripciones ya
-- comprobó cupo y fin base); el resto conserva la semántica de 00006.
drop function if exists public.activar_modulo_tramos(
  uuid, text, text, int, text, bigint, text);

create or replace function public.activar_modulo_tramos(
  p_user_id uuid,
  p_modulo text,
  p_tipo text,
  p_cupo int,
  p_periodo text,
  p_pago_id bigint,
  p_entorno text,
  p_inicio timestamptz default null,
  p_fin timestamptz default null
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
    -- Revocación suave de base y ampliaciones vigentes del mismo entorno.
    update public.app_vigencia_tramos t
      set estado = 'historico', revocado_por_pago_id = p_pago_id
      where t.user_id = p_user_id and t.modulo = p_modulo
        and t.estado = 'vigente'
        and t.tipo_compra in ('compra', 'renovacion', 'ampliacion', 'cambio_plan', 'venta_manual')
        and (p_entorno is null or t.entorno is null or t.entorno = p_entorno);
    v_inicio := now();
    v_fin := now() + v_delta;
  elsif p_tipo = 'ampliacion' then
    if p_fin is not null then
      -- Ventana ACEPTADA por el usuario (fecha de efecto y fin cotizados).
      v_inicio := coalesce(p_inicio, now());
      v_fin := p_fin;
      if v_fin <= v_inicio then raise exception 'ventana_invalida'; end if;
    else
      -- Sin alcance (orden pre-migración): cupo extra hasta el fin del base vigente.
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
        -- Usuario legado (proyección sin tramo base): materializa su base.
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
    end if;
  else
    -- compra / renovacion / venta_manual: el TIEMPO se acumula como siempre.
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

  -- Reproyección: SOLO tramos del entorno configurado (y ventas manuales, sin entorno).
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
revoke execute on function
  public.activar_modulo_tramos(uuid, text, text, int, text, bigint, text, timestamptz, timestamptz)
from public, anon, authenticated;
grant execute on function
  public.activar_modulo_tramos(uuid, text, text, int, text, bigint, text, timestamptz, timestamptz)
to service_role;

-- ═══ 4) activar_suscripciones: validar TODO, luego aplicar ═════════════════════════════
-- Mantiene la firma (text, text) y la idempotencia. Para cada módulo:
--   · sin alcance → inferencia previa (compatibilidad con órdenes pre-migración);
--   · con alcance → el tipo/cupo/ventana GUARDADOS.
-- Si un módulo no cuadra, NINGÚN módulo se aplica: la orden queda 'revision'.
create or replace function public.activar_suscripciones(p_referencia text, p_txn_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_pago public.app_pagos%rowtype;
  v_mod text;
  v_ref text;
  v_cupo int;
  v_cupo_actual int;
  v_cupo_base int;
  v_cupo_objetivo int;
  v_incremento int;
  v_cupo_tramo int;
  v_hay_activa boolean;
  v_cambia_modalidad boolean;
  v_tipo text;
  v_tipo_alcance text;
  v_alcance_mod jsonb;
  v_fecha_efecto timestamptz;
  v_fin_cotizado timestamptz;
  v_fin_base timestamptz;
  v_entorno_alcance text;
  v_motivo text;
  v_mod_malo text;
begin
  -- FOR UPDATE: la segunda tx concurrente ESPERA y al re-evaluar lee 'aprobado' → return.
  select * into v_pago from public.app_pagos where referencia = p_referencia for update;
  if not found then raise exception 'pago_no_encontrado'; end if;
  if v_pago.estado = 'aprobado' then return; end if;
  if v_pago.estado <> 'pendiente' then return; end if;

  -- Locks por titular+módulo en orden alfabético (evita deadlock entre órdenes).
  for v_mod in select m from unnest(v_pago.modulos) m order by m loop
    perform pg_advisory_xact_lock(hashtextextended(v_pago.user_id::text || ':' || v_mod, 0));
  end loop;

  -- ── Paso 1: validar TODOS los módulos ANTES de aplicar el primero ─────────────────────
  for v_mod in select m from unnest(v_pago.modulos) m order by m loop
    v_alcance_mod := case
      when jsonb_typeof(v_pago.alcance -> 'modulos') = 'object'
        then v_pago.alcance -> 'modulos' -> v_mod
      else null end;
    if v_alcance_mod is null then continue; end if;

    if jsonb_typeof(v_alcance_mod) <> 'object' then
      v_motivo := 'alcance_invalido'; exit;
    end if;
    v_tipo_alcance := v_alcance_mod ->> 'tipo';
    if v_tipo_alcance is null
       or v_tipo_alcance not in ('compra', 'renovacion', 'ampliacion', 'cambio_plan') then
      v_motivo := 'tipo_invalido'; exit;
    end if;
    if coalesce(v_alcance_mod ->> 'cupoObjetivo', '') !~ '^[0-9]+$'
       or (v_alcance_mod ->> 'cupoObjetivo')::int < 1 then
      v_motivo := 'cupo_objetivo_invalido'; exit;
    end if;
    v_cupo_objetivo := (v_alcance_mod ->> 'cupoObjetivo')::int;

    -- El entorno aceptado debe ser el de la orden (una cotización de sandbox no activa
    -- en producción ni al revés).
    v_entorno_alcance := v_alcance_mod ->> 'entorno';
    if v_entorno_alcance is not null
       and v_entorno_alcance not in ('sandbox', 'production') then
      v_motivo := 'entorno_invalido'; exit;
    end if;
    if v_entorno_alcance is not null and v_pago.paddle_entorno is not null
       and v_entorno_alcance <> v_pago.paddle_entorno then
      v_motivo := 'entorno_distinto'; exit;
    end if;

    if v_tipo_alcance = 'ampliacion' then
      if coalesce(v_alcance_mod ->> 'cupoBase', '') !~ '^[0-9]+$'
         or coalesce(v_alcance_mod ->> 'incremento', '') !~ '^[0-9]+$' then
        v_motivo := 'alcance_invalido'; exit;
      end if;
      v_cupo_base := (v_alcance_mod ->> 'cupoBase')::int;
      v_incremento := (v_alcance_mod ->> 'incremento')::int;
      begin
        v_fecha_efecto := (v_alcance_mod ->> 'fechaEfecto')::timestamptz;
        v_fin_cotizado := (v_alcance_mod ->> 'finCotizado')::timestamptz;
      exception when others then
        v_motivo := 'fechas_invalidas';
      end;
      if v_motivo is not null then exit; end if;

      if v_incremento < 1 or v_cupo_objetivo <> v_cupo_base + v_incremento then
        v_motivo := 'incremento_invalido'; exit;
      end if;
      if v_fin_cotizado is null then
        v_motivo := 'sin_fin_cotizado'; exit;
      end if;
      if v_fin_cotizado <= now() then
        v_motivo := 'fin_vencido'; exit;
      end if;

      -- Cupo de HOY (base + ampliaciones vigentes + proyección legada).
      v_cupo_actual := greatest(public.cupo_efectivo_en(v_pago.user_id, v_mod, now()), 0);
      if v_cupo_actual <> v_cupo_base then
        v_motivo := 'cupo_cambiado'; exit;
      end if;

      -- Fin del tramo base vigente (o fecha_fin de la proyección legada).
      select max(t.fin) into v_fin_base
        from public.app_vigencia_tramos t
        where t.user_id = v_pago.user_id and t.modulo = v_mod
          and t.estado = 'vigente'
          and t.tipo_compra in ('compra', 'renovacion', 'cambio_plan', 'venta_manual')
          and t.fin > now()
          and (v_pago.paddle_entorno is null or t.entorno is null
               or t.entorno = v_pago.paddle_entorno);
      if v_fin_base is null then
        select s.fecha_fin into v_fin_base
          from public.app_suscripciones s
          where s.user_id = v_pago.user_id and s.modulo = v_mod
            and s.estado = 'activa' and s.fecha_fin > now();
      end if;
      if v_fin_base is null
         or abs(extract(epoch from (v_fin_base - v_fin_cotizado))) > 1 then
        v_motivo := 'fin_cambiado'; exit;
      end if;
    end if;
  end loop;

  if v_motivo is not null then
    update public.app_pagos
      set estado = 'revision',
          motivo_revision = 'alcance_incompatible:' || v_mod || ':' || v_motivo
      where id = v_pago.id and estado = 'pendiente';
    return;
  end if;

  -- ── Paso 2: aprobar la orden y aplicar el plan validado ───────────────────────────────
  update public.app_pagos
  set estado = 'aprobado', txn_id = p_txn_id, aprobado_at = now()
  where id = v_pago.id and estado = 'pendiente';
  if not found then return; end if;

  for v_mod in select m from unnest(v_pago.modulos) m order by m loop
    v_alcance_mod := case
      when jsonb_typeof(v_pago.alcance -> 'modulos') = 'object'
        then v_pago.alcance -> 'modulos' -> v_mod
      else null end;

    if v_alcance_mod is not null then
      v_tipo := v_alcance_mod ->> 'tipo';
      v_cupo_objetivo := (v_alcance_mod ->> 'cupoObjetivo')::int;
      if v_tipo = 'ampliacion' then
        perform public.activar_modulo_tramos(
          v_pago.user_id, v_mod, 'ampliacion',
          (v_alcance_mod ->> 'incremento')::int, v_pago.periodo, v_pago.id,
          v_pago.paddle_entorno,
          (v_alcance_mod ->> 'fechaEfecto')::timestamptz,
          (v_alcance_mod ->> 'finCotizado')::timestamptz);
      else
        perform public.activar_modulo_tramos(
          v_pago.user_id, v_mod, v_tipo, v_cupo_objetivo, v_pago.periodo, v_pago.id,
          v_pago.paddle_entorno, null, null);
      end if;
      continue;
    end if;

    -- Compatibilidad: orden sin alcance → inferencia previa (00006).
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
      v_pago.user_id, v_mod, v_tipo, v_cupo_tramo, v_pago.periodo, v_pago.id,
      v_pago.paddle_entorno, null, null);
  end loop;
end;
$$;
revoke execute on function public.activar_suscripciones(text, text)
  from public, anon, authenticated;
grant execute on function public.activar_suscripciones(text, text) to service_role;

-- ═══ 5) confirmar_pago_paddle: reporta 'revision' cuando el alcance ya no cuadra ═══════
-- Misma firma y candado de entorno; solo cambia el retorno (text) para que el webhook
-- etiquete el evento. 'revision' NO activa ni vincula facturación: soporte revisa.
create or replace function public.confirmar_pago_paddle(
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
  v_estado_final text;
begin
  select * into v_pago
  from public.app_pagos
  where referencia = p_referencia and txn_id = p_txn_id
  for update;

  if not found or v_pago.estado not in ('pendiente', 'aprobado') then
    return 'ignorado';
  end if;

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

  select estado into v_estado_final from public.app_pagos where id = v_pago.id;
  if v_estado_final = 'revision' then
    return 'revision';
  end if;

  update public.app_pagos
  set paddle_customer_id = p_customer_id
  where id = v_pago.id and estado = 'aprobado' and paddle_customer_id is null;

  update public.app_paddle_customers
  set user_id = v_pago.user_id
  where entorno = coalesce(v_pago.paddle_entorno, p_entorno)
    and customer_id = p_customer_id
    and user_id is null;

  return case when v_estado0 = 'pendiente' then 'activado' else 'ya_vinculado' end;
end;
$$;
revoke execute on function public.confirmar_pago_paddle(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.confirmar_pago_paddle(text, text, text, text) to service_role;

-- ═══ 6) Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261204000002::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                  -- 20261204000002
-- Orden con alcance de ampliación (cupo base 3, +2, fin 2027-01-01):
-- select public.registrar_intencion_pago('<uid>', 'ref-amp', array['flow'], 'anual', 12000,
--   '{"flow":5}'::jsonb, 'production', 'empresarial', 'ampliacion',
--   '{"version":1,"modulos":{"flow":{"tipo":"ampliacion","cupoBase":3,"incremento":2,
--     "cupoObjetivo":5,"fechaEfecto":"2026-12-04T10:00:00Z",
--     "finCotizado":"2027-01-01T00:00:00Z","importeCentavos":1200,"moneda":"USD",
--     "entorno":"production"}}}'::jsonb);                                       -- true
-- select public.confirmar_pago_paddle('ref-amp', 'txn_...', 'ctm_...', 'production');
--   → 'activado' si cupo/fin cuadran; 'revision' (motivo alcance_incompatible:flow:cupo_cambiado)
--     si el cupo cambió entre la cotización y el pago.
