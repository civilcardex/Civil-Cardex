-- Clasificación: REQUERIDA POR EL BACKEND — auditoría integral 2026-12-07 (pagos).
-- ═══════════════════════════════════════════════════════════════════════════════════════════
-- AJUSTES DE PAGO: dos problemas de la política de 20261203000005/20261204000003.
--   1) ORDEN DE LLEGADA: un ajuste (reembolso/contracargo) que llegaba ANTES de que la
--      transacción estuviera vinculada a su orden se perdía como 'sin_efecto', y un reenvío
--      devolvía ese resultado guardado. Ahora queda 'pendiente' y se reprocesa al vincular
--      la transacción o por una tarea de conciliación (reprocesar_ajustes_pendientes).
--   2) ESTADO EFECTIVO: la reversión restauraba tramos si existía CUALQUIER ajuste previo de
--      la orden, sin distinguir un reembolso total vigente. Ahora el efecto se recalcula
--      ordenando TODOS los ajustes por occurred_at: una reversión solo quita el contracargo
--      más reciente aún vigente, y un reembolso total vigente conserva su efecto.
-- También se registra el entorno y se limita el efecto a los ajustes del entorno de la orden.
-- Re-ejecutable. Regla del repo: redefine deployment_schema_version().
begin;

-- ═══ 1) El ledger admite filas PENDIENTES (orden aún no vinculada) ═════════════════════════
alter table public.app_pago_ajustes drop constraint if exists app_pago_ajustes_resultado_check;
alter table public.app_pago_ajustes
  add constraint app_pago_ajustes_resultado_check
  check (resultado in ('pendiente', 'tramos_revocados', 'revision', 'sin_efecto', 'revertido'));

create index if not exists app_pago_ajustes_pendientes_idx
  on public.app_pago_ajustes (txn_id) where resultado = 'pendiente';

-- ═══ 2) Estado EFECTIVO de una orden: pila de revocaciones en orden de occurred_at ════════
create or replace function public.recalcular_efectos_orden(
  p_pago_id bigint,
  p_ajuste_id bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pago public.app_pagos%rowtype;
  v_aj public.app_pago_ajustes%rowtype;
  v_tipos text[] := '{}';            -- pila de revocaciones activas (reembolso_total/contracargo)
  v_activo boolean;
  v_motivo text;
  v_revocados int := 0;
  v_restaurados int := 0;
  v_mod text;
  v_hubo_revocacion boolean := false;
  v_objetivo boolean := null;
  i int;
begin
  select * into v_pago from public.app_pagos where id = p_pago_id for update;
  if not found then return jsonb_build_object('resultado', 'orden_inexistente'); end if;

  for v_aj in
    select * from public.app_pago_ajustes
      where pago_id = p_pago_id
        and (resultado <> 'pendiente' or id = p_ajuste_id)
        and (entorno is null or v_pago.paddle_entorno is null or entorno = v_pago.paddle_entorno)
      order by coalesce(occurred_at, created_at), created_at, id
  loop
    if v_aj.accion in ('reembolso_total', 'contracargo') then
      v_tipos := array_append(v_tipos, v_aj.accion);
      v_hubo_revocacion := true;
      if v_aj.id = p_ajuste_id then v_objetivo := true; end if;
    elsif v_aj.accion = 'reversion' then
      -- Una reversión deshace el CONTRACARGO vigente más reciente; un reembolso total
      -- vigente NO se toca (conserva su efecto).
      for i in reverse greatest(coalesce(array_length(v_tipos, 1), 0), 1)..1 loop
        if v_tipos[i] = 'contracargo' then
          v_tipos := v_tipos[1:i-1] || v_tipos[i+1:array_length(v_tipos, 1)];
          if v_aj.id = p_ajuste_id then v_objetivo := true; end if;
          exit;
        end if;
      end loop;
      if v_aj.id = p_ajuste_id and v_objetivo is null then v_objetivo := false; end if;
    end if;
  end loop;

  v_activo := coalesce(array_length(v_tipos, 1), 0) > 0;
  v_motivo := case when v_activo then v_tipos[array_length(v_tipos, 1)] else null end;

  if v_activo then
    with movidos as (
      update public.app_vigencia_tramos
        set estado = 'revocado', revocado_por_pago_id = p_pago_id
        where pago_id = p_pago_id and estado = 'vigente'
        returning 1
    )
    select count(*) into v_revocados from movidos;
  else
    with movidos as (
      update public.app_vigencia_tramos
        set estado = 'vigente', revocado_por_pago_id = null
        where pago_id = p_pago_id and estado = 'revocado'
          and (
            revocado_por_pago_id = p_pago_id
            or (revocado_por_pago_id is null and v_hubo_revocacion)
          )
        returning 1
    )
    select count(*) into v_restaurados from movidos;
  end if;

  -- Estado de la orden: la revisión por ajustes manda, salvo un motivo independiente
  -- (monto_menor, alcance…) que no se pisa.
  if v_activo then
    update public.app_pagos
      set estado = 'revision',
          motivo_revision = case
            when motivo_revision is null
              or motivo_revision in ('contracargo', 'reembolso_total', 'reembolso_parcial')
              then v_motivo
            else motivo_revision
          end
      where id = p_pago_id and estado in ('pendiente', 'aprobado', 'revision');
  elsif exists (
    select 1 from public.app_pago_ajustes
    where pago_id = p_pago_id and accion = 'reembolso_parcial'
  ) then
    update public.app_pagos
      set estado = 'revision', motivo_revision = 'reembolso_parcial'
      where id = p_pago_id
        and (
          motivo_revision is null
          or motivo_revision in ('contracargo', 'reembolso_total', 'reembolso_parcial')
        );
  elsif v_pago.motivo_revision in ('contracargo', 'reembolso_total') then
    update public.app_pagos
      set estado = 'aprobado', motivo_revision = null
      where id = p_pago_id;
  end if;

  if v_revocados > 0 or v_restaurados > 0 then
    foreach v_mod in array v_pago.modulos loop
      perform public.reproyectar_suscripcion_tramos(v_pago.user_id, v_mod, v_pago.periodo);
    end loop;
  end if;

  return jsonb_build_object(
    'revocado', v_activo,
    'motivo', v_motivo,
    'revocados', v_revocados,
    'restaurados', v_restaurados,
    'objetivo_efectivo', v_objetivo
  );
end;
$$;

-- ═══ 3) Resolución de UN ajuste (liga la orden si ya existe y recalcula) ══════════════════
create or replace function public._resolver_ajuste(p_ajuste_id bigint)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_aj public.app_pago_ajustes%rowtype;
  v_pago_id bigint;
  v_info jsonb;
  v_label text;
begin
  select * into v_aj from public.app_pago_ajustes where id = p_ajuste_id for update;
  if not found then return 'sin_efecto'; end if;
  if v_aj.pago_id is null and v_aj.txn_id is not null and btrim(v_aj.txn_id) <> '' then
    select id into v_pago_id
      from public.app_pagos where txn_id = v_aj.txn_id
      order by id desc limit 1;
    if v_pago_id is not null then
      update public.app_pago_ajustes set pago_id = v_pago_id where id = p_ajuste_id;
      v_aj.pago_id := v_pago_id;
    end if;
  end if;
  if v_aj.pago_id is null then
    return 'pendiente'; -- la orden aún no existe: se reprocesa al vincularla
  end if;

  v_info := public.recalcular_efectos_orden(v_aj.pago_id, p_ajuste_id);
  v_label := case v_aj.accion
    when 'reembolso_total' then 'tramos_revocados'
    when 'contracargo' then 'tramos_revocados'
    when 'reembolso_parcial' then 'revision'
    else case when (v_info->>'objetivo_efectivo')::boolean then 'revertido' else 'sin_efecto' end
  end;
  update public.app_pago_ajustes set resultado = v_label where id = p_ajuste_id;
  return v_label;
end;
$$;

-- ═══ 4) Entrada del webhook: idempotente y con reintento de pendientes ═════════════════════
create or replace function public.registrar_ajuste_pago(
  p_adjustment_id text,
  p_txn_id text,
  p_accion text,
  p_monto_centavos bigint default null,
  p_motivo text default null,
  p_entorno text default null,
  p_occurred_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev public.app_pago_ajustes%rowtype;
  v_id bigint;
  v_label text;
begin
  if p_adjustment_id is null or btrim(p_adjustment_id) = '' then
    raise exception 'ajuste_incompleto';
  end if;
  if p_accion is null or p_accion not in
     ('reembolso_total', 'reembolso_parcial', 'contracargo', 'reversion') then
    raise exception 'accion_invalida';
  end if;
  if p_entorno is not null and p_entorno not in ('sandbox', 'production') then
    raise exception 'entorno_invalido';
  end if;

  begin
    select * into v_prev from public.app_pago_ajustes where adjustment_id = p_adjustment_id;
    if found then
      -- Reenvío: si quedó PENDIENTE (orden no vinculada en su momento) se reintenta ahora;
      -- si ya tenía efecto, se devuelve el mismo resultado.
      v_label := case
        when v_prev.resultado = 'pendiente' then public._resolver_ajuste(v_prev.id)
        else v_prev.resultado
      end;
      return jsonb_build_object('resultado', v_label, 'duplicado', true);
    end if;

    insert into public.app_pago_ajustes
      (adjustment_id, txn_id, pago_id, accion, monto_centavos, motivo, resultado, entorno, occurred_at)
    values
      (p_adjustment_id, p_txn_id, null, p_accion, p_monto_centavos, p_motivo, 'pendiente',
       p_entorno, p_occurred_at)
    returning id into v_id;

    v_label := public._resolver_ajuste(v_id);
    return jsonb_build_object('resultado', v_label, 'duplicado', false);
  exception
    when unique_violation then
      -- Carrera de reenvíos: el primero ganó; el perdedor reporta el resultado del ganador.
      select * into v_prev from public.app_pago_ajustes where adjustment_id = p_adjustment_id;
      v_label := case
        when v_prev.resultado = 'pendiente' then public._resolver_ajuste(v_prev.id)
        else coalesce(v_prev.resultado, 'sin_efecto')
      end;
      return jsonb_build_object('resultado', v_label, 'duplicado', true);
  end;
end;
$$;
revoke execute on function public.registrar_ajuste_pago(text, text, text, bigint, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.registrar_ajuste_pago(text, text, text, bigint, text, text, timestamptz)
  to service_role;

-- ═══ 5) Conciliación: reprocesa los ajustes que esperaban su orden ════════════════════════
create or replace function public.reprocesar_ajustes_pendientes(p_txn_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
  v_n int := 0;
  v_aplicados int := 0;
  v_labels jsonb := '[]'::jsonb;
  v_label text;
begin
  for v_id in
    select id from public.app_pago_ajustes
    where resultado = 'pendiente'
      and (p_txn_id is null or txn_id = p_txn_id)
    order by id
  loop
    v_label := public._resolver_ajuste(v_id);
    v_labels := v_labels || to_jsonb(v_label);
    v_n := v_n + 1;
    if v_label <> 'pendiente' then v_aplicados := v_aplicados + 1; end if;
  end loop;
  return jsonb_build_object('reprocesados', v_n, 'aplicados', v_aplicados, 'resultados', v_labels);
end;
$$;
revoke execute on function public.reprocesar_ajustes_pendientes(text) from public, anon, authenticated;
grant execute on function public.reprocesar_ajustes_pendientes(text) to service_role;

-- Helpers internos: sin EXECUTE para nadie salvo las funciones anteriores (definer).
revoke execute on function public._resolver_ajuste(bigint) from public, anon, authenticated;
revoke execute on function public.recalcular_efectos_orden(bigint, bigint) from public, anon, authenticated;

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═══════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261207000000::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;
