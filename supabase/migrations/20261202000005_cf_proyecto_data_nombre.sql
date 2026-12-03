-- Nombre autoritativo del proyecto dentro de get_proyecto_data (plan de rendimiento
-- 2026-12-02, ronda 3): el rename vive SOLO en cf_proyectos.nombre y la ficha general puede
-- quedar vieja, así que el cliente hacía una consulta separada tras cada apertura. Añadir la
-- clave aquí la elimina sin cambiar ninguna lectura existente.
--
-- Compatibilidad: un backend anterior simplemente no devuelve 'proyecto_nombre' y el cliente
-- conserva su consulta de respaldo.
--
-- Cuerpo: la definición vigente (20260925000000_repara_rpcs_reaplicacion_vieja.sql:17) con
-- la firma uuid que dejó la familia de reparación uuid (20261005000009: reemplaza
-- 'p_proyecto_id bigint' por 'p_proyecto_id uuid' sobre pg_get_functiondef, sin tocar el
-- cuerpo). No había base local disponible para leer pg_get_functiondef; como esas
-- migraciones solo sustituyen texto de la firma, reproducirla aquí es equivalente.
create or replace function public.get_proyecto_data(p_proyecto_id uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'proyecto_nombre', (select p.nombre from public.cf_proyectos p where p.id = p_proyecto_id),
    'proyecto_general', (select to_jsonb(pg) - 'proyecto_id' - 'user_id'
      from public.cf_proyecto_general pg where pg.proyecto_id = p_proyecto_id),
    'pisos', coalesce((select jsonb_agg(to_jsonb(p) - 'proyecto_id' - 'user_id' order by p.n)
      from public.cf_pisos p where p.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'materiales', coalesce((select jsonb_object_agg(categoria, items) from (
        select categoria, jsonb_agg(jsonb_build_object('id', client_id, 'val', val) order by orden) as items
        from public.cf_materiales_proyecto where proyecto_id = p_proyecto_id group by categoria) m),
      '{}'::jsonb),
    'profundidades', coalesce((select jsonb_agg(to_jsonb(pr) - 'id' - 'proyecto_id' - 'user_id' order by pr.orden)
      from public.cf_profundidades_proyecto pr where pr.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'criterios', coalesce((select jsonb_agg(to_jsonb(c) - 'id' - 'proyecto_id' - 'user_id' order by c.orden)
      from public.cf_criterios_proyecto c where c.proyecto_id = p_proyecto_id), '[]'::jsonb),
    'planos_meta', coalesce((select jsonb_agg(to_jsonb(pl) - 'proyecto_id' - 'user_id' - 'piso_id' order by pl.id)
      from public.cf_planos pl where pl.proyecto_id = p_proyecto_id), '[]'::jsonb)
  );
$$;
revoke all on function public.get_proyecto_data(uuid) from public, anon;
grant execute on function public.get_proyecto_data(uuid) to authenticated;