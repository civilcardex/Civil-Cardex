-- Clasificación: REQUERIDA POR EL BACKEND — ronda RCI 2026-12-09.
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- CÍRCULOS GUÍA DE RADIO S APAGADOS POR DEFECTO: la migración 20261205000000 dejó
-- circulos_ocultos con default false (= se pintan). Pedido del usuario 2026-12-09: por
-- defecto apagados. Semántica nueva en la app: ausente/true = ocultos; solo un false
-- EXPLÍCITO (el usuario mostró los círculos de ese ramal) se pinta.
--
-- Esta migración:
-- 1) default de la columna → true (filas nuevas sin valor nacen ocultas);
-- 2) el coalesce del INSERT en save_plano_data_impl pasa de false a true (un payload
--    sin la clave ya no revive los círculos).
--
-- Las filas EXISTENTES no se tocan: un false histórico puede ser el default viejo
-- (20261205000000) o una elección explícita del usuario que volvió a mostrar los
-- círculos de ese ramal y guardó — el booleano no distingue ambos casos, así que
-- barrerlos a true apagaría también las preferencias ya expresadas. Apagar además
-- los planos históricos exigiría aceptar reiniciar esas preferencias: decisión
-- aparte. Si una BD ya aplicó una versión anterior de esta migración (que sí
-- traía el barrido), ese barrido ya se ejecutó allí y no es reversible desde aquí.
--
-- Cirugía sobre el CUERPO VIVO del _impl con ancla única
-- 'coalesce(r.circulos_ocultos, false)': regex con \s* tolerante a LF/CRLF. Idempotente.
-- Si el ancla no calza, ABORTA sin pisar. El wrapper no se toca.
-- ⚠️ APLICAR EN SQL EDITOR, DESPUÉS de 20261205000000_circulos_ocultos.sql.
-- Regla del repo: redefine deployment_schema_version().
begin;

alter table public.cf_planos_ramales
  alter column circulos_ocultos set default true;

do $do$
declare
  v_src text;
  v_new text;
begin
  -- Preflight: sin la columna de 20261205000000 no hay nada que ajustar.
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'cf_planos_ramales'
      and column_name = 'circulos_ocultos'
  ) then
    raise exception 'circulos_apagados_defecto: falta la columna circulos_ocultos — aplique primero 20261205000000_circulos_ocultos.sql';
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
  if strpos(v_src, 'coalesce(r.circulos_ocultos, true)') > 0 then
    return;
  end if;
  v_new := regexp_replace(v_src,
    'coalesce\(r\.circulos_ocultos,\s*false\)',
    'coalesce(r.circulos_ocultos, true)');
  if v_new = v_src then
    raise exception 'circulos_apagados_defecto: no calzó el coalesce de circulos_ocultos en save_plano_data_impl';
  end if;
  execute format(
    'create or replace function public.save_plano_data_impl(p_plano_id bigint, p_data jsonb) returns void language plpgsql security definer set search_path = public as $body$%s$body$',
    v_new);
  -- Sin UPDATE masivo: las preferencias históricas (false explícito o default viejo)
  -- se conservan tal cual; solo filas nuevas y payloads sin la clave nacen ocultas.
end $do$;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261209000000::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ═══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                  -- 20261209000000
-- select column_default from information_schema.columns
--  where table_name = 'cf_planos_ramales' and column_name = 'circulos_ocultos'; -- true
-- select id, circulos_ocultos from public.cf_planos_ramales; -- históricos conservan su valor
-- select prosrc like '%coalesce(r.circulos_ocultos, true)%' from pg_proc
--  where proname = 'save_plano_data_impl';                                     -- t
