-- Clasificación: REQUERIDA POR EL BACKEND — ronda 3 de suscripciones/pagos (2026-12-03).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- TRAMOS DE VIGENCIA: cada período comprado deja una FILA PROPIA en app_vigencia_tramos
-- (compra, renovación, ampliación de cupo, cambio de plan, venta manual) y
-- app_suscripciones pasa a ser una PROYECCIÓN: la fila por (usuario, módulo) que el
-- cliente, mis_accesos y ~40 usos ya leen sigue existiendo, pero su fecha_fin/puestos se
-- RECALCULAN de los tramos — así ninguna llamada del cliente cambia.
--
-- Piezas:
--   1) app_pagos: modo ('individual'|'empresarial') + tipo_compra (nullables — el EDGE los
--      llenará en R3-compra-tipos; mientras tanto activar_suscripciones infiere) y el tope
--      de monto pasa a >= 0 (una venta manual negociada puede ser $0).
--   2) app_config.valor_texto + clave 'entorno_pagos' (fallback 'production'): los tramos
--      de OTRO entorno (p. ej. sandbox) no dan acceso ni cupo en esta base. CONSECUENCIA
--      DOCUMENTADA: un pago de sandbox deja de dar acceso aquí — era la práctica correcta
--      pero hoy no estaba en la BD.
--   3) app_vigencia_tramos: tabla + RLS cerrado (solo se lee vía funciones definer) +
--      índices (user_id, modulo, inicio) y (pago_id).
--   4) cupo_efectivo_en(): cupo del tramo base que cubre un instante + SUMA de ampliaciones
--      vigentes. LEGADO: sin tramo que cubra, manda la proyección (filas pre-tramos).
--   5) miembro_tiene_asiento(): el TITULAR OCUPA 1 puesto (decisión de producto: antes el
--      titular no consumía cupo; ahora asignables = cupo efectivo − 1) y los miembros
--      entran por orden de asignación (created_at) — si el cupo baja, el último queda
--      fuera. Preparación R4 (reducción programada).
--   6) activar_modulo_tramos(): auxiliar COMPARTIDA que crea el tramo y reproyecta. El
--      edge/E2E la llamará directo (p. ej. cambio de plan).
--   7) activar_suscripciones(): MISMA FIRMA (text, text) returns void e idempotencia por
--      estado='aprobado' FOR UPDATE intactas — confirmar_pago_paddle no cambia. Tipo de
--      compra INFERIDO (suscripción activa → renovacion; si no → compra) hasta que el edge
--      mande modo/tipo_compra.
--   8) acceso_modulo / empresa_lectura / empresa_escritura: leen tramos del entorno
--      configurado (+ ventas manuales, siempre) con el brazo LEGADO de proyección intacto
--      para filas sin tramos — nadie pierde acceso al aplicar esta migración.
--   9) asignar_puesto: cupo disponible = cupo_efectivo − 1 (titular) − asignados. NO toca
--      puede_editar=true (cambio a solo-lectura por defecto es R4).
--  10) registrar_venta_manual(): orden aprobado directa (sin txn, sin pasarela) + tramos
--      'venta_manual' — para los 25+ puestos negociados.
--  11) Backfill INFORMATIVO de tramos históricos desde app_pagos aprobados: un tramo por
--      (pago, módulo) con estado='historico'. APROXIMADO a sabiendas: NO reconstruye
--      acumulaciones de renovaciones anticipadas (fin = aprobado_at + periodo del pago);
--      el acceso real de los usuarios históricos lo sigue dando el brazo legado de
--      proyección. Ventas manuales viejas son indistinguibles → no se backfillan.
--
-- Re-ejecutable. Regla del repo: redefine deployment_schema_version() (gate de deploy,
-- scripts/schemaGate.mjs).
begin;

-- ═══ 1) app_pagos: modo + tipo_compra + monto >= 0 ═════════════════════════════════════
-- Nullables: las órdenes históricas quedan null y las funciones INFIEREN (sin corte).
-- Nombres de CHECK estables (patrón 20261023000000): se borra CUALQUIER check previo sobre
-- la columna y se recrea. (Dollar-quoting anónimo sin etiqueta: el replay de PGlite en los
-- tests no soporta etiquetas de dollar-quoting.)
alter table public.app_pagos add column if not exists modo text;
alter table public.app_pagos add column if not exists tipo_compra text;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.app_pagos'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%modo%'
  loop
    execute format('alter table public.app_pagos drop constraint %I', c.conname);
  end loop;
  for c in
    select conname from pg_constraint
     where conrelid = 'public.app_pagos'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%tipo_compra%'
  loop
    execute format('alter table public.app_pagos drop constraint %I', c.conname);
  end loop;
  -- Venta manual negociada puede ser $0 (cortesía/compendio); los cobros reales del edge
  -- siguen llegando > 0 verificados server-side.
  for c in
    select conname from pg_constraint
     where conrelid = 'public.app_pagos'::regclass and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%monto_centavos%'
  loop
    execute format('alter table public.app_pagos drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.app_pagos
  add constraint app_pagos_modo_check check (modo in ('individual', 'empresarial'));
alter table public.app_pagos
  add constraint app_pagos_tipo_compra_check
  check (tipo_compra in ('compra', 'renovacion', 'ampliacion', 'cambio_plan'));
alter table public.app_pagos
  add constraint app_pagos_monto_check check (monto_centavos >= 0);

-- ═══ 2) Entorno de pagos configurado (nueva clave de config, con fallback) ═════════════
-- app_config.valor es boolean (flags); el entorno necesita texto → columna valor_texto.
alter table public.app_config add column if not exists valor_texto text;

insert into public.app_config (clave, valor, valor_texto)
values ('entorno_pagos', false, 'production')
on conflict (clave) do nothing;

-- Qué entorno de pasarela da acceso EN ESTA BASE. Sin fila → 'production' (el default de
-- producción: los históricos sin entorno sellado cuentan como production, igual que en
-- confirmar_pago_paddle).
create or replace function public.entorno_pagos_configurado()
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select valor_texto from public.app_config where clave = 'entorno_pagos'),
    'production'
  );
$$;
revoke execute on function public.entorno_pagos_configurado() from public, anon, authenticated;
grant execute on function public.entorno_pagos_configurado() to service_role;

-- ═══ 3) app_vigencia_tramos: un período comprado = una fila ════════════════════════════
create table if not exists public.app_vigencia_tramos (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  modulo text not null check (modulo in ('flow', 'manage')),
  pago_id bigint references public.app_pagos(id) on delete set null,
  -- 'historico' SOLO lo escribe el backfill (historial informativo) y el cierre suave del
  -- cambio de plan; 'venta_manual' lo escribe registrar_venta_manual.
  tipo_compra text not null check (tipo_compra in (
    'compra', 'renovacion', 'ampliacion', 'cambio_plan', 'venta_manual', 'historico')),
  inicio timestamptz not null,
  fin timestamptz not null,
  -- Puestos del TRAMO: base = cupo del plan; ampliación = puestos ADICIONALES.
  cupo int not null check (cupo >= 1),
  estado text not null default 'vigente' check (estado in ('vigente', 'revocado', 'historico')),
  -- Del pago si existe; ventas manuales null (cuentan en cualquier entorno).
  entorno text check (entorno in ('sandbox', 'production')),
  revocado_por_pago_id bigint,
  created_at timestamptz not null default now()
);

alter table public.app_vigencia_tramos enable row level security;
revoke all on public.app_vigencia_tramos from public, anon, authenticated;
grant select, insert, update on public.app_vigencia_tramos to service_role;

create index if not exists app_vigencia_tramos_usuario_idx
  on public.app_vigencia_tramos (user_id, modulo, inicio);
create index if not exists app_vigencia_tramos_pago_idx
  on public.app_vigencia_tramos (pago_id);

-- ═══ 4) cupo_efectivo_en: cuántos puestos hay en un instante dado ══════════════════════
-- Cupo del tramo BASE más recientemente pagado cuya ventana alcanza p_t (fin > p_t) +
-- SUMA de ampliaciones vigentes que SÍ cubren p_t. OJO: el base NO exige inicio <= p_t —
-- una renovación anticipada SUBE el cupo de inmediato, exactamente como hace hoy el
-- upsert `puestos = excluded.puestos` (compatible con el comportamiento actual). Los
-- tramos de OTRO entorno no cuentan (ni base ni ampliación); la venta manual (entorno
-- null) siempre. LEGADO: si NINGÚN tramo vigente alcanza p_t, manda la proyección
-- app_suscripciones (filas pre-tramos y usuarios históricos del backfill).
create or replace function public.cupo_efectivo_en(p_uid uuid, p_modulo text, p_t timestamptz)
returns int language plpgsql stable security definer set search_path = public as $$
declare
  v_base int;
  v_extra int;
  v_proyeccion public.app_suscripciones%rowtype;
begin
  select t.cupo into v_base
    from public.app_vigencia_tramos t
    where t.user_id = p_uid and t.modulo = p_modulo
      and t.estado = 'vigente'
      and t.tipo_compra in ('compra', 'renovacion', 'cambio_plan', 'venta_manual')
      and t.fin > p_t
      and (t.entorno is null or t.entorno = public.entorno_pagos_configurado())
    order by t.inicio desc, t.id desc
    limit 1;

  select sum(t.cupo) into v_extra
    from public.app_vigencia_tramos t
    where t.user_id = p_uid and t.modulo = p_modulo
      and t.estado = 'vigente'
      and t.tipo_compra = 'ampliacion'
      and t.inicio <= p_t and t.fin > p_t
      and (t.entorno is null or t.entorno = public.entorno_pagos_configurado());

  if v_base is null and v_extra is null then
    -- Legado (sin tramos, o solo el historial del backfill): la proyección manda.
    select * into v_proyeccion from public.app_suscripciones
      where user_id = p_uid and modulo = p_modulo
        and estado = 'activa' and fecha_fin > p_t;
    return coalesce(v_proyeccion.puestos, 0);
  end if;

  return coalesce(v_base, 0) + coalesce(v_extra, 0);
end;
$$;
revoke execute on function public.cupo_efectivo_en(uuid, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.cupo_efectivo_en(uuid, text, timestamptz) to service_role;

-- ═══ 5) miembro_tiene_asiento: el titular ocupa 1 y los miembros entran por orden ══════
-- Decisión de producto: 1 puesto = el titular; asignables = cupo efectivo − 1. Si el cupo
-- baja (fin de una ampliación, reducción R4), los miembros con asignación MÁS NUEVA quedan
-- fuera primero — el asiento se juzga contra el INSTANTE p_t (2-3 miembros típicos: el
-- corrido es barato).
create or replace function public.miembro_tiene_asiento(
  p_owner uuid, p_modulo text, p_miembro uuid, p_t timestamptz
)
returns boolean language sql stable security definer set search_path = public as $$
  select m.orden <= greatest(public.cupo_efectivo_en(p_owner, p_modulo, p_t) - 1, 0)
  from (
    select m2.user_id,
           row_number() over (order by m2.created_at, m2.id) as orden
    from public.app_suscripciones_miembros m2
    join public.app_suscripciones s2 on s2.id = m2.suscripcion_id
    where s2.user_id = p_owner and s2.modulo = p_modulo
  ) m
  where m.user_id = p_miembro;
$$;
revoke execute on function public.miembro_tiene_asiento(uuid, text, uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.miembro_tiene_asiento(uuid, text, uuid, timestamptz)
  to service_role;

-- ═══ 6) activar_modulo_tramos: auxiliar compartida (tramo + reproyección) ══════════════
-- La llama activar_suscripciones por cada módulo del pago y la llamará el edge/E2E directo
-- (p. ej. cambio de plan de R3-compra-tipos). Recibe el PERIODO del pago (no un intervalo)
-- para reproyectar app_suscripciones.periodo igual que hoy. Devuelve el fin del tramo.
-- Cambio de plan: cierra el tramo base vigente a 'historico' (revocación suave, auditable,
-- no borra) y abre el nuevo desde now() — el reloj NO se acumula en un cambio de plan.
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
  v_fin_proyectado timestamptz;
  v_cupo_hoy int;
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
    update public.app_vigencia_tramos t
      set estado = 'historico', revocado_por_pago_id = p_pago_id
      where t.user_id = p_user_id and t.modulo = p_modulo
        and t.estado = 'vigente'
        and t.tipo_compra in ('compra', 'renovacion', 'cambio_plan', 'venta_manual');
  end if;

  if p_tipo in ('ampliacion', 'cambio_plan') then
    -- Ampliación compra CUPO extra (ventana propia); cambio de plan arranca de cero.
    v_inicio := now();
    v_fin := now() + v_delta;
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
      set periodo = excluded.periodo,
          estado = 'activa',
          updated_at = now(),
          fecha_fin = excluded.fecha_fin,
          puestos = greatest(excluded.puestos, 1);
  end if;
  -- Sin tramos que cuenten en este entorno (p. ej. compra 100% sandbox): la proyección
  -- queda intacta (o no se crea) — el tramo existe solo como registro del pago.
  return v_fin;
end;
$$;
revoke execute on function public.activar_modulo_tramos(uuid, text, text, int, text, bigint, text)
  from public, anon, authenticated;
grant execute on function public.activar_modulo_tramos(uuid, text, text, int, text, bigint, text)
  to service_role;

-- ═══ 7) activar_suscripciones: misma firma, ahora crea tramos ══════════════════════════
-- Idempotencia intacta (estado='aprobado' + FOR UPDATE + cierre del race). Por módulo del
-- pago: INFIERE el tipo (suscripción activa → renovacion; primera compra o vencida →
-- compra) hasta que el edge llene modo/tipo_compra en R3-compra-tipos.
create or replace function public.activar_suscripciones(p_referencia text, p_txn_id text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_pago public.app_pagos%rowtype;
  v_mod text;
  v_cupo int;
  v_hay_activa boolean;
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
    v_tipo := case when v_hay_activa then 'renovacion' else 'compra' end;
    perform public.activar_modulo_tramos(
      v_pago.user_id, v_mod, v_tipo, v_cupo, v_pago.periodo, v_pago.id, v_pago.paddle_entorno);
  end loop;
end;
$$;
-- Misma firma → grants vigentes se conservan; re-emitidos por claridad (create or replace
-- resetea la ACL al default PUBLIC).
revoke execute on function public.activar_suscripciones(text, text) from public, anon, authenticated;
grant execute on function public.activar_suscripciones(text, text) to service_role;

-- ═══ 8) acceso_modulo: tramos del entorno configurado + brazo legado intacto ═══════════
create or replace function public.acceso_modulo(p_uid uuid, p_modulo text)
returns boolean language sql stable security definer set search_path = public as $$
  select not public.suscripciones_habilitadas()
    -- Dueño: tramo vigente que cubre ahora, del entorno configurado (venta manual: siempre).
    or exists (
      select 1 from public.app_vigencia_tramos t
      where t.user_id = p_uid and t.modulo = p_modulo
        and t.estado = 'vigente' and t.inicio <= now() and t.fin > now()
        and (t.entorno is null or t.entorno = public.entorno_pagos_configurado())
    )
    -- Legado pre-tramos (y usuarios del backfill): la proyección manda mientras NO exista
    -- un tramo vigente del entorno configurado que cubra ahora — nadie pierde acceso al
    -- aplicar esta migración.
    or exists (
      select 1 from public.app_suscripciones s
      where s.user_id = p_uid and s.modulo = p_modulo
        and s.estado = 'activa' and s.fecha_fin > now()
        and not exists (
          select 1 from public.app_vigencia_tramos t
          where t.user_id = s.user_id and t.modulo = s.modulo
            and t.estado = 'vigente' and t.inicio <= now() and t.fin > now()
            and (t.entorno is null or t.entorno = public.entorno_pagos_configurado())
        )
    )
    -- Miembro con asiento en la suscripción vigente del dueño (ahora también por cupo).
    or exists (
      select 1 from public.app_suscripciones_miembros m
      join public.app_suscripciones s on s.id = m.suscripcion_id
      where m.user_id = p_uid and s.modulo = p_modulo
        and s.estado = 'activa' and s.fecha_fin > now()
        and public.miembro_tiene_asiento(s.user_id, s.modulo, m.user_id, now())
    );
$$;

-- Lectura compartida: dueño, o miembro VIGENTE que conserva asiento al cupo de hoy.
create or replace function public.empresa_lectura(p_owner uuid, p_modulo text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_owner = (select auth.uid())
    or exists (
      select 1 from public.app_suscripciones_miembros m
      join public.app_suscripciones s on s.id = m.suscripcion_id
      where m.user_id = (select auth.uid()) and s.user_id = p_owner
        and s.modulo = p_modulo and s.estado = 'activa' and s.fecha_fin > now()
        and public.miembro_tiene_asiento(p_owner, p_modulo, m.user_id, now())
    );
$$;

-- Escritura compartida: lectura + puede_editar.
create or replace function public.empresa_escritura(p_owner uuid, p_modulo text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_owner = (select auth.uid())
    or exists (
      select 1 from public.app_suscripciones_miembros m
      join public.app_suscripciones s on s.id = m.suscripcion_id
      where m.user_id = (select auth.uid()) and s.user_id = p_owner
        and s.modulo = p_modulo and m.puede_editar
        and s.estado = 'activa' and s.fecha_fin > now()
        and public.miembro_tiene_asiento(p_owner, p_modulo, m.user_id, now())
    );
$$;

-- ACL re-emitidas: create or replace resetea a EXECUTE para PUBLIC (hardening
-- 20261005000020 revocaba public+anon; authenticated las necesita las policies).
revoke execute on function public.empresa_lectura(uuid, text), public.empresa_escritura(uuid, text)
  from public, anon;
grant execute on function public.empresa_lectura(uuid, text), public.empresa_escritura(uuid, text)
  to authenticated;

-- ═══ 9) asignar_puesto: el titular ocupa 1 puesto ══════════════════════════════════════
-- Cuerpo vigente (20261004000000) con el contador de cupo cambiado por cupo_efectivo_en − 1
-- (titular) − asignados. El FOR UPDATE de la fila de app_suscripciones SEGUIRA serializando
-- dos asignaciones simultáneas → el invariante count <= asignables se cumple. puede_editar
-- sigue naciendo true (cambio a solo-lectura por defecto es R4).
create or replace function public.asignar_puesto(p_suscripcion_id bigint, p_email text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_sus public.app_suscripciones%rowtype;
  v_miembro_id uuid;
  v_asignables int;
  v_email text := btrim(coalesce(p_email, ''));
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  -- FOR UPDATE: serializa asignaciones concurrentes — cierre del race de sobrecupo.
  select * into v_sus from public.app_suscripciones
    where id = p_suscripcion_id and user_id = uid
    for update;
  if not found then raise exception 'no_autorizado'; end if;
  if v_sus.estado <> 'activa' or v_sus.fecha_fin <= now() then
    raise exception 'suscripcion_vencida';
  end if;
  if v_email = '' or char_length(v_email) > 200 then raise exception 'email_invalido'; end if;

  select u.id into v_miembro_id from auth.users u where lower(u.email) = lower(v_email);
  if v_miembro_id is null then raise exception 'usuario_no_encontrado'; end if;
  if v_miembro_id = uid then raise exception 'no_puedes_asignarte'; end if;
  if exists (select 1 from public.app_suscripciones_miembros
             where suscripcion_id = v_sus.id and user_id = v_miembro_id) then
    raise exception 'ya_es_miembro';
  end if;
  -- Titular ocupa 1: asignables = cupo efectivo HOY (base + ampliaciones vigentes) − 1.
  v_asignables := greatest(public.cupo_efectivo_en(uid, v_sus.modulo, now()) - 1, 0)
    - (select count(*) from public.app_suscripciones_miembros
       where suscripcion_id = v_sus.id);
  if v_asignables <= 0 then raise exception 'sin_puestos_disponibles'; end if;

  insert into public.app_suscripciones_miembros (suscripcion_id, user_id, asignado_por, puede_editar)
  values (v_sus.id, v_miembro_id, uid, true);
  return jsonb_build_object('user_id', v_miembro_id, 'email', v_email, 'puede_editar', true);
end;
$$;
revoke execute on function public.asignar_puesto(bigint, text) from public, anon;
grant execute on function public.asignar_puesto(bigint, text) to authenticated;

-- ═══ 10) registrar_venta_manual: la vía de los 25+ puestos negociados ═════════════════
-- Crea la orden DIRECTAMENTE aprobada (sin txn_id, sin pasarela — el webhook jamás la
-- tocará porque busca referencia+txn_id) y sus tramos 'venta_manual' (cuentan SIEMPRE,
-- en cualquier entorno). Solo service_role (soporte la ejecuta).
create or replace function public.registrar_venta_manual(
  p_uid uuid,
  p_modulos text[],
  p_periodo text,
  p_cupos jsonb,
  p_referencia_nota text default null
)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_referencia text := coalesce(nullif(btrim(coalesce(p_referencia_nota, '')), ''),
                                'manual-' || gen_random_uuid()::text);
  v_pago_id bigint;
  v_mod text;
  v_cupo int;
begin
  if p_uid is null then raise exception 'usuario_requerido'; end if;
  if p_modulos is null or array_length(p_modulos, 1) is null then
    raise exception 'modulos_requeridos';
  end if;
  if p_periodo not in ('mensual', 'semestral', 'anual') then
    raise exception 'periodo_invalido';
  end if;
  if exists (select 1 from public.app_pagos where referencia = v_referencia) then
    raise exception 'referencia_duplicada';
  end if;
  if not exists (select 1 from auth.users where id = p_uid) then
    raise exception 'usuario_no_encontrado';
  end if;

  insert into public.app_pagos
    (referencia, user_id, modulos, periodo, monto_centavos, moneda, estado,
     puestos_por_modulo, modo, aprobado_at)
  values
    (v_referencia, p_uid, p_modulos, p_periodo, 0, 'USD', 'aprobado',
     coalesce(p_cupos, '{}'::jsonb),
     case when exists (
       select 1 from jsonb_each_text(coalesce(p_cupos, '{}'::jsonb)) c(clave, valor)
       where c.valor ~ '^[0-9]+$' and c.valor::int > 1
     ) then 'empresarial' else 'individual' end,
     now())
  returning id into v_pago_id;

  foreach v_mod in array p_modulos loop
    v_cupo := greatest(coalesce((p_cupos ->> v_mod)::int, 1), 1);
    perform public.activar_modulo_tramos(
      p_uid, v_mod, 'venta_manual', v_cupo, p_periodo, v_pago_id, null);
  end loop;
  return v_referencia;
end;
$$;
revoke execute on function public.registrar_venta_manual(uuid, text[], text, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.registrar_venta_manual(uuid, text[], text, jsonb, text)
  to service_role;

-- ═══ 11) Backfill INFORMATIVO de tramos históricos ════════════════════════════════════
-- Un tramo por (pago aprobado con txn, módulo) con estado='historico': NO da acceso ni
-- cupo (solo los 'vigente' lo hacen) y el fin es APROXIMADO (aprobado_at + periodo del
-- pago, sin reconstruir acumulaciones de renovaciones anticipadas). Es el historial para
-- soporte/auditoría; el acceso real de estos usuarios lo sigue dando el brazo legado de
-- proyección. Ventas manuales viejas (sin txn) son indistinguibles → no se backfillan.
insert into public.app_vigencia_tramos
  (user_id, modulo, pago_id, tipo_compra, inicio, fin, cupo, estado, entorno)
select
  p.user_id,
  m.modulo,
  p.id,
  'historico',
  p.aprobado_at,
  p.aprobado_at + case p.periodo
                    when 'anual' then interval '12 months'
                    when 'semestral' then interval '6 months'
                    else interval '1 month'
                  end,
  greatest(coalesce((p.puestos_por_modulo ->> m.modulo)::int, 1), 1),
  'historico',
  p.paddle_entorno
from public.app_pagos p
cross join lateral unnest(p.modulos) as m(modulo)
where p.estado = 'aprobado'
  and p.txn_id is not null
  and p.aprobado_at is not null
  and not exists (
    select 1 from public.app_vigencia_tramos t
    where t.pago_id = p.id and t.modulo = m.modulo and t.tipo_compra = 'historico'
  );

-- ═══ 12) Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═══════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261203000004::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                              -- 20261203000004
-- select count(*) from public.app_vigencia_tramos where estado='historico'; -- backfill
-- Pago pendiente → activar → tramo 'compra' + proyección con fecha/cupo:
-- select public.activar_suscripciones('ref', 'txn');
-- select tipo_compra, inicio, fin, cupo, entorno from public.app_vigencia_tramos
--  order by id desc limit 1;
-- Compra de 1 puesto → 0 asignables (el titular ocupa el único):
-- select public.asignar_puesto(<id>, 'alguien@test.local');   -- sin_puestos_disponibles
-- Venta manual de 25 puestos → acceso + cupo 25:
-- select public.registrar_venta_manual('<uid>', array['flow'], 'anual', '{"flow":25}', 'nota');
