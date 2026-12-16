import { writeBajantePropToDrawing } from './writeDiameterToDrawing.ts';
import { aplicarEnDocDePlan } from './writePlanDoc.ts';
import type { SyncPlanInput } from './drawingSync.ts';
import type { IPlanoEngineCore } from '../lib/PlanoEngine/PlanoState.ts';
import { bajanteLocalDe } from './bajanteLocal.ts';
import {
  decideBajantePointerCleanup,
  pointerStillBelongsToLink,
} from './bajanteAssociationClearDecision.ts';
import { readBajanteLink } from './bajanteAssoc/index.ts';

/** Anula un puntero de asociación (origenId / descargaEnId) del doc del piso SOLO si al
 *  momento de escribir sigue apuntando a ESTE enlace (`esperado`): si el piso está abierto
 *  se toca su estado VIVO (nunca se pisa lo dibujado hace un momento); si está cerrado, se
 *  lee del storage y se escribe. Ej: reasociado a otro piso → su puntero nuevo queda. */
export function limpiarPunteroEnStorage(
  eng: IPlanoEngineCore | null,
  planId: string,
  bajanteId: string,
  prop: 'origenId' | 'descargaEnId',
  esperado: string,
): void {
  try {
    aplicarEnDocDePlan(eng, planId, (doc) => {
      const b = (doc.bajantes || []).find((x) => (x as { id?: string }).id === bajanteId) as
        Record<string, unknown> | undefined;
      if (!b || !pointerStillBelongsToLink(b[prop] as string | null, esperado)) return;
      b[prop] = null;
    });
  } catch {
    /* best-effort: la desasociación sigue valiendo en el motor */
  }
}

/** Retira los punteros recíprocos de ESTE enlace: decide desde la foto actual y re-comprueba
 *  la identidad justo antes de cada escritura (un enlace nuevo posterior no se borra). */
export function retirarPunterosReciprocos(
  eng: IPlanoEngineCore,
  sourcePlanId: string,
  sourceBajanteId: string,
  targetPlanId: string,
  targetBajanteId: string,
  sourceNet: string,
  decision: { punteroOrigenEsperado: string; punteroDescargaEsperado: string },
  plans: SyncPlanInput[],
): void {
  // Punteros: solo se anulan si aún apuntan a ESTE enlace (un puntero a otro enlace es de
  // otro par y no se toca — p. ej. el origenId de una cadena de 3 pisos). La foto se decide
  // aquí, pero la identidad se RECOMPRUEBA justo antes de cada escritura: una reasociación
  // posterior a la decisión no se borra (copia atrasada ≠ enlace nuevo).
  const punteros = decideBajantePointerCleanup({
    origenEsperado: decision.punteroOrigenEsperado,
    descargaEsperada: decision.punteroDescargaEsperado,
    fuente: readBajanteLink(eng, sourcePlanId, sourceBajanteId),
    destino: readBajanteLink(eng, targetPlanId, targetBajanteId),
  });
  if (
    punteros.limpiarOrigenDestino &&
    pointerStillBelongsToLink(
      readBajanteLink(eng, targetPlanId, targetBajanteId).origenId,
      punteros.origenEsperado,
    )
  ) {
    writeBajantePropToDrawing(
      `${targetBajanteId}-${targetPlanId}`,
      sourceNet,
      'origenId',
      null,
      plans,
    );
  }
  if (
    punteros.limpiarDescargaFuente &&
    pointerStillBelongsToLink(
      readBajanteLink(eng, sourcePlanId, sourceBajanteId).descargaEnId,
      punteros.descargaEsperada,
    )
  ) {
    writeBajantePropToDrawing(
      `${sourceBajanteId}-${sourcePlanId}`,
      sourceNet,
      'descargaEnId',
      null,
      plans,
    );
  }
  // Los punteros también directo al storage de cada piso: `writeBajantePropToDrawing` solo
  // recorre los planes CONFIRMADOS que le pasan, y desde el motor no hay lista de planes —
  // sin esta pasada el origenId del piso vecino sobrevivía y el desplegable de origen seguía
  // apuntando a un enlace ya deshecho (orig. usuario: al borrar el fantasma, "sin origen").
  // El mutador re-comprueba la identidad al escribir: solo limpia ESTE enlace.
  limpiarPunteroEnStorage(eng, targetPlanId, targetBajanteId, 'origenId', punteros.origenEsperado);
  limpiarPunteroEnStorage(
    eng,
    sourcePlanId,
    sourceBajanteId,
    'descargaEnId',
    punteros.descargaEsperada,
  );
}

/** Anula en el motor vivo los punteros que siguen apuntando a ESTE enlace. */
export function retirarPunterosEnMotorVivo(
  eng: IPlanoEngineCore,
  loadedPlanId: string,
  sourcePlanId: string,
  sourceBajanteId: string,
  targetPlanId: string,
  targetBajanteId: string,
  reverseValue: string,
): void {
  if (loadedPlanId === targetPlanId) {
    const t = bajanteLocalDe(eng, targetBajanteId);
    if (t && pointerStillBelongsToLink(t.origenId, reverseValue))
      eng.updateElementById(t.id, { origenId: null });
  }
  if (loadedPlanId === sourcePlanId) {
    const s = bajanteLocalDe(eng, sourceBajanteId);
    if (s && pointerStillBelongsToLink(s.descargaEnId, `${targetPlanId}|${targetBajanteId}`))
      eng.updateElementById(s.id, { descargaEnId: null });
  }
}
