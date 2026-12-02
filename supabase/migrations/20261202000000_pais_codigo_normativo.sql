-- Identificación de país con CÓDIGO canónico (CO/PE/EC/CL/AR/BO) compartida con Civil Manager.
-- Los proyectos históricos conservan el texto original en `pais`; `pais_codigo` queda NULL
-- cuando el dato era desconocido (el cliente lo marca «país pendiente», nunca Colombia).
begin;

alter table public.cf_proyecto_general add column if not exists pais_codigo text;

update public.cf_proyecto_general
set pais_codigo = case lower(btrim(coalesce(pais, '')))
  when 'co' then 'CO' when 'col' then 'CO' when 'colombia' then 'CO'
  when 'pe' then 'PE' when 'per' then 'PE' when 'perú' then 'PE' when 'peru' then 'PE'
  when 'ec' then 'EC' when 'ecu' then 'EC' when 'ecuador' then 'EC'
  when 'cl' then 'CL' when 'chl' then 'CL' when 'chile' then 'CL'
  when 'ar' then 'AR' when 'arg' then 'AR' when 'argentina' then 'AR'
  when 'bo' then 'BO' when 'bol' then 'BO' when 'bolivia' then 'BO'
  else null
end
where pais_codigo is null;

alter table public.cf_proyecto_general
  drop constraint if exists cf_proyecto_general_pais_codigo_check;
alter table public.cf_proyecto_general
  add constraint cf_proyecto_general_pais_codigo_check
  check (pais_codigo is null or pais_codigo in ('CO', 'PE', 'EC', 'CL', 'AR', 'BO'));

create or replace function public.pais_codigo_normativo(p_valor text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_valor is null then null
    when upper(btrim(p_valor)) in ('CO','PE','EC','CL','AR','BO') then upper(btrim(p_valor))
    else case lower(btrim(p_valor))
      when 'col' then 'CO' when 'colombia' then 'CO'
      when 'per' then 'PE' when 'perú' then 'PE' when 'peru' then 'PE'
      when 'ecu' then 'EC' when 'ecuador' then 'EC'
      when 'chl' then 'CL' when 'chile' then 'CL'
      when 'arg' then 'AR' when 'argentina' then 'AR'
      when 'bol' then 'BO' when 'bolivia' then 'BO'
      else null end
  end
$$;

create or replace function public.pais_nombre_normativo(p_codigo text)
returns text language sql immutable set search_path = '' as $$
  select case p_codigo
    when 'CO' then 'Colombia' when 'PE' then 'Perú' when 'EC' then 'Ecuador'
    when 'CL' then 'Chile' when 'AR' then 'Argentina' when 'BO' then 'Bolivia'
    else null end
$$;

revoke all on function public.pais_codigo_normativo(text) from public, anon;
revoke all on function public.pais_nombre_normativo(text) from public, anon;
grant execute on function public.pais_codigo_normativo(text) to authenticated;
grant execute on function public.pais_nombre_normativo(text) to authenticated;

-- Firma de 4 argumentos: acepta código O nombre, guarda AMBOS (texto legado + código).
create or replace function public.save_proyecto(p_codigo text, p_nombre text, p_pais text, p_uso text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  proyecto public.cf_proyectos%rowtype;
  v_pais_codigo text;
begin
  if uid is null then raise exception 'no_autenticado'; end if;
  if not public.acceso_modulo(uid, 'flow') then raise exception 'suscripcion_requerida'; end if;
  if coalesce(btrim(p_codigo), '') = '' then raise exception 'codigo_requerido'; end if;
  if coalesce(btrim(p_nombre), '') = '' then raise exception 'nombre_requerido'; end if;
  if char_length(p_codigo) > 50 or char_length(p_nombre) > 200 then
    raise exception 'texto_demasiado_largo';
  end if;
  v_pais_codigo := public.pais_codigo_normativo(p_pais);
  if v_pais_codigo is null then raise exception 'pais_invalido'; end if;
  if p_uso is null or p_uso not in ('Vivienda unifamiliar', 'Vivienda multifamiliar', 'Comercial', 'Institucional', 'Mixto') then
    raise exception 'uso_invalido';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('cf_proyectos:' || uid::text, 0));
  if (select count(*) from public.cf_proyectos where user_id = uid) >= 200 then
    raise exception 'demasiados_proyectos';
  end if;

  insert into public.cf_proyectos (user_id, codigo, nombre)
  values (uid, btrim(p_codigo), btrim(p_nombre))
  returning * into proyecto;

  insert into public.cf_proyecto_general (proyecto_id, user_id, nombre, pais, pais_codigo, uso)
  values (
    proyecto.id, uid, proyecto.nombre,
    public.pais_nombre_normativo(v_pais_codigo), v_pais_codigo, p_uso
  );

  return to_jsonb(proyecto);
end;
$$;

revoke all on function public.save_proyecto(text, text, text, text) from public, anon;
grant execute on function public.save_proyecto(text, text, text, text) to authenticated;

commit;
