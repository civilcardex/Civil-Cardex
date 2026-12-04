-- Ramal FINAL DE DERIVACIÓN (red rci, bloques 3.5/3.6 del plan RCI): el usuario marca un
-- ramal cuyo extremo toca la derivación de un montante y cuya otra punta llega a la red
-- (menú contextual / panel derecho). El extractor RCI exporta su fila SIEMPRE (fluya o no,
-- con o sin montante conectado en el piso) y garantiza ≥1 codo 90° y ≥1 tee en la fila.
--
-- cf_planos_ramales.ramal_final_derivacion (boolean, default false): sin ella el roundtrip
-- BD perdía la marca (jsonb_populate_recordset descarta claves sin columna) y al recargar
-- con caché fría el ramal volvía normal — sus glifos provisionales (detector de flujo +
-- válvula mariposa) desaparecían del dibujo y su fila dejaba de garantizarse en la tabla.
--
-- get_plano_data usa to_jsonb(fila) → incluye la columna sola, sin tocarlo.
-- save_plano_data vive como WRAPPER + _impl desde 20260928000001 (gating de USO): cirugía
-- sobre el CUERPO VIVO del _impl (lección R-1: NUNCA re-emitir el cuerpo desde una copia —
-- los guards empresa_escritura, el drop de n_salidas y los parches de bajantes sobreviven
-- intactos). El wrapper no se toca (recrearlo rompería el candado acceso_modulo).
-- Idempotente: si el cuerpo vivo ya trae la columna, el DO no hace nada. Si algún ancla no
-- calza (cuerpo divergió), ABORTA en vez de pisar o dejar un cuerpo a medio parchear.
-- ⚠️ APLICAR EN SQL EDITOR. Re-ejecutable.

begin;

alter table public.cf_planos_ramales
  add column if not exists ramal_final_derivacion boolean not null default false;

-- ═══ Cirugía sobre el cuerpo VIVO de save_plano_data_impl ══════════════════════════════
-- Dos fragmentos del INSERT de ramales: la lista de columnas (el ancla es su cola vigente
-- tras el parche es_canal_id) y el SELECT del jsonb_populate_recordset (ancla: el FROM de
-- la tabla — único en el cuerpo).
do $do$
declare
  v_src text;
  v_new text;
begin
  select prosrc into v_src
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'save_plano_data_impl'
      and pg_get_function_identity_arguments(p.oid) = 'p_plano_id bigint, p_data jsonb';
  if v_src is null then
    raise exception 'save_plano_data_impl_no_encontrado';
  end if;
  -- Ya parcheado (re-ejecución): salir sin error.
  if strpos(v_src, 'es_canal_id, ramal_final_derivacion)') > 0
     and strpos(v_src, 'r.es_canal_id, coalesce(r.ramal_final_derivacion, false)') > 0 then
    return;
  end if;
  v_new := v_src;

  -- 1) INSERT de ramales: la columna al final de la lista (tras es_canal_id).
  if strpos(v_new, 'sin_acc_med_interior, es_canal_id, ramal_final_derivacion)') = 0 then
    v_new := replace(v_new,
      'sin_acc_med_interior, es_canal_id)',
      'sin_acc_med_interior, es_canal_id, ramal_final_derivacion)');
  end if;

  -- 2) SELECT del populate_recordset: coalesce al final (ancla: el FROM de ramales).
  if strpos(v_new, 'r.es_canal_id, coalesce(r.ramal_final_derivacion, false)') = 0 then
    v_new := replace(v_new,
      'r.es_canal_id
  from jsonb_populate_recordset(null::public.cf_planos_ramales',
      'r.es_canal_id, coalesce(r.ramal_final_derivacion, false)
  from jsonb_populate_recordset(null::public.cf_planos_ramales');
  end if;

  -- Verificación dura: los 2 fragmentos deben haber calzado; si el cuerpo divergió, abortar
  -- sin pisar (nunca dejar un cuerpo a medio parchear).
  if v_new = v_src
     or strpos(v_new, 'sin_acc_med_interior, es_canal_id, ramal_final_derivacion)') = 0
     or strpos(v_new, 'r.es_canal_id, coalesce(r.ramal_final_derivacion, false)') = 0 then
    raise exception 'ramal_final_derivacion: cuerpo divergió';
  end if;
  execute format(
    'create or replace function public.save_plano_data_impl(p_plano_id bigint, p_data jsonb) returns void language plpgsql security definer set search_path = public as $body$%s$body$',
    v_new);
end $do$;

create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261204000000::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

notify pgrst, 'reload schema';
commit;
