import { supabase } from '../supabase';
import type { ModuloId } from './catalog.ts';

export const MODULOS_CON_SUSCRIPCION = ['flow', 'manage'] as const;

const MOTIVOS_ACCESO = [
  'activo',
  'vencido',
  'sin_suscripcion',
  'revocado',
  'excedente',
  'solo_lectura',
  'sistema_apagado',
] as const;

export type MotivoAcceso = (typeof MOTIVOS_ACCESO)[number];

interface AccesoModulo {
  acceso: boolean;
  motivo: MotivoAcceso;
  proximo_cambio: string | null;
}

interface AccesoProyecto {
  puede_leer: boolean;
  puede_editar: boolean;
  motivo: MotivoAcceso;
}

export interface DetalleAcceso {
  sistema_activo: boolean;
  ahora: string;
  modulos: Partial<Record<ModuloId, AccesoModulo>>;
  proyecto: AccesoProyecto | null;
}

interface SolicitudAcceso {
  modulo?: ModuloId;
  proyectoId?: string;
}

function objeto(valor: unknown): Record<string, unknown> | null {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

function esMotivo(valor: unknown): valor is MotivoAcceso {
  return MOTIVOS_ACCESO.some((motivo) => motivo === valor);
}

function esFecha(valor: unknown): valor is string {
  return typeof valor === 'string' && Number.isFinite(Date.parse(valor));
}

/** Valida la respuesta del detalle de acceso (licencia por módulo + permiso por proyecto) y la normaliza; cualquier campo mal formado devuelve `null` (fallo de lectura ≠ denegación). Ej: `puede_editar:true` sin `puede_leer:true` queda en solo lectura. */
function interpretarDetalle(data: unknown, modulo?: ModuloId): DetalleAcceso | null {
  const respuesta = objeto(data);
  if (typeof respuesta?.sistema_activo !== 'boolean' || !esFecha(respuesta.ahora)) return null;
  const modulos = objeto(respuesta.modulos);
  const accesos: DetalleAcceso['modulos'] = {};
  for (const id of modulo ? [modulo] : MODULOS_CON_SUSCRIPCION) {
    const acceso = objeto(modulos?.[id]);
    if (
      typeof acceso?.acceso !== 'boolean' ||
      !esMotivo(acceso.motivo) ||
      (acceso.proximo_cambio !== null && !esFecha(acceso.proximo_cambio))
    )
      return null;
    accesos[id] = {
      acceso: acceso.acceso,
      motivo: acceso.motivo,
      proximo_cambio: acceso.proximo_cambio,
    };
  }

  let permiso: AccesoProyecto | null = null;
  if (respuesta.proyecto !== null) {
    const proyecto = objeto(respuesta.proyecto);
    if (
      typeof proyecto?.puede_leer !== 'boolean' ||
      typeof proyecto.puede_editar !== 'boolean' ||
      !esMotivo(proyecto.motivo)
    )
      return null;
    permiso = {
      puede_leer: proyecto.puede_leer,
      puede_editar: proyecto.puede_editar && proyecto.puede_leer,
      motivo: proyecto.motivo,
    };
  }

  return {
    sistema_activo: respuesta.sistema_activo,
    ahora: respuesta.ahora,
    modulos: accesos,
    proyecto: permiso,
  };
}

const enCurso = new Map<string, { evento?: Event; promesa: Promise<DetalleAcceso | null> }>();

/** Consulta el acceso en la base (RPC mis_accesos_detalle: llamada a procedimiento remoto en Supabase) y comparte las consultas simultáneas de la misma cuenta+módulo+proyecto. El evento distingue la revalidación por foco de una consulta ya en vuelo: no se reutiliza la ajena. Ej: dos paneles verifican Civil Flow al volver a la pestaña en una sola lectura. */
export function leerDetalleAcceso(
  { modulo, proyectoId }: SolicitudAcceso,
  userId?: string,
  evento?: Event,
): Promise<DetalleAcceso | null> {
  const clave = userId ? JSON.stringify([userId, modulo, proyectoId]) : null;
  const anterior = clave ? enCurso.get(clave) : undefined;
  if (anterior && (!evento || evento === anterior.evento)) return anterior.promesa;

  const promesa = Promise.resolve().then(async () => {
    try {
      // ponytail: quitar al regenerar los tipos de Supabase con la migración de Equipo.
      const rpc = supabase.rpc.bind(supabase) as unknown as (
        nombre: 'mis_accesos_detalle',
        args: { p_modulo?: ModuloId; p_proyecto_id?: string },
      ) => PromiseLike<{ data: unknown; error: unknown }>;
      const { data, error } = await rpc('mis_accesos_detalle', {
        ...(modulo ? { p_modulo: modulo } : {}),
        ...(proyectoId ? { p_proyecto_id: proyectoId } : {}),
      });
      return error ? null : interpretarDetalle(data, modulo);
    } catch {
      return null;
    }
  });

  if (clave) {
    enCurso.set(clave, { evento, promesa });
    void promesa.then(() => {
      if (enCurso.get(clave)?.promesa === promesa) enCurso.delete(clave);
    });
  }
  return promesa;
}

/** Calcula la demora hasta el siguiente cambio anunciado, con el reloj del servidor. Ej: un puesto vence en 10 s y se revalida aunque el dispositivo tenga la hora adelantada. */
export function demoraHastaCambio(detalle: DetalleAcceso): number | null {
  const ahora = Date.parse(detalle.ahora);
  const tiempos = Object.values(detalle.modulos)
    .map(({ proximo_cambio }) => (proximo_cambio ? Date.parse(proximo_cambio) - ahora : 0))
    .filter((tiempo) => tiempo > 0);
  return tiempos.length ? Math.min(...tiempos, 2_147_483_647) : null;
}
