-- Civil Manager: el país y la economía son del PROYECTO, no de la cuenta (2026-12-02).
-- `cm_config` queda solo para preferencias personales (listas y categorías). Dos colaboradores
-- autorizados leen la MISMA base económica; un lector nunca puede escribirla.
begin;

alter table public.cm_proyectos add column if not exists pais_codigo text;
alter table public.cm_proyectos add column if not exists economia jsonb not null default '{}'::jsonb;

alter table public.cm_proyectos drop constraint if exists cm_proyectos_pais_codigo_check;
alter table public.cm_proyectos add constraint cm_proyectos_pais_codigo_check
  check (pais_codigo is null or pais_codigo in ('CO', 'PE', 'EC', 'CL', 'AR', 'BO'));

-- Asignación explícita del país en proyectos históricos (sin país): solo el dueño.
create or replace function public.cm_asignar_pais_proyecto(
  p_proyecto_id uuid, p_pais_codigo text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  dueño uuid;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  if p_pais_codigo not in ('CO', 'PE', 'EC', 'CL', 'AR', 'BO') then
    raise exception 'pais_invalido';
  end if;
  select user_id into strict dueño from public.cm_proyectos where id = p_proyecto_id;
  if dueño <> uid then raise exception 'no_autorizado'; end if;
  update public.cm_proyectos set pais_codigo = p_pais_codigo where id = p_proyecto_id;
end;
$$;
revoke all on function public.cm_asignar_pais_proyecto(uuid, text) from public, anon;
grant execute on function public.cm_asignar_pais_proyecto(uuid, text) to authenticated;

-- La base económica viaja en cm_get_data para qualquer lector autorizado del proyecto.
create or replace function public.cm_get_data(p_proyecto_id uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with proyecto_visible as (
    select p.* from public.cm_proyectos p where p.id = p_proyecto_id
  )
  select case when exists (select from proyecto_visible) then jsonb_build_object(
    'proyectos',       coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from proyecto_visible p), '[]'::jsonb),
    'factores',        coalesce((select jsonb_agg(to_jsonb(f) order by f.codigo) from public.cm_factores_prestacionales f where f.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'cargos',          coalesce((select jsonb_agg(to_jsonb(c) order by c.codigo) from public.cm_cargos c where c.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'cuadrillas',      coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'codigo', q.codigo, 'descripcion', q.descripcion, 'integrantes', coalesce((select jsonb_agg(to_jsonb(i) order by i.cargo_id) from public.cm_cuadrilla_integrantes i where i.cuadrilla_id = q.id and i.proyecto_id = p_proyecto_id), '[]'::jsonb)) order by q.codigo) from public.cm_cuadrillas q where q.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'equipos',         coalesce((select jsonb_agg(to_jsonb(e) order by e.codigo) from public.cm_equipos e where e.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'insumos',         coalesce((select jsonb_agg(to_jsonb(ii) order by ii.codigo) from public.cm_insumos ii where ii.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'proveedores',     coalesce((select jsonb_agg(to_jsonb(pr) order by pr.codigo) from public.cm_proveedores pr where pr.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'apus',            coalesce((select jsonb_agg(to_jsonb(a) order by a.codigo) from public.cm_apus a where a.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'presupuestos',    coalesce((select jsonb_agg(to_jsonb(pp) order by pp.codigo) from public.cm_presupuestos pp where pp.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'config',          jsonb_build_object(
      'config', coalesce((select economia from proyecto_visible), '{}'::jsonb),
      'config_listas', coalesce((select cc.config_listas from public.cm_config cc where cc.user_id = auth.uid()), '{}'::jsonb),
      'categorias_apu', coalesce((select cc.categorias_apu from public.cm_config cc where cc.user_id = auth.uid()), '[]'::jsonb)
    )
  ) else null end;
$$;
revoke execute on function public.cm_get_data(uuid) from anon, public;
grant execute on function public.cm_get_data(uuid) to authenticated;

-- Guarda la base económica del proyecto con la MISMA versión optimista que cm_save_state.
create or replace function public.cm_save_economia_proyecto(
  p_proyecto_id uuid, p_config jsonb, p_updated_at timestamptz default null
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_version timestamptz;
  dueño uuid;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  select user_id, updated_at into dueño, v_version
    from public.cm_proyectos where id = p_proyecto_id for update;
  if dueño is null then raise exception 'proyecto_requerido'; end if;
  if dueño <> uid and not coalesce(public.empresa_escritura(dueño, 'manage'), false) then
    raise exception 'no_autorizado';
  end if;
  if p_updated_at is not null and p_updated_at <> v_version then
    raise exception 'conflicto_concurrencia';
  end if;
  if jsonb_typeof(p_config) is distinct from 'object' then
    raise exception 'payload_malformado';
  end if;
  update public.cm_proyectos set economia = p_config where id = p_proyecto_id;
  select updated_at into strict v_version from public.cm_proyectos where id = p_proyecto_id;
  return to_jsonb(v_version) #>> '{}';
end;
$$;
revoke all on function public.cm_save_economia_proyecto(uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.cm_save_economia_proyecto(uuid, jsonb, timestamptz) to authenticated;

commit;
