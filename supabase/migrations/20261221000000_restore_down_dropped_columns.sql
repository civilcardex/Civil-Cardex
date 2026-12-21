-- Clasificación: REQUERIDA POR EL BACKEND (reparación de la cadena, 2026-12-21).
-- ═══════════════════════════════════════════════════════════════════════════════════════
-- Ocho migraciones entre 20260827000001 y 20260914000000 traían su receta de rollback
-- (-- DOWN) como SQL ejecutable al final del MISMO archivo: al aplicar la cadena completa,
-- cada una deshacía su propio UP. Esas secciones DOWN ya son comentarios documentales;
-- esta migración cura los entornos que alcanzaron a ejecutarlas re-agregando las columnas
-- perdidas con las MISMAS definiciones del UP original (idempotente: sano = no hace nada).
--
-- Fuera de alcance: el DOWN de 20260915000000 (drop de save_proyecto_general_campo) se
-- conserva a propósito como histórico; la función se recrea más adelante en la cadena.
-- Re-ejecutable (todo IF NOT EXISTS). Regla del repo: redefine
-- deployment_schema_version() (gate de deploy, scripts/schemaGate.mjs).
begin;

-- ═══ 20260827000001: flags de etiqueta de ramales ═══════════════════════════════════════
alter table public.cf_planos_ramales add column if not exists show_length boolean default true;
alter table public.cf_planos_ramales add column if not exists show_name boolean default true;
alter table public.cf_planos_ramales add column if not exists show_guide boolean default true;

-- ═══ 20260910000000: ancho de línea del plano ═══════════════════════════════════════════
alter table public.cf_planos add column if not exists line_width numeric not null default 1;

-- ═══ 20260910120000: caja/origen de bajantes ════════════════════════════════════════════
alter table public.cf_planos_bajantes add column if not exists caja_origen_id text;
alter table public.cf_planos_bajantes add column if not exists bomba_en_id text;

-- ═══ 20260910130000 / 20260910150000: datos de bomba ═══════════════════════════════════
alter table public.cf_bomba_datos_proyecto add column if not exists tipo_tuberia text not null default '';
alter table public.cf_bomba_datos_proyecto add column if not exists bombas jsonb not null default '{}';

-- ═══ 20260910140000 / 20260912000000: fixtures y UC aplicada de bajantes ════════════════
alter table public.cf_planos_bajantes add column if not exists fixtures jsonb not null default '{}';
alter table public.cf_planos_bajantes add column if not exists uc_aplicado jsonb;
alter table public.cf_planos_bajantes add column if not exists uc_aplicado_hidro jsonb;

-- ═══ 20260914000000: copia entre pisos / bajante externo ═══════════════════════════════
alter table public.cf_planos_ramales add column if not exists copia_piso boolean;
alter table public.cf_planos_ramales add column if not exists sin_acc_med_interior boolean;
alter table public.cf_planos_bajantes add column if not exists copia_piso boolean;
alter table public.cf_planos_bajantes add column if not exists copiado_de_plan text;
alter table public.cf_planos_bajantes add column if not exists copiado_de_id text;
alter table public.cf_planos_bajantes add column if not exists bajante_externo_id text;

notify pgrst, 'reload schema';

-- ═══ Versión de despliegue (gate de deploy, scripts/schemaGate.mjs) ═══════════════════════
create or replace function public.deployment_schema_version()
returns bigint language sql stable set search_path = '' as $$
  select 20261221000000::bigint
$$;
revoke all on function public.deployment_schema_version() from public;
grant execute on function public.deployment_schema_version() to anon, authenticated;

commit;

-- ═══ VERIFICACIÓN ══════════════════════════════════════════════════════════════════════
-- select public.deployment_schema_version();                                     -- 20261221000000
-- select table_name, column_name from information_schema.columns
--  where table_schema = 'public' and column_name in
--   ('line_width','show_length','show_name','show_guide','fixtures','uc_aplicado',
--    'uc_aplicado_hidro','caja_origen_id','bomba_en_id','tipo_tuberia','bombas',
--    'copia_piso','sin_acc_med_interior','copiado_de_plan','copiado_de_id','bajante_externo_id');
