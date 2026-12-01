-- BLOQUE 3 (plan aparatos 2026-11-30): COPIA DE LAS UNIDADES POR PROYECTO.
-- Hoy las ediciones del catálogo de aparatos viven en cf_aparatos_usuario (por CUENTA del
-- dueño): dos proyectos de la misma cuenta compartían ediciones y abrir uno aplicaba los
-- valores del otro. La nueva tabla guarda la copia EFECTIVA por proyecto:
--   · fila por (proyecto, aparato) con UC AF/AC, UD, presiones y consumo de gas;
--   · procedencia del valor: 'norma' (verificado), 'criterio' (base CivilFlow),
--     'manual' (editado por el usuario) o 'legado' (resuelto del catálogo histórico);
--   · país y uso de inicialización + versión de la referencia (los datos ya guardados NO
--     se sustituyen si el país/uso del proyecto cambia después);
--   · revisión (updated_at) para el control de concurrencia del guardado.
-- El catálogo global anterior queda como fuente de LECTURA para proyectos legados.
begin;

create table if not exists public.cf_aparatos_proyecto (
  proyecto_id uuid not null references public.cf_proyectos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  s text not null default '',
  n text not null default '',
  g text not null default '',
  ucaf numeric not null default 0,
  ucac numeric not null default 0,
  ud numeric not null default 0,
  pmin numeric not null default 0,
  pmax numeric not null default 0,
  qg numeric not null default 0,
  ctrl text not null default '',
  blk_ud boolean not null default false,
  procedencia text not null default 'legado'
    check (procedencia in ('norma', 'criterio', 'manual', 'legado')),
  -- Metadatos de inicialización (solo informativos; los valores NO se recalculan si cambian).
  init_pais text not null default '',
  init_uso text not null default '',
  ref_version text not null default '2026-11-30',
  updated_at timestamptz not null default now(),
  primary key (proyecto_id, client_id)
);

alter table public.cf_aparatos_proyecto enable row level security;

/* La escritura SOLO por RPC SECURITY DEFINER (abajo). Una política FOR ALL con USING de
   lectura daba DELETE/UPDATE al lector porque los permisos de tabla están granteados. */

create index if not exists idx_cf_aparatos_proyecto_user
  on public.cf_aparatos_proyecto (user_id);

-- ═══ Guardado LWW sin reloj del cliente (doctrina 2026-11-24): el local SIEMPRE pisa la
-- nube; p_updated_at null = sin check. Con reloj, discrepancia → conflicto_concurrencia. ══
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

-- Lectura del dueño (y miembros con asiento, mismas policies de lectura cf_*).
create policy cf_aparatos_proyecto_lectura_empresa on public.cf_aparatos_proyecto
  for select to authenticated
  using (auth.uid() = user_id or empresa_lectura(user_id, 'flow') is true);

notify pgrst, 'reload schema';
commit;
