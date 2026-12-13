import { esMontanteRci } from '../../../lib/PlanoEngine/directionRules.ts';

/** Elemento vertical mínimo para decidir su dirección: código, red y vínculos entre pisos. Ej: BAN1 san (Sanitaria) con origenId marcado no puede pasar a "sube". */
export interface BajanteDireccionRef {
  id: string;
  code?: string;
  net: string;
  origenId?: string | null;
  descargaEnId?: string | null;
  recibeDeIds?: string[];
  desplazamientos?: Record<string, { dx: number; dy: number; Ldesvio?: string | null }>;
}

/** Ramal mínimo para saber si llega o sale del bajante por su ini/fin. Ej: RAF1 con fin "BAN1" llega al bajante BAN1. */
export interface RamalDireccionRef {
  id: string;
  net?: string;
  ini?: string;
  fin?: string;
  label?: string;
}

/** Piso mínimo para ubicar el npt (nivel de piso topografico) actual y los extremos del proyecto. Ej: pisos con npt 0, 3 y 6 m -> min 0, max 6. */
export interface PisoNptRef {
  n: number;
  npt: number | string;
}

/** Sentido vertical que el usuario elige en el selector. Ej: 'sube' lleva nptBase al piso actual y nptCima al npt (nivel de piso topografico) mayor. */
export type DireccionVertical = 'sube' | 'baja' | 'continua';

/** Resultado de decidir un cambio de dirección: campos a escribir o alerta para mostrar. Ej: { ok: false, alert } en el último piso al pedir "baja". */
export type DecisionDireccion =
  | { ok: true; updates: Record<string, unknown> }
  | { ok: false; alert: { title: string; message: string } };

/** Botones del selector en orden de pantalla. Ej: el primero siempre es "Sube". */
export const DIRECTION_OPTIONS = ['Sube', 'Baja', 'Continua'] as const;

/** Etiqueta visible de una opción de dirección. Ej: 'Baja' se guarda como direccion 'baja'. */
export type DireccionOptionLabel = (typeof DIRECTION_OPTIONS)[number];

/** Marca qué botón queda activo o bloqueado según el elemento. Ej: montante rci (Red Contra Incendio) -> solo "Sube" activa y Baja/Continua quedan disabled. */
export function directionOptionStates(
  element: { tipo?: string; net?: string },
  ghostDir: string | undefined,
): Array<{
  opt: DireccionOptionLabel;
  value: DireccionVertical;
  isActive: boolean;
  disabled: boolean;
}> {
  const fijo = esMontanteRci(element);
  return DIRECTION_OPTIONS.map((opt) => ({
    opt,
    value: opt.toLowerCase() as DireccionVertical,
    isActive: fijo ? opt === 'Sube' : ghostDir === opt.toLowerCase(),
    disabled: fijo && opt !== 'Sube',
  }));
}

/** Busca el índice id→ramal del plano solo cuando se pide; el que llama lo construye una vez y lo cachea. Ej: en "continua" nunca se invoca y no se crea ningún índice. */
export type ObtenerRamalPorId = () => ReadonlyMap<string, RamalDireccionRef>;

/** Decide si el bajante/montante puede cambiar a sube/baja/continua y qué campos escribir; no toca el motor. El índice de ramales se pide perezoso: solo en sube/baja sin ventilación ni asociación y con ramales recibidos. Ej: "baja" sin piso debajo (bajaPermitida false) -> alerta "Dirección no permitida" y cero writes. */
export function decideDirectionChange(input: {
  element: BajanteDireccionRef;
  opt: DireccionVertical;
  obtenerRamalPorId: ObtenerRamalPorId;
  pisos: PisoNptRef[];
  selectedNivel: number | null;
  bajaPermitida: boolean;
}): DecisionDireccion {
  const { element, opt, obtenerRamalPorId, pisos, selectedNivel, bajaPermitida } = input;
  const currentNpt = pisos.find((p) => p.n === selectedNivel)?.npt || 0;
  const allNpts = pisos.map((p) => p.npt).sort((a, b) => Number(a) - Number(b));
  const maxNpt = allNpts[allNpts.length - 1] || 0;
  const minNpt = allNpts[0] || 0;
  let updates: Record<string, unknown> = {};

  if (opt === 'sube') {
    // PUNTO 8: el bajante ORIGINAL del piso inferior de una asociación (origenId)
    // solo admite baja/continua — el flujo le llega desde arriba, nunca sube.
    if (element.origenId) {
      return {
        ok: false,
        alert: {
          title: 'Dirección no permitida',
          message:
            'Este bajante es el original de una asociación entre pisos: solo admite "Baja" o "Continua".',
        },
      };
    }
    // Ventilación: sin validación de dirección de flujo (usuario pide desactivarla).
    // Bajantes asociados entre pisos: tampoco — el Ldesvio llega al padre original,
    // la dirección la manda la asociación.
    const isAsociado = !!(element.origenId || element.descargaEnId);
    if (element.net !== 'vent' && !isAsociado && (element.recibeDeIds?.length ?? 0) > 0) {
      const ramalPorId = obtenerRamalPorId();
      const bajCode = element.code || element.id;
      const arrivingRamal = (element.recibeDeIds || [])
        .map((rid) => ramalPorId.get(rid))
        .find((ram) => ram && ram.net === element.net && ram.fin === bajCode);
      if (arrivingRamal) {
        return {
          ok: false,
          alert: {
            title: 'Dirección de flujo inconsistente',
            message: `El ramal ${arrivingRamal.label || arrivingRamal.id} llega a este bajante (está conectado por su extremo final). Un bajante con dirección "sube" solo puede entregar flujo — desconecta o invierte ese ramal antes de cambiar la dirección.`,
          },
        };
      }
    }
    updates = {
      direccion: 'sube',
      nptBase: currentNpt,
      nptCima: maxNpt,
      desplazamientos: { ...(element.desplazamientos || {}) },
    };
  } else if (opt === 'baja') {
    // PUNTO 9: 'baja' exige un piso debajo — bloqueada en el último nivel inferior.
    if (!bajaPermitida) {
      return {
        ok: false,
        alert: {
          title: 'Dirección no permitida',
          message:
            'Este es el último nivel del proyecto: no hay un piso inferior hacia el cual continuar el flujo. Pon otra dirección de flujo al elemento',
        },
      };
    }
    // Asociados entre pisos sin validación: el Ldesvio llega al padre original y
    // la dirección la manda la asociación (orig. usuario).
    const isAsociadoBaja = !!(element.origenId || element.descargaEnId);
    if (element.net !== 'vent' && !isAsociadoBaja && (element.recibeDeIds?.length ?? 0) > 0) {
      const ramalPorId = obtenerRamalPorId();
      const bajCode = element.code || element.id;
      const emittingRamal = (element.recibeDeIds || [])
        .map((rid) => ramalPorId.get(rid))
        .find((ram) => ram && ram.net === element.net && ram.ini === bajCode);
      if (emittingRamal) {
        return {
          ok: false,
          alert: {
            title: 'Dirección de flujo inconsistente',
            message: `El ramal ${emittingRamal.label || emittingRamal.id} sale de este bajante (está conectado por su extremo inicial). Un bajante con dirección "baja" solo puede recibir flujo — desconecta o invierte ese ramal antes de cambiar la dirección.`,
          },
        };
      }
    }
    updates = {
      direccion: 'baja',
      nptBase: minNpt,
      nptCima: currentNpt,
      desplazamientos: { ...(element.desplazamientos || {}) },
    };
  } else if (opt === 'continua') {
    updates = {
      direccion: 'continua',
      desplazamientos: { ...(element.desplazamientos || {}) },
    };
  }
  return { ok: true, updates };
}
