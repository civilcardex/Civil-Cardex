begin;

-- La política protege qué filas se pueden leer. Los permisos de tabla reservan
-- toda escritura al guardado autorizado por save_aparatos_proyecto.
revoke all on table public.cf_aparatos_proyecto from public, anon, authenticated;
grant select on table public.cf_aparatos_proyecto to authenticated;

notify pgrst, 'reload schema';
commit;
