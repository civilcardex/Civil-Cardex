-- El código de país gobierna el texto legado. La corrección explícita es atómica y
-- funciona aun si el proyecto todavía no tiene pisos.
begin;

do $$
begin
  if to_regprocedure('public.cm_save_project_state(uuid,jsonb)') is null then
    raise exception 'cm_economy_repair_requerida';
  end if;
end;
$$;

alter table public.cf_proyecto_general
  add column if not exists normative_evidence jsonb not null default '{}'::jsonb;

create or replace function public.cf_normalizar_pais_proyecto()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_codigo text;
begin
  v_codigo := coalesce(new.pais_codigo, public.pais_codigo_normativo(new.pais));
  if v_codigo is not null then
    new.pais_codigo := v_codigo;
    new.pais := public.pais_nombre_normativo(v_codigo);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_cf_normalizar_pais_proyecto on public.cf_proyecto_general;
create trigger trg_cf_normalizar_pais_proyecto
before insert or update of pais, pais_codigo on public.cf_proyecto_general
for each row execute function public.cf_normalizar_pais_proyecto();

update public.cf_proyecto_general
set pais = public.pais_nombre_normativo(pais_codigo)
where pais_codigo is not null
  and pais is distinct from public.pais_nombre_normativo(pais_codigo);

create or replace function public.cf_set_project_country(
  p_proyecto_id uuid, p_pais_codigo text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_owner uuid;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  if p_pais_codigo is null or p_pais_codigo not in ('CO','PE','EC','CL','AR','BO') then
    raise exception 'pais_invalido';
  end if;
  select user_id into v_owner from public.cf_proyectos
    where id = p_proyecto_id for update;
  if v_owner is null then raise exception 'proyecto_requerido'; end if;
  if v_owner <> uid and not coalesce(public.empresa_escritura(v_owner, 'flow'), false) then
    raise exception 'no_autorizado';
  end if;
  if not public.acceso_modulo(uid, 'flow') then raise exception 'suscripcion_requerida'; end if;
  update public.cf_proyecto_general
    set pais_codigo = p_pais_codigo,
        pais = public.pais_nombre_normativo(p_pais_codigo),
        normative_evidence = case when pais_codigo is distinct from p_pais_codigo
          then '{}'::jsonb else normative_evidence end,
        updated_at = now()
    where proyecto_id = p_proyecto_id and user_id = v_owner;
  if not found then raise exception 'perfil_requerido'; end if;
end;
$$;
revoke all on function public.cf_set_project_country(uuid, text) from public, anon;
grant execute on function public.cf_set_project_country(uuid, text) to authenticated;

create or replace function public.cf_set_normative_evidence(
  p_proyecto_id uuid, p_regla_id text, p_aplica boolean, p_referencia text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_owner uuid;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  if p_regla_id is null or p_regla_id not in ('EC-RCI-VISTO','PE-RCI-OBLIG')
    or p_aplica is null then
    raise exception 'regla_invalida';
  end if;
  if p_referencia is null or char_length(btrim(p_referencia)) < 3
    or char_length(p_referencia) > 500 then
    raise exception 'referencia_requerida';
  end if;
  select user_id into v_owner from public.cf_proyectos
    where id = p_proyecto_id for update;
  if v_owner is null then raise exception 'proyecto_requerido'; end if;
  if v_owner <> uid and not coalesce(public.empresa_escritura(v_owner, 'flow'), false) then
    raise exception 'no_autorizado';
  end if;
  if not public.acceso_modulo(uid, 'flow') then raise exception 'suscripcion_requerida'; end if;
  update public.cf_proyecto_general
    set normative_evidence = jsonb_set(
          normative_evidence,
          array[p_regla_id],
          jsonb_build_object('aplica', p_aplica, 'referencia', btrim(p_referencia)),
          true
        ),
        updated_at = now()
    where proyecto_id = p_proyecto_id and user_id = v_owner;
  if not found then raise exception 'perfil_requerido'; end if;
end;
$$;
revoke all on function public.cf_set_normative_evidence(uuid, text, boolean, text) from public, anon;
grant execute on function public.cf_set_normative_evidence(uuid, text, boolean, text) to authenticated;

-- Preflight público y sin datos de usuario para que CI publique el cliente solo después
-- de aplicar las migraciones de esta ronda en la misma instancia Supabase.
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261202000003::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;
