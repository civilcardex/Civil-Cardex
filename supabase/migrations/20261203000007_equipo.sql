begin;

alter table public.app_suscripciones_miembros alter column puede_editar set default false;

alter table public.app_vigencia_tramos add column reduccion_desde timestamptz;

-- Una renovación que baja el cupo surte efecto al cobrarse. Las ampliaciones previas
-- conservan su historial y dejan de sumar mientras rija el tramo que redujo el cupo.
create or replace function public.cupo_efectivo_en(p_uid uuid, p_modulo text, p_t timestamptz)
returns int language plpgsql stable security definer set search_path = '' as $$
declare
  v_base int;
  v_extra int;
  v_reduccion timestamptz;
begin
  select t.cupo into v_base
    from public.app_vigencia_tramos t
    where t.user_id = p_uid and t.modulo = p_modulo and t.estado = 'vigente'
      and t.tipo_compra in ('compra', 'renovacion', 'cambio_plan', 'venta_manual')
      and t.fin > p_t
      and (t.entorno is null or t.entorno = public.entorno_pagos_configurado())
    order by t.inicio desc, t.id desc
    limit 1;
  select max(t.reduccion_desde) into v_reduccion from public.app_vigencia_tramos t
    where t.user_id = p_uid and t.modulo = p_modulo and t.estado = 'vigente'
      and t.fin > p_t and t.reduccion_desde <= p_t
      and (t.entorno is null or t.entorno = public.entorno_pagos_configurado());
  select sum(t.cupo) into v_extra from public.app_vigencia_tramos t
    where t.user_id = p_uid and t.modulo = p_modulo and t.estado = 'vigente'
      and t.tipo_compra = 'ampliacion' and t.inicio <= p_t and t.fin > p_t
      and (v_reduccion is null or t.inicio > v_reduccion)
      and (t.entorno is null or t.entorno = public.entorno_pagos_configurado());
  if v_base is null and v_extra is null then
    select s.puestos into v_base from public.app_suscripciones s
      where s.user_id = p_uid and s.modulo = p_modulo and s.estado = 'activa' and s.fecha_fin > p_t;
  end if;
  return coalesce(v_base, 0) + coalesce(v_extra, 0);
end;
$$;
revoke all on function public.cupo_efectivo_en(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.cupo_efectivo_en(uuid, text, timestamptz) to service_role;

create function public.marcar_reduccion_equipo()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.tipo_compra in ('renovacion', 'cambio_plan')
    and (new.entorno is null or new.entorno = public.entorno_pagos_configurado())
    and new.cupo < public.cupo_efectivo_en(new.user_id, new.modulo, now()) then
    new.reduccion_desde := now();
  end if;
  return new;
end;
$$;
revoke all on function public.marcar_reduccion_equipo() from public, anon, authenticated;
create trigger marcar_reduccion_equipo before insert on public.app_vigencia_tramos
  for each row execute function public.marcar_reduccion_equipo();

create table public.app_equipo_eventos (
  id bigint generated always as identity primary key,
  suscripcion_id bigint not null,
  titular_id uuid not null,
  actor_id uuid not null,
  miembro_id uuid not null,
  modulo text not null check (modulo in ('flow', 'manage')),
  evento text not null check (evento in ('asignacion', 'retiro', 'cambio_rol')),
  rol_anterior boolean,
  rol_nuevo boolean,
  creado_en timestamptz not null default now()
);
create index app_equipo_eventos_suscripcion_idx
  on public.app_equipo_eventos (suscripcion_id, id desc);
alter table public.app_equipo_eventos enable row level security;
revoke all on public.app_equipo_eventos from public, anon, authenticated;

-- El evento usa el mismo commit que la mutación y mantiene su rastro tras retirar el puesto.
create function public.auditar_puesto_equipo()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_miembro uuid;
  v_actor uuid := auth.uid();
  v_evento text;
  v_anterior boolean;
  v_nuevo boolean;
begin
  -- Las bajas por cascada de cuentas y tareas internas no son acciones del titular.
  if v_actor is null then return null; end if;
  if tg_op = 'DELETE' then
    v_id := old.suscripcion_id;
    v_miembro := old.user_id;
    v_evento := 'retiro';
    v_anterior := old.puede_editar;
  elsif tg_op = 'INSERT' then
    v_id := new.suscripcion_id;
    v_miembro := new.user_id;
    v_evento := 'asignacion';
    v_nuevo := new.puede_editar;
  else
    if old.puede_editar is not distinct from new.puede_editar then return null; end if;
    v_id := new.suscripcion_id;
    v_miembro := new.user_id;
    v_evento := 'cambio_rol';
    v_anterior := old.puede_editar;
    v_nuevo := new.puede_editar;
  end if;

  insert into public.app_equipo_eventos
    (suscripcion_id, titular_id, actor_id, miembro_id, modulo, evento, rol_anterior, rol_nuevo)
  select id, user_id, v_actor, v_miembro, modulo, v_evento, v_anterior, v_nuevo
    from public.app_suscripciones where id = v_id and user_id = v_actor;
  return null;
end;
$$;
revoke all on function public.auditar_puesto_equipo() from public, anon, authenticated;
create trigger auditar_puesto_equipo
  after insert or update of puede_editar or delete on public.app_suscripciones_miembros
  for each row execute function public.auditar_puesto_equipo();

create function public.asignar_puesto(p_suscripcion_id bigint, p_email text, p_puede_editar boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_sus public.app_suscripciones%rowtype;
  v_miembro uuid;
  v_email text := btrim(coalesce(p_email, ''));
  v_usados int;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  if p_puede_editar is null then raise exception 'permiso_requerido'; end if;
  select * into v_sus from public.app_suscripciones
    where id = p_suscripcion_id and user_id = uid for update;
  if not found then raise exception 'no_autorizado'; end if;
  if v_sus.estado <> 'activa' or v_sus.fecha_fin <= now() then
    raise exception 'suscripcion_vencida';
  end if;
  if v_email = '' or char_length(v_email) > 200 then raise exception 'email_invalido'; end if;
  select u.id into v_miembro from auth.users u where lower(u.email) = lower(v_email);
  if v_miembro is null then raise exception 'usuario_no_encontrado'; end if;
  if v_miembro = uid then raise exception 'no_puedes_asignarte'; end if;
  if exists (select from public.app_suscripciones_miembros
      where suscripcion_id = v_sus.id and user_id = v_miembro) then
    raise exception 'ya_es_miembro';
  end if;
  select count(*) into v_usados from public.app_suscripciones_miembros where suscripcion_id = v_sus.id;
  if v_usados >= greatest(public.cupo_efectivo_en(uid, v_sus.modulo, now()) - 1, 0) then
    raise exception 'sin_puestos_disponibles';
  end if;
  insert into public.app_suscripciones_miembros (suscripcion_id, user_id, asignado_por, puede_editar)
  values (v_sus.id, v_miembro, uid, p_puede_editar);
  return jsonb_build_object('user_id', v_miembro, 'email', v_email, 'puede_editar', p_puede_editar);
end;
$$;

create or replace function public.asignar_puesto(p_suscripcion_id bigint, p_email text)
returns jsonb language sql security invoker set search_path = '' as $$
  select public.asignar_puesto(p_suscripcion_id, p_email, false);
$$;

create or replace function public.cambiar_permiso_miembro(
  p_suscripcion_id bigint, p_user_id uuid, p_puede_editar boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  if p_puede_editar is null then raise exception 'permiso_requerido'; end if;
  perform from public.app_suscripciones where id = p_suscripcion_id and user_id = uid for update;
  if not found then raise exception 'no_autorizado'; end if;
  update public.app_suscripciones_miembros set puede_editar = p_puede_editar
    where suscripcion_id = p_suscripcion_id and user_id = p_user_id;
  if not found then raise exception 'miembro_no_encontrado'; end if;
end;
$$;
revoke all on function public.asignar_puesto(bigint, text),
  public.asignar_puesto(bigint, text, boolean),
  public.cambiar_permiso_miembro(bigint, uuid, boolean) from public, anon;
grant execute on function public.asignar_puesto(bigint, text),
  public.asignar_puesto(bigint, text, boolean),
  public.cambiar_permiso_miembro(bigint, uuid, boolean) to authenticated;

-- Límites de un tramo que pueden cambiar el permiso o el cupo. Solo se invoca desde las
-- consultas de Equipo y del usuario autenticado, que ya comprobaron su alcance.
create function public.fechas_vigencia_equipo(p_owner uuid, p_modulo text)
returns table (fecha timestamptz) language sql stable set search_path = '' as $$
  select s.fecha_fin from public.app_suscripciones s
   where s.user_id = p_owner and s.modulo = p_modulo and s.estado = 'activa'
  union
  select v.fecha from public.app_vigencia_tramos t
  cross join lateral (values (t.inicio), (t.fin)) as v(fecha)
   where t.user_id = p_owner and t.modulo = p_modulo and t.estado = 'vigente'
     and (t.entorno is null or t.entorno = public.entorno_pagos_configurado());
$$;
revoke all on function public.fechas_vigencia_equipo(uuid, text) from public, anon, authenticated;

create function public.equipo_suscripcion(p_suscripcion_id bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_sus public.app_suscripciones%rowtype;
  v_cupo int;
  v_fin_base timestamptz;
  v_cambio timestamptz;
  v_excedentes_desde timestamptz;
  v_miembros jsonb;
  v_historial jsonb;
begin
  if auth.uid() is null then raise exception 'no_autenticado'; end if;
  select * into v_sus from public.app_suscripciones
    where id = p_suscripcion_id and user_id = auth.uid();
  if not found then raise exception 'no_autorizado'; end if;
  v_cupo := public.cupo_efectivo_en(v_sus.user_id, v_sus.modulo, now());
  if v_cupo > 0 then
    select coalesce(max(t.fin), v_sus.fecha_fin) into v_fin_base
      from public.app_vigencia_tramos t
      where t.user_id = v_sus.user_id and t.modulo = v_sus.modulo
        and t.estado = 'vigente' and t.tipo_compra <> 'ampliacion' and t.fin > now()
        and (t.entorno is null or t.entorno = public.entorno_pagos_configurado());
  end if;

  select min(f.fecha) into v_cambio
    from public.fechas_vigencia_equipo(v_sus.user_id, v_sus.modulo) f
    where f.fecha > now()
      and public.cupo_efectivo_en(v_sus.user_id, v_sus.modulo, f.fecha) <> v_cupo;

  select coalesce(jsonb_agg(jsonb_build_object('user_id', m.user_id, 'email', u.email,
      'puede_editar', m.puede_editar, 'asignado_en', m.created_at,
      'tiene_asiento', m.orden <= greatest(v_cupo - 1, 0)) order by m.orden), '[]'::jsonb)
    into v_miembros
    from (select a.*, row_number() over (order by a.created_at, a.id) as orden
      from public.app_suscripciones_miembros a where a.suscripcion_id = v_sus.id) m
    join auth.users u on u.id = m.user_id;

  if jsonb_array_length(v_miembros) > greatest(v_cupo - 1, 0) then
    select max(f.fecha) into v_excedentes_desde
      from public.fechas_vigencia_equipo(v_sus.user_id, v_sus.modulo) f
      where f.fecha <= now() and public.cupo_efectivo_en(v_sus.user_id, v_sus.modulo, f.fecha) = v_cupo
        and public.cupo_efectivo_en(v_sus.user_id, v_sus.modulo, f.fecha - interval '1 microsecond') > v_cupo;
    select greatest(v_excedentes_desde, max(t.reduccion_desde)) into v_excedentes_desde
      from public.app_vigencia_tramos t
      where t.user_id = v_sus.user_id and t.modulo = v_sus.modulo and t.estado = 'vigente'
        and t.fin > now() and (t.entorno is null or t.entorno = public.entorno_pagos_configurado());
  end if;

  select coalesce(jsonb_agg(to_jsonb(e) order by e.id desc), '[]'::jsonb) into v_historial
    from (select id, evento, actor_id, miembro_id, rol_anterior, rol_nuevo, creado_en
      from public.app_equipo_eventos where suscripcion_id = v_sus.id and titular_id = v_sus.user_id
      order by id desc limit 30) e;

  return jsonb_build_object('cupo', v_cupo, 'fecha_fin', v_sus.fecha_fin,
    'fin_ampliacion', v_fin_base, 'excedentes_desde', v_excedentes_desde, 'proximo_cambio', v_cambio,
    'cupo_siguiente', case when v_cambio is not null
      then public.cupo_efectivo_en(v_sus.user_id, v_sus.modulo, v_cambio) end,
    'miembros', v_miembros, 'historial', v_historial);
end;
$$;
revoke all on function public.equipo_suscripcion(bigint) from public, anon;
grant execute on function public.equipo_suscripcion(bigint) to authenticated;

-- El checkout usa el cupo de hoy, incluso si ya caducó una ampliación de la proyección.
create function public.estado_cupo_compra(p_titular uuid)
returns table (modulo text, estado text, fecha_fin timestamptz, puestos int)
language sql stable security invoker set search_path = '' as $$
  select s.modulo, s.estado, s.fecha_fin, public.cupo_efectivo_en(s.user_id, s.modulo, now())
    from public.app_suscripciones s where s.user_id = p_titular;
$$;
revoke all on function public.estado_cupo_compra(uuid) from public, anon, authenticated;
grant execute on function public.estado_cupo_compra(uuid) to service_role;


-- Acceso de la cuenta actual. La vigencia pagada se devuelve separada del interruptor,
-- para que el entorno de pruebas pueda mostrar y comprobar el acceso por módulo.
create function public.mis_accesos_detalle(
  p_modulo text default null, p_proyecto_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_sistema boolean := public.suscripciones_habilitadas();
  v_mod text;
  v_propio boolean;
  v_miembro boolean;
  v_motivo text;
  v_fecha timestamptz;
  v_modulos jsonb := '{}'::jsonb;
  v_proyecto jsonb;
  v_owner uuid;
  v_leer boolean;
  v_editar boolean;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  if p_modulo is not null and p_modulo not in ('flow', 'manage') then
    raise exception 'modulo_invalido';
  end if;
  if p_proyecto_id is not null and p_modulo is null then raise exception 'modulo_requerido'; end if;

  for v_mod in select unnest(case when p_modulo is null then array['flow','manage']
                               else array[p_modulo] end)
  loop
    select exists (
      select from public.app_vigencia_tramos t where t.user_id = uid and t.modulo = v_mod
        and t.estado = 'vigente' and t.inicio <= now() and now() < t.fin
        and (t.entorno is null or t.entorno = public.entorno_pagos_configurado())
      union all
      select from public.app_suscripciones s where s.user_id = uid and s.modulo = v_mod
        and s.estado = 'activa' and s.fecha_fin > now()
    ) into v_propio;

    select exists (
      select from public.app_suscripciones_miembros m
      join public.app_suscripciones s on s.id = m.suscripcion_id
      where m.user_id = uid and s.modulo = v_mod and s.estado = 'activa'
        and s.fecha_fin > now() and public.miembro_tiene_asiento(s.user_id, v_mod, uid, now())
    ) into v_miembro;

    v_motivo := case
      when v_propio or v_miembro then 'activo'
      when exists (select from public.app_suscripciones_miembros m
        join public.app_suscripciones s on s.id = m.suscripcion_id
        where m.user_id = uid and s.modulo = v_mod and s.estado = 'activa' and s.fecha_fin > now())
        then 'excedente'
      when exists (select from public.app_suscripciones s
        where s.user_id = uid and s.modulo = v_mod and s.estado = 'cancelada')
        then 'revocado'
      when exists (select from public.app_suscripciones s
        where s.modulo = v_mod and (s.user_id = uid or exists (
          select from public.app_suscripciones_miembros m where m.suscripcion_id = s.id and m.user_id = uid)))
        then 'vencido'
      else 'sin_suscripcion'
    end;

    select min(f.fecha) into v_fecha
      from (select uid as owner_id union select s.user_id
        from public.app_suscripciones_miembros m join public.app_suscripciones s on s.id = m.suscripcion_id
        where m.user_id = uid and s.modulo = v_mod) o
      cross join lateral public.fechas_vigencia_equipo(o.owner_id, v_mod) f
      where f.fecha > now();

    v_modulos := v_modulos || jsonb_build_object(v_mod,
      jsonb_build_object('acceso', v_propio or v_miembro, 'motivo', v_motivo, 'proximo_cambio', v_fecha));

    if p_proyecto_id is not null then
      if v_mod = 'flow' then
        select p.user_id into v_owner from public.cf_proyectos p where p.id = p_proyecto_id;
      else
        select p.user_id into v_owner from public.cm_proyectos p where p.id = p_proyecto_id;
      end if;
      v_leer := v_owner is not null and public.empresa_lectura(v_owner, v_mod) is true;
      v_editar := v_leer and (not v_sistema or v_propio or v_miembro)
        and public.empresa_escritura(v_owner, v_mod) is true;
      v_proyecto := jsonb_build_object('puede_leer', v_leer, 'puede_editar', v_editar, 'motivo',
        case
          when v_editar then 'activo'
          when v_leer and v_owner <> uid then 'solo_lectura'
          when v_leer then v_motivo
          when exists (select from public.app_suscripciones_miembros m
            join public.app_suscripciones s on s.id = m.suscripcion_id
            where m.user_id = uid and s.user_id = v_owner and s.modulo = v_mod
              and s.estado = 'activa' and s.fecha_fin > now()) then 'excedente'
          else 'revocado'
        end);
    end if;
  end loop;

  return jsonb_build_object(
    'sistema_activo', v_sistema, 'ahora', now(), 'modulos', v_modulos, 'proyecto', v_proyecto);
end;
$$;
revoke all on function public.mis_accesos_detalle(text, uuid) from public, anon;
grant execute on function public.mis_accesos_detalle(text, uuid) to authenticated;

create or replace function public.mis_accesos()
returns text[] language sql stable security invoker set search_path = '' as $$
  select coalesce(array_agg(m.key order by m.key), '{}'::text[])
  from jsonb_each(public.mis_accesos_detalle() -> 'modulos') m
  where m.value ->> 'acceso' = 'true';
$$;
revoke all on function public.mis_accesos() from public, anon;
grant execute on function public.mis_accesos() to authenticated;

create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261203000007::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;
