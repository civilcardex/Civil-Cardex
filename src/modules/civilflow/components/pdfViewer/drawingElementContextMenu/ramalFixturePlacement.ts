/** Busca sitio para el aparato sin sobrescribir otro. Ej: si los dos extremos están ocupados, debe conservar los aparatos existentes. */
import { DIAM_BY_MAT } from '../../../constants';
import { matchDiamOption } from '../../../utils/diamOptionMatch.ts';
import { sanDiamAllowedForApparatus } from '../../../utils/sanitaryDiamCompat.ts';
import { diamPulgFromLabel } from '../../../utils/diamInchesFromLabel.ts';
import { flowTailEnd } from './ramalMenuHelpers.ts';

/** Extremo elegido para el aparato o bloqueo por ambos ocupados. Ej: inicio bloqueado y fin libre → nearStart false. */
export type DecisionExtremoFixture =
  { kind: 'ok'; nearStart: boolean } | { kind: 'blocked'; reason: 'ambos-ocupados' };

/** Decide el extremo del aparato: el libre manda; con ambos libres, san (Sanitaria)/ll (Lluvias) van a la cola del flujo y el resto, a la proximidad. Ej: clic lejos pero cola en inicio → inicio en san. */
export function decidirExtremoFixture({
  blocked0,
  blocked1,
  fStart,
  fEnd,
  endsAtStart,
  endsAtEnd,
  usarColaFlujo = true,
}: {
  blocked0: boolean;
  blocked1: boolean;
  fStart: number;
  fEnd: number;
  endsAtStart: boolean;
  endsAtEnd: boolean;
  /** Solo san (Sanitaria)/ll (Lluvias) miran la cola del flujo; presión (af (Agua Fria)/ac (Agua Caliente)/gas (Gas)) decide por proximidad. Ej: presión con cola en fin y clic en inicio → inicio. */
  usarColaFlujo?: boolean;
}): DecisionExtremoFixture {
  if (blocked0 && blocked1) return { kind: 'blocked', reason: 'ambos-ocupados' };
  if (blocked0 !== blocked1) return { kind: 'ok', nearStart: blocked1 };
  if (usarColaFlujo) {
    const tail = flowTailEnd(endsAtStart, endsAtEnd);
    return { kind: 'ok', nearStart: tail === -1 ? fStart <= fEnd : tail === 0 };
  }
  return { kind: 'ok', nearStart: fStart <= fEnd };
}

/** Ramal mínimo para vaciar o asignar aparatos san (Sanitaria). Ej: aparatoInicio 'lvm' con sifón en inicio. */
export interface RamalPlacementLike {
  diametro?: string;
  diametroInicio?: string;
  diametroFin?: string;
  accesorioInicio?: string;
  accesorioFin?: string;
  aparatoInicio?: string | null;
  aparatoFin?: string | null;
}

/** Vacía la asignación san (Sanitaria) con '' (no null). Ej: sifón en inicio → limpia accesorio y diámetro de inicio y cuenta 0 codos. */
export function prepararVaciadoSan(fresh: RamalPlacementLike): {
  updates: Record<string, unknown>;
  codosBorrados: number;
} {
  const updates: Record<string, unknown> = {};
  let codosBorrados = 0;
  for (const [f, dF] of [
    ['accesorioInicio', 'diametroInicio'],
    ['accesorioFin', 'diametroFin'],
  ] as const) {
    const v = fresh[f];
    if (v === 'sifon' || v === 'codo90rmSube') {
      updates[f] = '';
      updates[dF] = '';
      if (v === 'codo90rmSube') codosBorrados++;
    }
  }
  if (fresh.aparatoInicio) updates.aparatoInicio = '';
  if (fresh.aparatoFin) updates.aparatoFin = '';
  return { updates, codosBorrados };
}

/** Vacía la asignación de presión (af (Agua Fria)/ac (Agua Caliente)/gas (Gas)) con null, a diferencia de san (Sanitaria) que usa ''. Ej: aparatoFin 'duc' → { aparatoFin: null }. */
export function prepararVaciadoPresion(fresh: RamalPlacementLike): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  if (fresh.aparatoInicio) updates.aparatoInicio = null;
  if (fresh.aparatoFin) updates.aparatoFin = null;
  return updates;
}

/** Asignación san (Sanitaria) preparada: glifo del extremo, limpieza del opuesto y diámetro de ramal. Ej: inodoro en ramal de 2" pide diamRamal 4". */
export interface PreparacionAsignacionSan {
  accType: string;
  updates: Record<string, unknown>;
  /** Diámetro a forzar en el ramal antes del glifo, o null si no hay que tocarlo. Ej: otro aparato sin diámetro → '2"'. */
  diamRamal: string | null;
}

/** Prepara el aparato san (Sanitaria): sifón o codo, extremo opuesto libre si era suyo y diámetros por regla. Ej: 'sif' deja accType 'sifon' con 2" en su extremo. */
export function prepararAsignacionSan({
  val,
  fresh,
  prevAparato,
  nearStart,
}: {
  val: string;
  fresh: RamalPlacementLike;
  prevAparato: string | null;
  /** Extremo elegido por decidirExtremoFixture. Ej: true escribe en accesorioInicio y limpia accesorioFin si era del aparato anterior. */
  nearStart: boolean;
}): PreparacionAsignacionSan {
  // Ítem 6/7/8: regla central (inodoro → 4" mínimo; otros → relleno 2" si vacío) + switch
  const isInodoro = val === 'san';
  let diamRamal: string | null = null;
  if (isInodoro) {
    // ponytail: inodoro must be >=4" even when ramal has NO diameter (0 returns "allowed")
    const curDiamPulg = fresh.diametro ? diamPulgFromLabel(fresh.diametro) : 0;
    if (curDiamPulg < 4 || !sanDiamAllowedForApparatus(curDiamPulg, 'san')) {
      diamRamal = '4"';
    }
  } else {
    // Otros aparatos: si venimos de inodoro (prev 4") o sin diam, ajustar a 2"
    const shouldSet2 = !fresh.diametro || prevAparato === 'san';
    if (shouldSet2) diamRamal = '2"';
  }
  // Sifón (aparato 'sif') dibuja el glifo sifón, no codo 90°; conteo sigue sumando codo90.
  const isSif = val === 'sif';
  const accType = isSif ? 'sifon' : 'codo90rmSube';
  const fieldAcc: 'accesorioInicio' | 'accesorioFin' = nearStart
    ? 'accesorioInicio'
    : 'accesorioFin';
  // UN SOLO aparato por ramal (orig. usuario): el nuevo REEMPLAZA al anterior —
  // el glifo viejo del extremo opuesto se libera junto con la escritura.
  const otherAcc: 'accesorioInicio' | 'accesorioFin' =
    fieldAcc === 'accesorioInicio' ? 'accesorioFin' : 'accesorioInicio';
  const otherDiamF = otherAcc === 'accesorioInicio' ? 'diametroInicio' : 'diametroFin';
  const otherVal = String(fresh[otherAcc] || '');
  const updates: Record<string, unknown> = { [fieldAcc]: accType };
  if (otherVal === 'sifon' || otherVal === 'codo90rmSube') {
    updates[otherAcc] = '';
    updates[otherDiamF] = '';
  }
  const diamListSan = DIAM_BY_MAT['PVC-S'] || [];
  // H-01: el extremo ordinario sigue al diámetro que el ramal tendrá tras la
  // escritura (diamRamal ?? actual), no al anterior — igual que HEAD, que leía
  // el objeto vivo ya escrito. Sifón e inodoro conservan su regla propia.
  // sifón: siempre 2" (fix bug 3" arbitrario)
  const diamBaseOrdinario = diamRamal ?? fresh.diametro;
  const diamValRaw = isInodoro
    ? '4"'
    : isSif
      ? '2"'
      : diamBaseOrdinario
        ? matchDiamOption(diamListSan, diamBaseOrdinario)
        : '2"';
  const diamVal = matchDiamOption(diamListSan, diamValRaw);
  if (diamVal) updates[nearStart ? 'diametroInicio' : 'diametroFin'] = diamVal;
  return { accType, updates, diamRamal };
}

/** Ajusta el parche del extremo al diámetro que el motor dejó tras validarla. Ej: reducción a 2" rechazada por un alimentador de 4" → el extremo ordinario queda en 4" (el diámetro efectivo manda). */
export function ajustarExtremoTrasDiametroEfectivo({
  prep,
  val,
  nearStart,
  diamEfectivo,
}: {
  prep: PreparacionAsignacionSan;
  val: string;
  nearStart: boolean;
  /** Diámetro del ramal leído del objeto vivo tras intentar escribir prep.diamRamal. Ej: '4"' si el motor rechazó el '2"'. */
  diamEfectivo: string | null | undefined;
}): { updates: Record<string, unknown>; diamRamalEfectivo: string | null } {
  // Sin escritura de ramal, o escritura aceptada: el parche ya es el correcto.
  if (!prep.diamRamal || !diamEfectivo || diamEfectivo === prep.diamRamal) {
    return { updates: prep.updates, diamRamalEfectivo: prep.diamRamal };
  }
  // Rechazo: el estado local del ramal muestra el diámetro efectivo, no el intentado.
  const updates = { ...prep.updates };
  // Sifón e inodoro conservan su diámetro propio (2" / 4"); solo el ordinario sigue al efectivo.
  if (val !== 'san' && val !== 'sif') {
    const diamListSan = DIAM_BY_MAT['PVC-S'] || [];
    const endField = nearStart ? 'diametroInicio' : 'diametroFin';
    const matched = matchDiamOption(diamListSan, diamEfectivo);
    if (matched) updates[endField] = matched;
    else delete updates[endField];
  }
  return { updates, diamRamalEfectivo: diamEfectivo };
}
