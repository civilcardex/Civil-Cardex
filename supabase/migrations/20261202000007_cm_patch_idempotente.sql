-- Clasificación: REQUERIDA POR EL FRONTEND — el cliente reintenta el parche de presupuestos
-- cuando la respuesta del intento anterior se pierde (red intermitente, timeout de fetch);
-- sin esta corrección el reintento repite el mismo deleteIds, tropieza con IDs que el primer
-- intento YA borró, corta el conteo y revierte TODO el parche, upserts incluidos (H-04, plan
-- de remediación 2026-12-03: idempotencia del borrado resuelta en SQL, no en el cliente).
--
-- Cuerpo: cm_save_project_state_patch ÍNTEGRO tal como lo dejó 20261202000004, con UN solo
-- cambio semántico en el bloque de borrado. Los IDs pedidos caen en una de tres clases:
--   borrados aquí  -> existían en este proyecto del owner y el delete los llevó (v_rows);
--   ajenos         -> EXISTEN pero con otro proyecto_id o el user_id de otro dueño (error
--                     real: se rechaza el parche entero, rollback total intacto);
--   ya ausentes    -> los borró el intento anterior o nunca existieron (mismo tratamiento:
--                     el resultado es seguro en ambos) -> se aceptan en silencio, que es
--                     justo la idempotencia que el reintento necesita.
-- Los guardas, el lock pesimista, los upserts vía cm_apply_presupuestos, la validación de
-- padres y el guardado de economía quedan byte a byte iguales.
--
-- Regla del repo: toda migración nueva redefine deployment_schema_version() (la consume el
-- gate de deploy, scripts/schemaGate.mjs, antes de publicar el cliente).
begin;

create or replace function public.cm_save_project_state_patch(
  p_proyecto_id uuid,
  p_state jsonb,
  p_presupuestos_patch jsonb
)
returns void
language plpgsql
security definer
set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_pais text;
  v_ids text[];
  v_rows integer;
  v_ajenos integer;
  v_n integer;
  v_distinto integer;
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
  if jsonb_typeof(p_presupuestos_patch) is distinct from 'object'
     or jsonb_typeof(p_presupuestos_patch -> 'upserts') is distinct from 'array'
     or jsonb_typeof(p_presupuestos_patch -> 'deleteIds') is distinct from 'array' then
    raise exception 'payload_malformado: presupuestos_patch';
  end if;

  -- Mismo bloqueo pesimista y propiedad que cm_save_state, tomado ANTES de cualquier escritura.
  select p.user_id into v_owner from public.cm_proyectos p
   where p.id = p_proyecto_id
     and (p.user_id = v_uid or public.empresa_escritura(p.user_id, 'manage') is true)
   for update;
  if not found then raise exception 'no_autorizado'; end if;

  -- Altas duplicadas, o un ID en altas y borrados a la vez: ambiguous -> se rechaza entero.
  select count(*), count(distinct j.r ->> 'id') into v_n, v_distinto
    from jsonb_array_elements(p_presupuestos_patch -> 'upserts') as j(r);
  if v_n <> v_distinto then raise exception 'presupuesto_duplicado'; end if;
  select array_agg(j.r #>> '{}') into v_ids
    from jsonb_array_elements(p_presupuestos_patch -> 'deleteIds') as j(r)
   where jsonb_typeof(j.r) = 'string';
  if coalesce(array_length(v_ids, 1), 0) <> jsonb_array_length(p_presupuestos_patch -> 'deleteIds') then
    raise exception 'payload_malformado: deleteIds';
  end if;
  if exists (select 1 from jsonb_array_elements(p_presupuestos_patch -> 'upserts') as j(r)
              where j.r ->> 'id' = any(v_ids)) then
    raise exception 'conflicto_patch_presupuestos';
  end if;

  perform public.cm_save_state(p_proyecto_id, (p_state - 'config') - 'presupuestos');
  perform public.cm_apply_presupuestos(p_proyecto_id, p_presupuestos_patch -> 'upserts', v_owner);

  -- ═══ H-04 (remediación 2026-12-03): borrado IDEMPOTENTE ══════════════════════════════
  -- El conteo antiguo exigía v_rows = total exacto: un reintento del mismo parche encontraba
  -- los IDs ya ausentes, cortaba corto y revertía el parche COMPLETO. ANTES del delete se
  -- cuentan los ajenos: IDs que EXISTEN en cm_presupuestos con OTRO proyecto_id u OTRO
  -- user_id (propietario distinto al dueño autorizado v_owner). Eso sigue siendo un error
  -- real y corta con rollback total, igual que siempre.
  select count(*) into v_ajenos
    from unnest(v_ids) as sid
   where exists (select 1 from public.cm_presupuestos aj
                  where aj.id = sid
                    and (aj.proyecto_id is distinct from p_proyecto_id
                         or aj.user_id is distinct from v_owner));
  delete from public.cm_presupuestos pr
   where pr.proyecto_id = p_proyecto_id and pr.user_id = v_owner and pr.id = any(v_ids);
  get diagnostics v_rows = row_count;
  -- Aritmética del parche: v_rows + v_ajenos + ya-ausentes = total pedido. Solo los
  -- ya-ausentes se aceptan en silencio (nada que hacer por ellos); un ID ajeno o una
  -- aritmética imposible revierte todo el parche (rollback intacto).
  if v_ajenos > 0
     or v_rows + v_ajenos > coalesce(array_length(v_ids, 1), 0) then
    raise exception 'referencia_fuera_de_proyecto';
  end if;
  -- Validación de padres DESPUÉS del parche (cm_save_state la hizo antes de aplicarlo).
  if exists (
    select from public.cm_presupuestos origen
     where origen.proyecto_id = p_proyecto_id and origen.parent_id is not null
       and not exists (select from public.cm_presupuestos destino
                        where destino.id = origen.parent_id and destino.proyecto_id = p_proyecto_id
                          and destino.user_id = v_owner)
  ) then raise exception 'referencia_fuera_de_proyecto'; end if;

  if p_state ? 'config' then
    perform public.cm_save_economia_proyecto(p_proyecto_id, p_state -> 'config', null);
    update public.cm_proyectos set pais_codigo = v_pais where id = p_proyecto_id;
  end if;
end;
$$;
revoke all on function public.cm_save_project_state_patch(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.cm_save_project_state_patch(uuid, jsonb, jsonb) to authenticated;

create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261202000007::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;
