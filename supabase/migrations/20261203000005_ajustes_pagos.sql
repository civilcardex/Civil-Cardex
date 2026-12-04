-- Clasificación: REQUERIDA POR EL BACKEND — ronda 3 de suscripciones/pagos (2026-12-03).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- AJUSTES DE PAGO: reembolsos y contracargos de Paddle sobre compras que YA activaron
-- tramos. El dinero volvió → el acceso financiado por ESA orden muere (o pasa a revisión
-- manual); si Paddle revierte el contracargo (se ganó la disputa), el acceso vuelve.
--
-- Forma REAL del evento (paddle-node-sdk 3.12.0, dist/types/.../adjustment):
--   action: 'refund' | 'chargeback' | 'chargeback_reverse' | 'credit' | 'credit_reverse'
--           | 'chargeback_warning' | 'chargeback_warning_reverse'
--   type:   'full' | 'partial'   (top-level; NO existe 'reversal' como action — la
--           reversión llega como un ajuste NUEVO con action='chargeback_reverse')
--   status: 'pending_approval' | 'approved' | 'rejected' | 'reversed'  (solo 'approved'
--           tiene efecto monetario; reason es texto libre del merchant)
--   (NO existe 'transaction.adjusted' en el SDK: los eventos son adjustment.created y
--   adjustment.updated — este último trae el tránsito pending_approval → approved.)
--
-- Piezas:
--   1) app_pago_ajustes: ledger de ajustes (UNA fila por adjustment_id de Paddle, única →
--      idempotencia) con pago_id a la orden afectada. RLS/revoke/grant como
--      app_webhook_eventos (solo service_role; el canal es el RPC).
--   2) reproyectar_suscripcion_tramos(): MISMA lógica de proyección de 00004 extraída
--      aquí (max fin de tramos vigentes del entorno configurado + cupo_efectivo_en; sin
--      tramos → estado 'cancelada', fecha_fin=now()). La usan los ajustes; 00004 sigue
--      con su copia inline (no se redefine nada de esa migración).
--   3) registrar_ajuste_pago(): RPC SECURITY DEFINER de service_role, idempotente por
--      adjustment_id (reenvío → mismo resultado con duplicado=true; carrera cerrada con
--      unique_violation). Política por acción:
--        · reembolso_total  (action='refund' + type='full') → revoca TODOS los tramos
--          'vigente' de ESA orden (pago_id), orden a 'revision' con motivo_revision,
--          reproyecta por módulo. Los DEMÁS períodos pagados quedan intactos.
--        · contracargo      (action='chargeback') → idéntico a reembolso_total, con su
--          propio motivo_revision.
--        · reembolso_parcial (refund+partial) → orden a 'revision' SIN tocar tramos: a
--          revisión manual hasta definir cómo traduce cupo/tiempo.
--        · reversion        (chargeback_reverse) → re-activa los tramos 'revocado' de la
--          orden y reproyecta; sin ajuste previo que revocara → sin_efecto.
--      Sin orden para el txn_id → 'sin_efecto' registrado (puede llegar un ajuste de una
--      txn no originada aquí). 'credit*' y 'chargeback_warning*' quedan FUERA de la
--      política (el edge los filtra): no dan ni quitan acceso.
-- Re-ejecutable. NO redefine funciones de 00004 (activar_suscripciones, acceso_modulo,
-- cupo_efectivo_en, app_vigencia_tramos quedan intactos). Regla del repo: redefine
-- deployment_schema_version() (gate de deploy, scripts/schemaGate.mjs).
begin;

-- ═══ 1) app_pago_ajustes: ledger de reembolsos y contracargos ══════════════════════════
create table if not exists public.app_pago_ajustes (
  id bigint generated always as identity primary key,
  -- 'adj_...' de Paddle: UNA fila por ajuste; el unique cierra la carrera de reenvíos.
  adjustment_id text not null unique,
  txn_id text,
  -- Orden de app_pagos que financió lo devuelto (null si el txn no es nuestro).
  pago_id bigint references public.app_pagos(id),
  accion text not null check (accion in ('reembolso_total', 'reembolso_parcial', 'contracargo', 'reversion')),
  -- Lo devuelto al cliente en centavos (totals.total del ajuste; null si no vino usable).
  monto_centavos bigint,
  -- reason de Paddle (texto libre del merchant, p. ej. 'Customer request').
  motivo text,
  resultado text not null check (resultado in ('tramos_revocados', 'revision', 'sin_efecto', 'revertido')),
  entorno text check (entorno in ('sandbox', 'production')),
  occurred_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.app_pago_ajustes enable row level security;
revoke all on public.app_pago_ajustes from public, anon, authenticated;
grant select, insert, update on public.app_pago_ajustes to service_role;

create index if not exists app_pago_ajustes_pago_idx
  on public.app_pago_ajustes (pago_id);

-- ═══ 2) reproyectar_suscripcion_tramos: la proyección de 00004, extraída ══════════════
-- Recalcula app_suscripciones del titular para un módulo desde los tramos VIGENTES que
-- QUEDAN (del entorno configurado + ventas manuales): fecha_fin = max fin y puestos =
-- cupo efectivo de hoy; sin tramos que cubran ahora → 'cancelada' con fecha_fin=now() (el
-- brazo legado exige 'activa' + fecha_fin > now(), así que deja de dar acceso). Nunca
-- inserta una fila cancelada vacía: solo actualiza.
create or replace function public.reproyectar_suscripcion_tramos(
  p_user_id uuid,
  p_modulo text,
  p_periodo text default null
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_fin timestamptz;
  v_cupo int;
begin
  select max(t.fin) into v_fin
    from public.app_vigencia_tramos t
    where t.user_id = p_user_id and t.modulo = p_modulo
      and t.estado = 'vigente' and t.fin > now()
      and (t.entorno is null or t.entorno = public.entorno_pagos_configurado());

  if v_fin is not null then
    v_cupo := greatest(public.cupo_efectivo_en(p_user_id, p_modulo, now()), 1);
    update public.app_suscripciones s
      set estado = 'activa', updated_at = now(), fecha_fin = v_fin,
          puestos = greatest(v_cupo, 1)
      where s.user_id = p_user_id and s.modulo = p_modulo;
    if not found then
      -- Proyección ausente con tramos vigentes (raro: fila borrada a mano). El periodo es
      -- informativo: el del pago que financió, o mensual si no llegó ninguno.
      insert into public.app_suscripciones (user_id, modulo, periodo, fecha_fin, puestos, estado)
      values (p_user_id, p_modulo, coalesce(p_periodo, 'mensual'), v_fin, greatest(v_cupo, 1), 'activa');
    end if;
  else
    update public.app_suscripciones s
      set estado = 'cancelada', updated_at = now(), fecha_fin = now()
      where s.user_id = p_user_id and s.modulo = p_modulo;
  end if;
end;
$$;
revoke execute on function public.reproyectar_suscripcion_tramos(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.reproyectar_suscripcion_tramos(uuid, text, text) to service_role;

-- ═══ 3) registrar_ajuste_pago: aplica la política y deja rastro (idempotente) ═════════
-- Devuelve jsonb {resultado, duplicado} para que el edge lo etiquete en
-- app_webhook_eventos. El FOR UPDATE de la orden serializa con confirmar_pago_paddle: un
-- transaction.paid y un ajuste del mismo txn no se intercalan.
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
      -- Ajuste de una txn no originada aquí (u otra plataforma): registrado, sin efecto.
      insert into public.app_pago_ajustes
        (adjustment_id, txn_id, pago_id, accion, monto_centavos, motivo, resultado, entorno, occurred_at)
      values
        (p_adjustment_id, p_txn_id, null, p_accion, p_monto_centavos, p_motivo,
         'sin_efecto', p_entorno, p_occurred_at);
      return jsonb_build_object('resultado', 'sin_efecto', 'duplicado', false);
    end if;

    if p_accion in ('reembolso_total', 'contracargo') then
      -- Revoca TODOS los tramos vigentes de ESA orden (una txn puede cubrir varios
      -- módulos). Los tramos de otras órdenes del titular quedan intactos.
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

-- ═══ 4) Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261203000005::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                     -- 20261203000005
-- Reembolso total de una txn → tramos de esa orden revocados + orden en revisión:
-- select public.registrar_ajuste_pago('adj_1', 'txn_1', 'reembolso_total', 2500, 'Customer request', 'production', now());
--   → {"resultado": "tramos_revocados", "duplicado": false}
-- Reenvío del mismo ajuste → mismo resultado con duplicado (sin doble revocación):
-- select public.registrar_ajuste_pago('adj_1', 'txn_1', 'reembolso_total', 2500, 'Customer request', 'production', now());
--   → {"resultado": "tramos_revocados", "duplicado": true}
-- Parcial → orden 'revision' (motivo reembolso_parcial), tramos intactos:
-- select public.registrar_ajuste_pago('adj_2', 'txn_1', 'reembolso_parcial', 500, null, 'production', now());
-- Contracargo revertido (disputa ganada) → tramos 'revertido':
-- select public.registrar_ajuste_pago('adj_3', 'txn_1', 'reversion', 2500, null, 'production', now());
-- Ajuste de una txn ajena → sin_efecto:
-- select public.registrar_ajuste_pago('adj_4', 'txn_otro', 'reembolso_total', null, null, 'production', now());
