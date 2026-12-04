-- Clasificación: REQUERIDA POR EL FRONTEND — la ronda de suscripciones (2026-12-03) exige
-- que las ESCRITURAS de contenido rechacen suscripciones vencidas también para el
-- PROPIETARIO (error 'suscripcion_requerida'); la lectura/exportación NO se restringe.
--
-- Candado de VIGENCIA en las escrituras que solo comprobaban propiedad. Hasta hoy el
-- guard `acceso_modulo` (suscripción vigente) vivía en algunas rutas (save_proyecto 4 args,
-- save_plano_data_versioned, cm_save_state, policies CM) pero estas 5 escrituras y las
-- 3 policies owner del bucket plan_pdfs pasaban solo con ser dueño/editor:
--   · save_aparatos_proyecto      (flow)   — dueño o editor por empresa_escritura, sin vigencia.
--   · cm_save_economia_proyecto   (manage) — ídem.
--   · cm_confirmar_economia       (manage) — owner-only, sin vigencia.
--   · cm_asignar_pais_proyecto    (manage) — owner-only, sin vigencia.
--   · save_proyecto(text,text)    (flow)   — wrapper de transición con cuota, sin vigencia
--     (ESCRIBE directamente, no delega en la firma de 4 args → necesita guard propio).
--   · plan_pdfs_owner_insert/update/delete — el brazo dueño era cortocircuito de identidad.
-- Cuerpos copiados ÍNTEGROS de sus definiciones vigentes (20261201000000, 20261202000001,
-- 20261202000002, 20261128000000) añadiendo SOLO el guard. Las firmas NO cambian → grants
-- y database.types.ts intactos (re-emitidos por claridad, patrón del repo).
--
-- El brazo MIEMBRO de empresa_escritura ya exige la suscripción del dueño VIGENTE; el
-- cortocircuito de identidad del dueño es el hueco que este candado cierra: con el flag
-- apagado (app_config 'suscripciones_activas' = false) acceso_modulo devuelve true para
-- todos y el comportamiento es idéntico al de hoy.
--
-- OJO (heredado de 20261027000000): si 20260730000002 o 20261027000000 re-corren (runner
-- de Supabase Preview), recrean las policies owner SIN vigencia — re-aplicar la sección
-- de policies de esta migración después.
--
-- Regla del repo: toda migración nueva redefine deployment_schema_version() (la consume
-- el gate de deploy, scripts/schemaGate.mjs, antes de publicar el cliente).
begin;

-- ═══ 1) flow — copia de aparatos por proyecto (guard tras el check de propiedad) ════════
create or replace function public.save_aparatos_proyecto(
  p_proyecto_id uuid,
  p_aps jsonb,
  p_revision timestamptz default null
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  owner_id uuid;
  v_revision timestamptz;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  if p_proyecto_id is null then raise exception 'proyecto_requerido'; end if;
  if jsonb_typeof(p_aps) is distinct from 'array' then
    raise exception 'payload_malformado';
  end if;
  -- Serializa dos creaciones simultáneas de la misma copia (H-03).
  perform pg_advisory_xact_lock(hashtextextended(p_proyecto_id::text, 0));

  select p.user_id into owner_id from public.cf_proyectos p where p.id = p_proyecto_id;
  if owner_id is null then raise exception 'no_autorizado'; end if;
  if owner_id <> uid
     and not (public.empresa_escritura(owner_id, 'flow') is true) then
    raise exception 'no_autorizado';
  end if;
  -- Candado de vigencia: también el PROPIETARIO necesita suscripción flow activa.
  if not public.acceso_modulo(uid, 'flow') then raise exception 'suscripcion_requerida'; end if;

  -- Concurrencia optimista: revisión que el cliente EDITÓ vs la de la fila (ped. plan
  -- 2026-11-30: dos clientes no se pisan — conflicto explícito; null = LWW sin check).
  select max(updated_at) into v_revision from public.cf_aparatos_proyecto
    where proyecto_id = p_proyecto_id;
  if p_revision is not null and v_revision is not null
     and v_revision is distinct from p_revision then
    raise exception 'conflicto_concurrencia';
  end if;

  delete from public.cf_aparatos_proyecto where proyecto_id = p_proyecto_id;

  insert into public.cf_aparatos_proyecto (
    proyecto_id, user_id, client_id, s, n, g, ucaf, ucac, ud, pmin, pmax, qg, ctrl,
    blk_ud, procedencia, init_pais, init_uso, ref_version
  )
  select
    p_proyecto_id,
    owner_id,
    f.r ->> 'client_id',
    coalesce(f.r ->> 's', ''),
    coalesce(f.r ->> 'n', ''),
    coalesce(f.r ->> 'g', ''),
    coalesce((f.r ->> 'ucaf')::numeric, 0),
    coalesce((f.r ->> 'ucac')::numeric, 0),
    coalesce((f.r ->> 'ud')::numeric, 0),
    coalesce((f.r ->> 'pmin')::numeric, 0),
    coalesce((f.r ->> 'pmax')::numeric, 0),
    coalesce((f.r ->> 'qg')::numeric, 0),
    coalesce(f.r ->> 'ctrl', ''),
    coalesce((f.r ->> 'blk_ud')::boolean, false),
    case
      when f.r ->> 'procedencia' in ('norma', 'criterio', 'manual', 'legado')
        then f.r ->> 'procedencia'
      else 'legado'
    end,
    coalesce(f.r ->> 'init_pais', ''),
    coalesce(f.r ->> 'init_uso', ''),
    coalesce(f.r ->> 'ref_version', '2026-11-30')
  from jsonb_array_elements(p_aps) as f(r);

  return coalesce(
    (select max(updated_at) from public.cf_aparatos_proyecto where proyecto_id = p_proyecto_id),
    now()
  );
end;
$$;

revoke all on function public.save_aparatos_proyecto(uuid, jsonb, timestamptz) from public, anon;
grant execute on function public.save_aparatos_proyecto(uuid, jsonb, timestamptz) to authenticated;

-- ═══ 2) manage — guarda la base económica del proyecto (guard tras el check de propiedad)╗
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
  -- Candado de vigencia: también el PROPIETARIO necesita suscripción manage activa.
  if not public.acceso_modulo(uid, 'manage') then raise exception 'suscripcion_requerida'; end if;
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

-- ═══ 3) manage — confirma la economía pendiente (owner-only; el guard va tras la propiedad)
-- La propiedad se verificaba DENTRO del WHERE del update (ajeno y pendiente compartían el
-- mismo error). Se pre-resuelve con la MISMA condición bajo FOR UPDATE: el error observable
-- no cambia para nadie y la vigencia se comprueba ANTES de la escritura.
create or replace function public.cm_confirmar_economia(p_proyecto_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_confirmable boolean;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  select true into v_confirmable
    from public.cm_proyectos
    where id = p_proyecto_id and user_id = uid
      and economia <> '{}'::jsonb
      and pais_codigo = economia ->> 'pais'
    for update;
  if not found then raise exception 'no_autorizado_o_economia_pendiente'; end if;
  -- Candado de vigencia: el PROPIETARIO necesita suscripción manage activa.
  if not public.acceso_modulo(uid, 'manage') then raise exception 'suscripcion_requerida'; end if;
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

-- ═══ 4) manage — asigna/corrige el país del proyecto (owner-only; guard tras la propiedad) ═
-- El chequeo de país sigue PRIMERO (igual que hoy: un ajeno con país inválido ve
-- pais_invalido, no un error de permisos). La propiedad se pre-resuelve para poder poner
-- el candado de vigencia DESPUÉS de ella y antes del update.
create or replace function public.cm_asignar_pais_proyecto(
  p_proyecto_id uuid, p_pais_codigo text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  dueño uuid;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  if p_pais_codigo is null or p_pais_codigo not in ('CO','PE','EC','CL','AR','BO') then
    raise exception 'pais_invalido';
  end if;
  select user_id into dueño from public.cm_proyectos where id = p_proyecto_id for update;
  if dueño is null or dueño <> uid then raise exception 'no_autorizado'; end if;
  -- Candado de vigencia: el PROPIETARIO necesita suscripción manage activa.
  if not public.acceso_modulo(uid, 'manage') then raise exception 'suscripcion_requerida'; end if;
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

-- ═══ 5) flow — wrapper de transición save_proyecto(text,text): ESCRIBE directamente ══════
-- (no delega en la firma de 4 args: efectos propios + cuota serializada). Mismo guard
-- 'flow' que la firma de 4 args (20261202000000), en la misma posición tras no_autenticado.
create or replace function public.save_proyecto(p_codigo text, p_nombre text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_proyecto public.cf_proyectos%rowtype;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  -- Candado de vigencia: la creación de proyectos exige suscripción flow activa.
  if not public.acceso_modulo(uid, 'flow') then raise exception 'suscripcion_requerida'; end if;
  if p_codigo is null or btrim(p_codigo) = '' then raise exception 'codigo_requerido'; end if;
  if p_nombre is null or btrim(p_nombre) = '' then raise exception 'nombre_requerido'; end if;
  if char_length(p_codigo) > 50 or char_length(p_nombre) > 200 then raise exception 'texto_demasiado_largo'; end if;

  perform pg_advisory_xact_lock(hashtextextended('cf_proyectos:' || uid::text, 0));
  if (select count(*) from public.cf_proyectos where user_id = uid) >= 200 then
    raise exception 'demasiados_proyectos';
  end if;

  insert into public.cf_proyectos (user_id, codigo, nombre)
  values (uid, btrim(p_codigo), btrim(p_nombre))
  returning * into v_proyecto;
  return to_jsonb(v_proyecto);
end;
$$;

revoke all on function public.save_proyecto(text, text) from public, anon;
grant execute on function public.save_proyecto(text, text) to authenticated;

-- ═══ 6) Storage plan_pdfs: el dueño también pasa por acceso_modulo ═══════════════════════
-- El brazo miembro (pdfs_empresa_*) ya exige vigencia vía empresa_escritura; el brazo dueño
-- era cortocircuito de identidad. Se conservan ÍNTEGROS los checks previos: carpeta propia
-- y tope anti cost-DoS de 500 archivos (20261027000000).
drop policy if exists "plan_pdfs_owner_insert" on storage.objects;
create policy "plan_pdfs_owner_insert" on storage.objects for insert
  with check (bucket_id = 'plan_pdfs'
              and (storage.foldername(name))[1] = auth.uid()::text
              and public.acceso_modulo((select auth.uid()), 'flow')
              and (select count(*) from storage.objects o
                   where o.bucket_id = 'plan_pdfs'
                     and o.name like (split_part(name, '/', 1) || '/%')) < 500);

drop policy if exists "plan_pdfs_owner_update" on storage.objects;
create policy "plan_pdfs_owner_update" on storage.objects for update
  using (bucket_id = 'plan_pdfs'
         and (storage.foldername(name))[1] = auth.uid()::text
         and public.acceso_modulo((select auth.uid()), 'flow'))
  with check (bucket_id = 'plan_pdfs'
              and (storage.foldername(name))[1] = auth.uid()::text
              and public.acceso_modulo((select auth.uid()), 'flow'));

drop policy if exists "plan_pdfs_owner_delete" on storage.objects;
create policy "plan_pdfs_owner_delete" on storage.objects for delete
  using (bucket_id = 'plan_pdfs'
         and (storage.foldername(name))[1] = auth.uid()::text
         and public.acceso_modulo((select auth.uid()), 'flow'));

-- ═══ 7) Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ══════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261203000002::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;
