-- Clasificación: REQUERIDA POR EL BACKEND — ronda de remediación H-06 (2026-12-04).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- REVERSIÓN DE CONTRACARGO: al ganar la disputa, Paddle manda un ajuste NUEVO
-- (action='chargeback_reverse') y registrar_ajuste_pago restauraba los tramos, pero la
-- orden se quedaba en 'revision' con motivo 'contracargo' para siempre (el acceso volvía
-- por los tramos, pero la orden seguía fuera del circuito y soporte tenía que cerrarla a
-- mano). Ahora, tras 'revertido':
--   · si motivo_revision = 'contracargo' y NO hay un reembolso_parcial registrado para
--     esa orden → estado='aprobado', motivo_revision=null (orden y acceso concuerdan);
--   · una revisión INDEPENDIENTE (monto_menor, reembolso_parcial, alcance…) se conserva
--     intacta: la reversión solo devuelve lo que el contracargo había quitado.
-- Misma firma, misma idempotencia por adjustment_id, mismo resto de la política de
-- 20261203000005. Re-ejecutable. Regla del repo: redefine deployment_schema_version().
begin;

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
  v_prev text;
  v_pago public.app_pagos%rowtype;
  v_resultado text;
  v_mod text;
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
    -- Reenvío de Paddle: mismo adjustment_id → mismo resultado, marcado duplicado.
    select a.resultado into v_prev
      from public.app_pago_ajustes a
      where a.adjustment_id = p_adjustment_id;
    if found then
      return jsonb_build_object('resultado', v_prev, 'duplicado', true);
    end if;

    -- Orden de origen por txn_id (la más reciente si históricamente hubiera dos).
    if p_txn_id is not null and btrim(p_txn_id) <> '' then
      select * into v_pago
        from public.app_pagos
        where txn_id = p_txn_id
        order by id desc
        limit 1
        for update;
    end if;
    if not found then
      insert into public.app_pago_ajustes
        (adjustment_id, txn_id, pago_id, accion, monto_centavos, motivo, resultado, entorno, occurred_at)
      values
        (p_adjustment_id, p_txn_id, null, p_accion, p_monto_centavos, p_motivo,
         'sin_efecto', p_entorno, p_occurred_at);
      return jsonb_build_object('resultado', 'sin_efecto', 'duplicado', false);
    end if;

    if p_accion in ('reembolso_total', 'contracargo') then
      -- Revoca TODOS los tramos vigentes de ESA orden (una txn puede cubrir varios módulos).
      update public.app_vigencia_tramos
        set estado = 'revocado', revocado_por_pago_id = null
        where pago_id = v_pago.id and estado = 'vigente';
      v_resultado := 'tramos_revocados';
    elsif p_accion = 'reversion'
      and exists (
        select 1 from public.app_pago_ajustes a
        where a.pago_id = v_pago.id and a.resultado = 'tramos_revocados'
      ) then
      -- Se ganó la disputa: devuelve los tramos que un ajuste previo de esta orden revocó.
      update public.app_vigencia_tramos
        set estado = 'vigente', revocado_por_pago_id = null
        where pago_id = v_pago.id and estado = 'revocado';
      v_resultado := 'revertido';

      -- H-06: la orden vuelve a 'aprobado' SOLO si su revisión era la del contracargo y no
      -- hay un reembolso parcial (revisión independiente) que deba conservarse.
      if v_pago.motivo_revision = 'contracargo'
         and not exists (
           select 1 from public.app_pago_ajustes a
           where a.pago_id = v_pago.id and a.accion = 'reembolso_parcial'
         ) then
        update public.app_pagos
          set estado = 'aprobado', motivo_revision = null
          where id = v_pago.id and estado = 'revision';
      end if;
    elsif p_accion = 'reversion' then
      v_resultado := 'sin_efecto'; -- nadie revocó antes: nada que devolver
    else -- reembolso_parcial
      v_resultado := 'revision';   -- tramos intactos; cupo/tiempo se decide a mano
    end if;

    -- La orden sale del circuito de acceso salvo en la reversión (y solo si estaba
    -- pendiente/aprobada: una 'revision' previa conserva SU motivo original).
    if p_accion <> 'reversion' then
      update public.app_pagos
        set estado = 'revision',
            motivo_revision = case p_accion
                                 when 'contracargo' then 'contracargo'
                                 when 'reembolso_parcial' then 'reembolso_parcial'
                                 else 'reembolso_total'
                               end
        where id = v_pago.id and estado in ('pendiente', 'aprobado');
    end if;

    -- Reproyección por módulo de la orden (solo cuando los tramos se movieron).
    if v_resultado in ('tramos_revocados', 'revertido') then
      foreach v_mod in array v_pago.modulos loop
        perform public.reproyectar_suscripcion_tramos(v_pago.user_id, v_mod, v_pago.periodo);
      end loop;
    end if;

    insert into public.app_pago_ajustes
      (adjustment_id, txn_id, pago_id, accion, monto_centavos, motivo, resultado, entorno, occurred_at)
    values
      (p_adjustment_id, p_txn_id, v_pago.id, p_accion, p_monto_centavos, p_motivo,
       v_resultado, p_entorno, p_occurred_at);
    return jsonb_build_object('resultado', v_resultado, 'duplicado', false);
  exception
    when unique_violation then
      -- Carrera de reenvíos: el primer insert ganó; este perdedor ABORTÓ con TODOS sus
      -- efectos (revocación incluida) y reporta el resultado del ganador.
      select a.resultado into v_prev
        from public.app_pago_ajustes a
        where a.adjustment_id = p_adjustment_id;
      return jsonb_build_object('resultado', coalesce(v_prev, 'sin_efecto'), 'duplicado', true);
  end;
end;
$$;
revoke execute on function public.registrar_ajuste_pago(text, text, text, bigint, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.registrar_ajuste_pago(text, text, text, bigint, text, text, timestamptz)
  to service_role;

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═══════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261204000003::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                  -- 20261204000003
-- aprobado → contracargo → reversión:
-- select public.registrar_ajuste_pago('adj_c', 'txn_1', 'contracargo', 2500, null, 'production', now());
-- select public.registrar_ajuste_pago('adj_r', 'txn_1', 'reversion', 2500, null, 'production', now());
-- select estado, motivo_revision from public.app_pagos where txn_id = 'txn_1'; -- aprobado | null
-- Con un reembolso_parcial previo, la reversión conserva la revisión:
-- select public.registrar_ajuste_pago('adj_p', 'txn_2', 'reembolso_parcial', 500, null, 'production', now());
-- select public.registrar_ajuste_pago('adj_c2', 'txn_2', 'contracargo', 2500, null, 'production', now());
-- select public.registrar_ajuste_pago('adj_r2', 'txn_2', 'reversion', 2500, null, 'production', now());
-- select estado, motivo_revision from public.app_pagos where txn_id = 'txn_2'; -- revision | reembolso_parcial
