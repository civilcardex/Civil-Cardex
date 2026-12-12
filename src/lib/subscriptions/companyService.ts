import { supabase } from '../supabase';

/** Miembro asignado a un puesto: `tiene_asiento` = ocupa cupo vigente hoy; `puede_editar` = permiso de edición (independiente: un editor sin asiento no accede). */
export interface MiembroEquipo {
  user_id: string;
  email: string;
  puede_editar: boolean;
  asignado_en: string;
  tiene_asiento: boolean;
}

export interface CambioEquipo {
  id: number;
  evento: 'asignacion' | 'retiro' | 'cambio_rol';
  actor_id: string;
  miembro_id: string;
  miembro_email?: string | null;
  rol_anterior: boolean | null;
  rol_nuevo: boolean | null;
  creado_en: string;
}

/** Cupo efectivo y vigencia que devuelve `equipo_suscripcion`: `cupo` incluye al titular, `fecha_fin` es la vigencia y `proximo_cambio`/`cupo_siguiente` anuncian la reducción próxima. Ej: cupo 5 con 3 miembros con asiento → 1 puesto libre. */
export interface EquipoSuscripcion {
  cupo: number;
  fecha_fin: string | null;
  fin_ampliacion: string | null;
  cupo_siguiente?: number | null;
  proximo_cambio?: string | null;
  excedentes_desde?: string | null;
  miembros: MiembroEquipo[];
  historial?: CambioEquipo[];
}

interface FuncionesEquipo {
  equipo_suscripcion: {
    args: { p_suscripcion_id: number };
    result: EquipoSuscripcion;
  };
  asignar_puesto: {
    args: { p_suscripcion_id: number; p_email: string; p_puede_editar: boolean };
    result: unknown;
  };
}

type LlamarEquipo = <T extends keyof FuncionesEquipo>(
  nombre: T,
  args: FuncionesEquipo[T]['args'],
) => PromiseLike<{ data: FuncionesEquipo[T]['result'] | null; error: { message: string } | null }>;

/** Lee el cupo y las asignaciones del titular. Ej: `leerEquipo(12)` obtiene los puestos y miembros del plan 12. */
export async function leerEquipo(suscripcionId: number) {
  // ponytail: quitar al regenerar los tipos de la base desde la migración de equipo.
  return await (supabase.rpc as unknown as LlamarEquipo)('equipo_suscripcion', {
    p_suscripcion_id: suscripcionId,
  });
}

/** Asigna un puesto con el rol elegido. Ej: `asignarPuestoEquipo(12, 'ana@ejemplo.com', false)` concede lectura. */
export async function asignarPuestoEquipo(
  suscripcionId: number,
  email: string,
  puedeEditar: boolean,
) {
  // ponytail: quitar al regenerar los tipos de la base desde la migración de equipo.
  return await (supabase.rpc as unknown as LlamarEquipo)('asignar_puesto', {
    p_suscripcion_id: suscripcionId,
    p_email: email,
    p_puede_editar: puedeEditar,
  });
}
