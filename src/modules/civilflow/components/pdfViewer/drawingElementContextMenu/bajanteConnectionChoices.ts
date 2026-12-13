import { DIAM_BY_MAT } from '../../../constants';
import { BAJANTE_NETS, MONTANTE_NETS } from '../../../lib/PlanoEngine/drawingCreations.ts';
import { codoPolarityOk, flowEndsAt } from '../../../lib/PlanoEngine/flowChecks.ts';
import { NETS } from '../../../lib/PlanoEngine/PlanoState.ts';
import { diamPulgFromLabel } from '../../../utils/diamInchesFromLabel.ts';
import { matchDiamOption } from '../../../utils/diamOptionMatch.ts';

/** Ramal mínimo para decidir si el extremo admite crear un bajante/montante. Ej: RS1 con accesorioFin ocupado -> sin botones en el fin. */
export interface RamalCreacionRef {
  accesorioInicio?: string;
  accesorioFin?: string;
  aparatoInicio?: string;
  aparatoFin?: string;
}

/** Bajante mínimo para detectar si el extremo ya tiene un vertical. Ej: BAN1 a 0,3 px del extremo en san (Sanitaria) bloquea la creación. */
export interface BajanteExtremoRef {
  x: number;
  y: number;
  net?: string;
}

/** Botón de creación ofrecido en el extremo: tipo, prefijo y campos que lo ocupan. Ej: san (Sanitaria) en el fin -> { bmLabel: 'bajante', pfx: 'BAN' }. */
export interface CreationChoice {
  bmLabel: 'bajante' | 'montante';
  isMon: boolean;
  pfx: string;
  fieldAcc: 'accesorioInicio' | 'accesorioFin';
  fieldApp: 'aparatoInicio' | 'aparatoFin';
}

/** Qué verticales se pueden crear en este extremo del ramal; null si la red no soporta el panel. Ej: af (Agua Fria) -> solo montante MAF; ep (Equipo de Presion) -> null. */
export function creationChoicesAtEndpoint(input: {
  net: string;
  ep: { idx: number; x: number; y: number };
  bajantes: BajanteExtremoRef[];
  ramal: RamalCreacionRef;
}): CreationChoice[] | null {
  const { net, ep, bajantes, ramal } = input;
  const supNets = ['san', 'll', 'vent', 'af', 'ac', 'gas', 'rci', 'rec'];
  if (!supNets.includes(net)) return null;
  const netDef = NETS.find((n) => n.id === net);
  const fieldAcc: CreationChoice['fieldAcc'] = ep.idx === 0 ? 'accesorioInicio' : 'accesorioFin';
  const fieldApp: CreationChoice['fieldApp'] = ep.idx === 0 ? 'aparatoInicio' : 'aparatoFin';
  if (ramal[fieldAcc] || ramal[fieldApp]) return [];
  const existingExtreme = (bajantes || []).find(
    (b) => Math.abs(b.x - ep.x) < 0.5 && Math.abs(b.y - ep.y) < 0.5 && b.net === net,
  );
  if (existingExtreme) return [];
  return (['bajante', 'montante'] as const)
    .filter((bmLabel) =>
      bmLabel === 'montante' ? MONTANTE_NETS.includes(net) : BAJANTE_NETS.includes(net),
    )
    .map((bmLabel) => {
      const isMon = bmLabel === 'montante';
      const pfx = isMon
        ? netDef?.bmType === 'montante'
          ? netDef?.bmPfx || 'MON'
          : 'M' + (netDef?.lbl || 'MON')
        : netDef?.bmPfx || 'B';
      return { bmLabel, isMon, pfx, fieldAcc, fieldApp };
    });
}

/** Diámetros comerciales del accesorio según el material del ramal; en san (Sanitaria) manda PVC-S. Ej: ramal san de Cobre rígido -> ['2"', '3"', '4"', '6"']. */
export function diamListForRamal(ramal: {
  net?: string;
  material?: string;
}): Array<{ n: string; id?: number }> {
  const matShort = ramal.material || (ramal.net === 'san' ? 'PVC-S' : '');
  return (ramal.net === 'san' && DIAM_BY_MAT['PVC-S']) || DIAM_BY_MAT[matShort] || [];
}

/** Ramal mínimo para decidir el accesorio del extremo: red, diámetro, trazo y ocupación. Ej: RS1 san (Sanitaria) de 3" con aparatoFin libre admite codo90rm en el fin. */
export interface RamalAccesorioRef {
  net: string;
  diametro?: string;
  material?: string;
  pts: number[][];
  _tribReversed?: boolean;
  accesorioInicio?: string;
  accesorioFin?: string;
  aparatoInicio?: string;
  aparatoFin?: string;
}

/** Resultado de decidir un accesorio: campos a escribir (con redirect de sifón resuelto) o alerta. Ej: sifón en el fin -> updates sobre accesorioInicio. */
export type DecisionAccesorio =
  | {
      ok: true;
      updates: Record<string, unknown>;
      useFieldAcc: 'accesorioInicio' | 'accesorioFin';
      useFieldDiam: 'diametroInicio' | 'diametroFin';
      useIsStart: boolean;
      oldVal: string;
    }
  | { ok: false; alert: { title: string; message: string } };

/** Decide el accesorio de un extremo en orden fijo: aparato -> bajante en el punto -> codo reventilado -> polaridad -> sifón/llave; no escribe nada. Ej: codoReventilado con diámetro 2" -> alerta de diámetro sin tocar el ramal. */
export function decideAccessoryChange(input: {
  val: string;
  ramal: RamalAccesorioRef;
  liveRamal?: { pts: number[][]; _tribReversed?: boolean; net?: string } | null;
  ep: { idx: number; x: number; y: number };
  bajantes: Array<{ id: string; code?: string; tipo?: string; net?: string; x: number; y: number }>;
  hasVentTeeAtPoint: boolean;
  polarityEnabled: boolean;
}): DecisionAccesorio {
  const { val, ramal, liveRamal, ep, bajantes, hasVentTeeAtPoint, polarityEnabled } = input;
  const isStart = ep.idx === 0;
  const fieldAcc: 'accesorioInicio' | 'accesorioFin' = isStart ? 'accesorioInicio' : 'accesorioFin';
  const fieldDiam: 'diametroInicio' | 'diametroFin' = isStart ? 'diametroInicio' : 'diametroFin';
  const fieldApp: 'aparatoInicio' | 'aparatoFin' = isStart ? 'aparatoInicio' : 'aparatoFin';

  if (val) {
    if (ramal[fieldApp]) {
      return {
        ok: false,
        alert: {
          title: 'Aparato existente',
          message: 'Este extremo ya tiene un aparato. Elimínalo antes de asignar un accesorio.',
        },
      };
    }
    const existingBm = (bajantes || []).find(
      (b) => Math.abs(b.x - ep.x) < 0.5 && Math.abs(b.y - ep.y) < 0.5 && b.net === ramal.net,
    );
    if (existingBm) {
      return {
        ok: false,
        alert: {
          title: 'Elemento existente',
          message: `Ya existe un ${existingBm.tipo} (${existingBm.code || existingBm.id}) en este extremo. Elimínalo antes de asignar un accesorio.`,
        },
      };
    }
    if (
      val === 'codoReventilado' &&
      (diamPulgFromLabel(ramal.diametro || '') < 3 || diamPulgFromLabel(ramal.diametro || '') > 4)
    ) {
      return {
        ok: false,
        alert: {
          title: 'Diámetro no permitido',
          message:
            'La tubería principal sanitaria con codo reventilado solo admite diámetro de 3" o 4".',
        },
      };
    }
    // Ítem 2 (reventilado): el codo reventilado NO puede recibir flujo — si el flujo del ramal sanitario termina en el extremo
    // (lo recibe), bloquear. Solo es válido en el extremo DESDE donde fluye el ramal (junto al sifón del aparato).
    if (val === 'codoReventilado' && ramal.net === 'san') {
      const epPt: number[] = [ep.x, ep.y];
      if (flowEndsAt(ramal, epPt, 0.5)) {
        return {
          ok: false,
          alert: {
            title: 'Codo reventilado no puede recibir flujo',
            message:
              'El codo reventilado debe colocarse en el extremo DESDE donde fluye el ramal sanitario. Invierte la dirección del ramal.',
          },
        };
      }
    }
    // Ítems 4/5 (polaridad sube/baja) en extremo: sube solo ENTREGA
    // (cola de la flecha al extremo — flujo SALE de ahí); baja solo
    // RECIBE (cabeza de la flecha al extremo — flujo LLEGA ahí). Se
    // valida contra el ramal VIVO del engine (el snapshot puede estar stale si el flujo cambió tras abrir el menú).
    if (
      polarityEnabled &&
      (val === 'codoSube' || val === 'codoBaja' || val === 'codo90rmSube' || val === 'codo90rmBaja')
    ) {
      const target = liveRamal || ramal;
      if (!hasVentTeeAtPoint && !codoPolarityOk(target, [ep.x, ep.y], val, 0.5)) {
        const isSube = val === 'codoSube' || val === 'codo90rmSube';
        return {
          ok: false,
          alert: {
            title: 'Polaridad de codo incorrecta',
            message: isSube
              ? 'El codo 90° sube solo puede entregar flujo: la cola de la flecha debe apuntar al extremo (el flujo sale de ahí hacia el codo).'
              : 'El codo 90° baja solo puede recibir flujo: la cabeza de la flecha debe apuntar al extremo (el flujo llega ahí desde el codo).',
          },
        };
      }
    }
    // Si este extremo ya tiene un accesorio distinto, se reemplaza
    // directamente por la nueva selección en lugar de bloquear con alerta.
  }

  const accessoryVal = val as string;
  // Sifón redirect: si el usuario lo pone en el extremo que RECIBE
  // flujo (!isStart), redirigir automáticamente al extremo libre.
  let useFieldAcc = fieldAcc;
  let useFieldDiam = fieldDiam;
  let useIsStart = isStart;
  if (accessoryVal === 'sifon' && ramal.net === 'san' && !isStart) {
    const otherAcc = ramal.accesorioInicio || '';
    const otherApp = ramal.aparatoInicio || '';
    if (!otherAcc && !otherApp) {
      useFieldAcc = 'accesorioInicio';
      useFieldDiam = 'diametroInicio';
      useIsStart = true;
    } else {
      return {
        ok: false,
        alert: {
          title: 'Revisar ubicación del sifón',
          message: 'El sifón no puede recibir flujo y el extremo opuesto ya está ocupado.',
        },
      };
    }
  }
  if ((accessoryVal === 'llaveTerminal' || accessoryVal === 'teeLlaveTerminal') && useIsStart) {
    return {
      ok: false,
      alert: {
        title: 'Revisar ubicación llave terminal',
        message: 'La llave terminal debe recibir el flujo.',
      },
    };
  }
  const oldVal = ramal[useFieldAcc] || '';
  const updates: Record<string, unknown> = { [useFieldAcc]: val };
  // El accesorio hereda el diámetro del ramal como valor por defecto:
  // si el ramal ya tiene diámetro asignado, el accesorio nuevo nace
  // con ese mismo diámetro (resuelto al valor canónico del selector);
  // si no, queda "Ninguno".
  if (val && !oldVal) {
    const aDiamList = diamListForRamal(ramal);
    updates[useFieldDiam] = matchDiamOption(aDiamList, ramal.diametro);
  }
  // Sifón desde el EXTREMO = mismo comportamiento que desde el
  // cuerpo (orig. usuario): suma el aparato 'sif' y auto-asigna el
  // diámetro del ramal si está vacío.
  if (val === 'sifon' && ramal.net === 'san' && !ramal.diametro) {
    updates.diametro = '2"';
  }
  return { ok: true, updates, useFieldAcc, useFieldDiam, useIsStart, oldVal };
}
