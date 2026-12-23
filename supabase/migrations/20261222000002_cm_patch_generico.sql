-- Guardado incremental por REGISTRO para las 8 colecciones de CivilManager (auditoría #1).
--
-- cm_patch_state recibe { coleccion: { upserts, deleteIds } } y, BAJO EL LOCK del
-- proyecto, RECONSTRUYE cada colección desde la BD: filas vigentes − deleteIds +
-- upserts por id. Después delega en cm_save_state, que conserva TODA la validación,
-- el completado de columnas, el orden de dependencias y los borrados por ausencia.
-- Dos ingenieros editando insumos distintos ya no se pisan: cada request lee la
-- colección vigente después de su propio lock (antes el segundo reenviaba su lista
-- vieja completa y revertía/borraba lo del primero).
--
-- LWW se conserva (decisión de producto): si ambos editan LA MISMA fila, gana el
-- último guardado. Esta RPC es ADITIVA: cm_save_project_state(_patch) siguen igual
-- para clientes anteriores, y el cliente nuevo cae a ellas si el backend no la tiene.
-- Idempotente: un deleteIds ya aplicado (reintento con confirmación perdida) no es error.
--
-- Idempotente. Regla del repo: redefine deployment_schema_version().
begin;

create or replace function public.cm_patch_state(
  p_proyecto_id uuid,
  p_state jsonb,
  p_patch jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_pais text;
  v_estado jsonb := '{}'::jsonb;
  v_k text;
  v_tabla text;
  v_upserts jsonb;
  v_ids text[];
  v_actual jsonb;
  v_filas jsonb;
  v_n integer;
  v_distinto integer;
begin
  if jsonb_typeof(p_state) is distinct from 'object' then
    raise exception 'payload_malformado';
  end if;
  if jsonb_typeof(p_patch) is distinct from 'object' then
    raise exception 'payload_malformado: patch';
  end if;
  if exists (
    select from jsonb_object_keys(p_patch) k
     where k not in ('factoresPrestaciones','cargos','proveedores','cuadrillas',
                     'equipos','insumos','apus','presupuestos')
  ) then raise exception 'payload_malformado: coleccion'; end if;
  if exists (
    select from jsonb_object_keys(p_state) k
     where k in ('factoresPrestaciones','cargos','proveedores','cuadrillas',
                 'equipos','insumos','apus','presupuestos')
  ) then raise exception 'payload_malformado: coleccion_en_state'; end if;
  if p_state ? 'config' then
    if jsonb_typeof(p_state -> 'config') is distinct from 'object' then
      raise exception 'payload_malformado';
    end if;
    v_pais := p_state -> 'config' ->> 'pais';
    if v_pais is null or v_pais not in ('CO','PE','EC','CL','AR','BO') then
      raise exception 'pais_invalido';
    end if;
  end if;

  -- Lock pesimista ANTES de leer: la reconstrucción ve lo que el request anterior
  -- confirmó (cm_save_state vuelve a bloquear, reentrante en la misma transacción).
  select p.user_id into v_owner
    from public.cm_proyectos p
   where p.id = p_proyecto_id
     and (p.user_id = v_uid or public.empresa_escritura(p.user_id, 'manage') is true)
   for update;
  if not found then raise exception 'no_autorizado'; end if;

  for v_k, v_tabla in
    select * from (values
      ('factoresPrestaciones','cm_factores_prestacionales'),
      ('cargos','cm_cargos'),
      ('proveedores','cm_proveedores'),
      ('cuadrillas','cm_cuadrillas'),
      ('equipos','cm_equipos'),
      ('insumos','cm_insumos'),
      ('apus','cm_apus'),
      ('presupuestos','cm_presupuestos')
    ) as t(clave, tabla)
  loop
    if not p_patch ? v_k then continue; end if;
    if jsonb_typeof(p_patch -> v_k) is distinct from 'object'
       or jsonb_typeof(p_patch -> v_k -> 'upserts') is distinct from 'array'
       or jsonb_typeof(p_patch -> v_k -> 'deleteIds') is distinct from 'array' then
      raise exception 'payload_malformado: %', v_k;
    end if;
    v_upserts := p_patch -> v_k -> 'upserts';
    select array_agg(x #>> '{}') into v_ids
      from jsonb_array_elements(p_patch -> v_k -> 'deleteIds') x
     where jsonb_typeof(x) = 'string';
    if coalesce(array_length(v_ids, 1), 0) <> jsonb_array_length(p_patch -> v_k -> 'deleteIds') then
      raise exception 'payload_malformado: deleteIds %', v_k;
    end if;
    select count(*), count(distinct u ->> 'id') into v_n, v_distinto
      from jsonb_array_elements(v_upserts) u;
    if v_n <> v_distinto then raise exception 'upsert_duplicado: %', v_k; end if;
    if exists (select from jsonb_array_elements(v_upserts) u
                where u ->> 'id' is null) then
      raise exception 'payload_malformado: upsert sin id %', v_k;
    end if;
    if exists (select from jsonb_array_elements(v_upserts) u
                where u ->> 'id' = any(coalesce(v_ids, '{}'))) then
      raise exception 'conflicto_patch: %', v_k;
    end if;

    -- Colección VIGENTE del servidor (ya con el lock tomado).
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t) order by t.id), ''[]''::jsonb)
         from public.%I t where t.proyecto_id = $1 and t.user_id = $2',
      v_tabla
    ) into v_actual using p_proyecto_id, v_owner;

    -- Servidor − borrados − ids que el upsert reemplaza, y después los upserts (en orden).
    select coalesce(jsonb_agg(y.f order by y.ord), '[]'::jsonb) into v_filas
      from (
        select f, pos as ord
          from jsonb_array_elements(v_actual) with ordinality as a(f, pos)
         where not (f ->> 'id' = any(coalesce(v_ids, '{}')))
           and not exists (select from jsonb_array_elements(v_upserts) u
                            where u ->> 'id' = f ->> 'id')
        union all
        select u, 1000000 + pos
          from jsonb_array_elements(v_upserts) with ordinality as b(u, pos)
      ) y(f, ord);
    v_estado := v_estado || jsonb_build_object(v_k, v_filas);
  end loop;

  perform public.cm_save_state(p_proyecto_id, (p_state - 'config') || v_estado);

  if p_state ? 'config' then
    perform public.cm_save_economia_proyecto(p_proyecto_id, p_state -> 'config', null);
    update public.cm_proyectos set pais_codigo = v_pais where id = p_proyecto_id;
  end if;
end;
$$;
revoke all on function public.cm_patch_state(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.cm_patch_state(uuid, jsonb, jsonb) to authenticated;

-- Disponibilidad pública y sin datos de usuario: el cliente cae al guardado completo
-- si el backend todavía no tiene la RPC.
create or replace function public.cm_patch_state_disponible()
returns boolean language sql stable set search_path = '' as $$
  select to_regprocedure('public.cm_patch_state(uuid,jsonb,jsonb)') is not null
$$;
revoke all on function public.cm_patch_state_disponible() from public;
grant execute on function public.cm_patch_state_disponible() to anon, authenticated;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261222000002::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.cm_patch_state_disponible();                                    -- true
-- select public.deployment_schema_version();                                     -- 20261222000002
