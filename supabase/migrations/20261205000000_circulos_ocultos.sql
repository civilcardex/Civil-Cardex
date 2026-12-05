-- Clasificación: REQUERIDA POR EL BACKEND — ronda RCI 2026-12-05.
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- CÍRCULOS GUÍA DE RADIO S POR RAMAL: antes el encendido/apagado era GLOBAL del visor y se
-- recordaba en sessionStorage (RCI_S_CIRCLES_KEY). Ahora cada ramal decide si pinta sus
-- círculos con su propio flag, persistido en la fila:
--   circulos_ocultos = true  → renderGuideLines salta los círculos de ESE ramal
--   circulos_ocultos = false → se pintan (default; filas históricas quedan válidas)
--
-- get_plano_data usa to_jsonb(fila) → incluye la columna sola, sin tocarlo.
-- save_plano_data vive como WRAPPER + _impl desde 20260928000001 (gating de USO): cirugía
-- sobre el CUERPO VIVO del _impl (lección R-1: NUNCA re-emitir el cuerpo desde una copia —
-- los guards empresa_escritura y los parches anteriores de columnas sobreviven intactos).
-- El wrapper no se toca (recrearlo rompería el candado acceso_modulo).
-- Idempotente: si el cuerpo vivo ya trae la columna, el DO no hace nada. Si algún ancla no
-- calza (cuerpo divergió), ABORTA en vez de pisar o dejar un cuerpo a medio parchear.
-- Sin la migración aplicada la app NO se rompe: jsonb_populate_recordset descarta la clave
-- desconocida y el flag queda solo en el borrador local.
-- ⚠️ APLICAR EN SQL EDITOR. Re-ejecutable. Regla del repo: redefine deployment_schema_version().
begin;

alter table public.cf_planos_ramales
  add column if not exists circulos_ocultos boolean not null default false;

comment on column public.cf_planos_ramales.circulos_ocultos is
  'Círculos guía de radio S ocultos en este ramal RCI (menú contextual/panel). false = se pintan.';

-- ═══ Cirugía sobre el cuerpo VIVO de save_plano_data_impl ══════════════════════════════
do $do$
declare
  v_src text;
  v_new text;
begin
  -- Preflight: sin el parche anterior la cola del INSERT/SELECT no existe y el cuerpo no calza.
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'cf_planos_ramales'
      and column_name = 'extremos_etiquetas'
  ) then
    raise exception 'circulos_ocultos: falta la columna extremos_etiquetas — aplique primero 20261204000004_etiquetas_extremos.sql';
  end if;
  select prosrc into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'save_plano_data_impl'
      and pg_get_function_identity_arguments(p.oid) = 'p_plano_id bigint, p_data jsonb';
  if v_src is null then
    raise exception 'save_plano_data_impl_no_encontrado';
  end if;
  -- Ya parcheado (re-ejecución): salir sin error.
  if strpos(v_src, 'extremos_etiquetas, circulos_ocultos)') > 0
     and strpos(v_src, 'coalesce(r.circulos_ocultos, false)') > 0 then
    return;
  end if;
  v_new := v_src;

  -- 1) INSERT de ramales: la columna al final de la lista (tras extremos_etiquetas).
  --    Regex con \s* entre la cola y el paréntesis: tolera LF/CRLF y sangría distinta.
  if strpos(v_new, 'extremos_etiquetas, circulos_ocultos)') = 0 then
    v_new := regexp_replace(v_new,
      'ramal_final_derivacion,\s*extremos_etiquetas\)',
      'ramal_final_derivacion, extremos_etiquetas, circulos_ocultos)');
  end if;

  -- 2) SELECT del populate_recordset: coalesce al final (ancla: cola del parche anterior).
  --    Regex con (\s+) entre la cola y el FROM: tolera LF/CRLF y sangría distinta.
  if strpos(v_new, 'coalesce(r.circulos_ocultos, false)') = 0 then
    v_new := regexp_replace(v_new,
      'coalesce\(r\.extremos_etiquetas,\s*''\{\}''::jsonb\)(\s+)from\s+jsonb_populate_recordset\(null::public\.cf_planos_ramales',
      'coalesce(r.extremos_etiquetas, ''{}''::jsonb), coalesce(r.circulos_ocultos, false)\1from jsonb_populate_recordset(null::public.cf_planos_ramales');
  end if;

  -- Verificación dura: los 2 fragmentos deben haber calzado; si el cuerpo divergió, abortar
  -- sin pisar (nunca dejar un cuerpo a medio parchear).
  if v_new = v_src then
    if strpos(v_src, 'extremos_etiquetas') = 0 then
      raise exception 'circulos_ocultos: el cuerpo no trae extremos_etiquetas — aplique primero 20261204000004_etiquetas_extremos.sql';
    end if;
    raise exception 'circulos_ocultos: cuerpo divergió (ninguna ancla calzó sobre el cuerpo vivo)';
  end if;
  if strpos(v_new, 'extremos_etiquetas, circulos_ocultos)') = 0 then
    raise exception 'circulos_ocultos: no calzó el INSERT de ramales (ancla: ramal_final_derivacion, extremos_etiquetas))';
  end if;
  if strpos(v_new, 'coalesce(r.circulos_ocultos, false)') = 0 then
    raise exception 'circulos_ocultos: no calzó el SELECT del populate_recordset (ancla: coalesce(r.extremos_etiquetas, ''{}''::jsonb) + FROM)';
  end if;
  execute format(
    'create or replace function public.save_plano_data_impl(p_plano_id bigint, p_data jsonb) returns void language plpgsql security definer set search_path = public as $body$%s$body$',
    v_new);
end $do$;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261205000000::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                  -- 20261205000000
-- select column_name, data_type, column_default from information_schema.columns
--  where table_name = 'cf_planos_ramales' and column_name = 'circulos_ocultos'; -- boolean, false
-- select prosrc like '%extremos_etiquetas, circulos_ocultos)%' from pg_proc
--  where proname = 'save_plano_data_impl';                                     -- t
