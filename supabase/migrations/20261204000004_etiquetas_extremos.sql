-- Clasificación: REQUERIDA POR EL BACKEND — ronda de etiquetas arrastrables (2026-12-04).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- ETIQUETAS DE EXTREMO (Inicio/Fin) ARRASTRABLES del ramal: hasta ahora el texto de ini/fin
-- se pintaba a un desplazamiento fijo del extremo y no se podía mover. Se guarda su posición
-- propia en coordenadas del PLANO (la misma convención que sifon_label_ini/fin):
--   extremos_etiquetas = { "ini": [1250.5, 320], "fin": [1410, 320] }
-- Sin la clave (o sin fila) el dibujo usa el desplazamiento automático de siempre.
--
-- jsonb con default '{}': filas históricas quedan válidas sin backfill; el motor lee
-- ausente = automático.
--
-- get_plano_data usa to_jsonb(fila) → incluye la columna sola, sin tocarlo.
-- save_plano_data vive como WRAPPER + _impl desde 20260928000001 (gating de USO): cirugía
-- sobre el CUERPO VIVO del _impl (lección R-1: NUNCA re-emitir el cuerpo desde una copia —
-- los guards empresa_escritura y los parches anteriores de columnas sobreviven intactos).
-- El wrapper no se toca (recrearlo rompería el candado acceso_modulo).
-- Idempotente: si el cuerpo vivo ya trae la columna, el DO no hace nada. Si algún ancla no
-- calza (cuerpo divergió), ABORTA en vez de pisar o dejar un cuerpo a medio parchear.
-- ⚠️ APLICAR EN SQL EDITOR. Re-ejecutable. Regla del repo: redefine deployment_schema_version().
begin;

alter table public.cf_planos_ramales
  add column if not exists extremos_etiquetas jsonb not null default '{}'::jsonb;

comment on column public.cf_planos_ramales.extremos_etiquetas is
  'Posición arrastrada de las etiquetas de extremo (Inicio/Fin) del ramal RCI: { ini?: [x,y], fin?: [x,y] } en coordenadas del plano. Ausente = desplazamiento automático.';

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
      and column_name = 'ramal_final_derivacion'
  ) then
    raise exception 'extremos_etiquetas: falta la columna ramal_final_derivacion — aplique primero 20261204000000_ramal_final_derivacion.sql';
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
  if strpos(v_src, 'ramal_final_derivacion, extremos_etiquetas)') > 0
     and strpos(v_src, 'coalesce(r.extremos_etiquetas, ''{}''::jsonb)') > 0 then
    return;
  end if;
  v_new := v_src;

  -- 1) INSERT de ramales: la columna al final de la lista (tras ramal_final_derivacion).
  if strpos(v_new, 'ramal_final_derivacion, extremos_etiquetas)') = 0 then
    v_new := regexp_replace(v_new,
      'sin_acc_med_interior,\s*es_canal_id,\s*ramal_final_derivacion\)',
      'sin_acc_med_interior, es_canal_id, ramal_final_derivacion, extremos_etiquetas)');
  end if;

  -- 2) SELECT del populate_recordset: coalesce al final (ancla: cola del parche anterior).
  --    Regex con (\s+) entre la cola y el FROM: tolera LF/CRLF y sangría distinta.
  if strpos(v_new, 'coalesce(r.extremos_etiquetas, ''{}''::jsonb)') = 0 then
    v_new := regexp_replace(v_new,
      'r\.es_canal_id,\s*coalesce\(r\.ramal_final_derivacion,\s*false\)(\s+)from\s+jsonb_populate_recordset\(null::public\.cf_planos_ramales',
      'r.es_canal_id, coalesce(r.ramal_final_derivacion, false), coalesce(r.extremos_etiquetas, ''{}''::jsonb)\1from jsonb_populate_recordset(null::public.cf_planos_ramales');
  end if;

  -- Verificación dura: los 2 fragmentos deben haber calzado; si el cuerpo divergió, abortar
  -- sin pisar (nunca dejar un cuerpo a medio parchear).
  if v_new = v_src then
    if strpos(v_src, 'ramal_final_derivacion') = 0 then
      raise exception 'extremos_etiquetas: el cuerpo no trae ramal_final_derivacion — aplique primero 20261204000000_ramal_final_derivacion.sql';
    end if;
    raise exception 'extremos_etiquetas: cuerpo divergió (ninguna ancla calzó sobre el cuerpo vivo)';
  end if;
  if strpos(v_new, 'ramal_final_derivacion, extremos_etiquetas)') = 0 then
    raise exception 'extremos_etiquetas: no calzó el INSERT de ramales (ancla: sin_acc_med_interior, es_canal_id, ramal_final_derivacion))';
  end if;
  if strpos(v_new, 'coalesce(r.extremos_etiquetas, ''{}''::jsonb)') = 0 then
    raise exception 'extremos_etiquetas: no calzó el SELECT del populate_recordset (ancla: r.es_canal_id, coalesce(r.ramal_final_derivacion, false) + FROM)';
  end if;
  execute format(
    'create or replace function public.save_plano_data_impl(p_plano_id bigint, p_data jsonb) returns void language plpgsql security definer set search_path = public as $body$%s$body$',
    v_new);
end $do$;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261204000004::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                  -- 20261204000004
-- select column_name, data_type, column_default from information_schema.columns
--  where table_name = 'cf_planos_ramales' and column_name = 'extremos_etiquetas'; -- jsonb, '{}'
