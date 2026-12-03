-- Reparación posterior a 20261202000001: conserva la economía histórica de la cuenta
-- cuando el proyecto todavía está vacío. Nunca pisa una economía ya guardada.
begin;

alter table public.cm_proyectos
  add column if not exists economia_revision boolean not null default false;

with proyectos_por_dueno as (
  select user_id, count(*) as cantidad
  from public.cm_proyectos
  group by user_id
)
update public.cm_proyectos p
set economia = c.config,
    pais_codigo = coalesce(
      p.pais_codigo,
      case when c.config ->> 'pais' in ('CO','PE','EC','CL','AR','BO')
        then c.config ->> 'pais' else null end
    ),
    economia_revision = d.cantidad > 1
      or not coalesce(c.config ->> 'pais' in ('CO','PE','EC','CL','AR','BO'), false)
      or (p.pais_codigo is not null and p.pais_codigo is distinct from c.config ->> 'pais')
from public.cm_config c
join proyectos_por_dueno d on d.user_id = c.user_id
where p.user_id = c.user_id
  and p.economia = '{}'::jsonb
  and jsonb_typeof(c.config) = 'object'
  and c.config <> '{}'::jsonb;

-- Sin fuente histórica verificable, el proyecto exige revisión explícita del dueño.
update public.cm_proyectos
set economia_revision = true
where economia = '{}'::jsonb;

-- Un RPC equivale a una transacción Postgres: si falla la economía, se revierten también
-- las colecciones de cm_save_state. Se conserva la política existente last-write-wins.
create or replace function public.cm_save_project_state(p_proyecto_id uuid, p_state jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_pais text;
begin
  if jsonb_typeof(p_state) is distinct from 'object' then
    raise exception 'payload_malformado';
  end if;
  if p_state ? 'config' then
    if jsonb_typeof(p_state -> 'config') is distinct from 'object' then
      raise exception 'payload_malformado';
    end if;
    v_pais := p_state -> 'config' ->> 'pais';
    if v_pais is null or v_pais not in ('CO','PE','EC','CL','AR','BO') then
      raise exception 'pais_invalido';
    end if;
  end if;
  perform public.cm_save_state(p_proyecto_id, p_state - 'config');
  if p_state ? 'config' then
    perform public.cm_save_economia_proyecto(p_proyecto_id, p_state -> 'config', null);
    update public.cm_proyectos
      set pais_codigo = v_pais
      where id = p_proyecto_id;
  end if;
end;
$$;
revoke all on function public.cm_save_project_state(uuid, jsonb) from public, anon;
grant execute on function public.cm_save_project_state(uuid, jsonb) to authenticated;

create or replace function public.cm_confirmar_economia(p_proyecto_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  update public.cm_proyectos
    set economia_revision = false
    where id = p_proyecto_id and user_id = uid
      and economia <> '{}'::jsonb
      and pais_codigo = economia ->> 'pais';
  if not found then raise exception 'no_autorizado_o_economia_pendiente'; end if;
end;
$$;
revoke all on function public.cm_confirmar_economia(uuid) from public, anon;
grant execute on function public.cm_confirmar_economia(uuid) to authenticated;

-- La corrección del país cambia también el código dentro de la economía. Los demás
-- parámetros siguen intactos y quedan pendientes de confirmación por el dueño.
create or replace function public.cm_asignar_pais_proyecto(
  p_proyecto_id uuid, p_pais_codigo text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  if p_pais_codigo is null or p_pais_codigo not in ('CO','PE','EC','CL','AR','BO') then
    raise exception 'pais_invalido';
  end if;
  update public.cm_proyectos
    set pais_codigo = p_pais_codigo,
        economia = case when economia = '{}'::jsonb then economia
          else jsonb_set(economia, '{pais}', to_jsonb(p_pais_codigo), true) end,
        economia_revision = true
    where id = p_proyecto_id and user_id = uid;
  if not found then raise exception 'no_autorizado'; end if;
end;
$$;
revoke all on function public.cm_asignar_pais_proyecto(uuid, text) from public, anon;
grant execute on function public.cm_asignar_pais_proyecto(uuid, text) to authenticated;

commit;
