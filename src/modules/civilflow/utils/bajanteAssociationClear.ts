import { splitPtr } from './keys.ts';
import { bajanteDePisoEn, bajanteLocalDe } from './bajanteLocal.ts';
import { pisoLbl } from '../constants';
import { aplicarEnDocDePlan } from './writePlanDoc.ts';
import { writeSanDrawingSync, writeHydroDrawingSync } from './drawingSync.ts';
import type { SyncPlanInput } from './drawingSync.ts';
import type { IPlanoEngineCore } from '../lib/PlanoEngine/PlanoState.ts';
import {
  removeCrossFloorGhost,
  removeCrossFloorLdesvioRamal,
} from './associateBajanteAcrossFloors';
import { locateBajanteClearLink } from './bajanteAssociationClearDecision.ts';
import { retirarPunterosReciprocos, retirarPunterosEnMotorVivo } from './bajanteLinkCleanup.ts';
import { retirarAnilloDelEnlace, limpiarDesplazamientosDelAnillo } from './displacementCleanup.ts';
import { loadFromStorage, saveToStorage, saveTrazosToDB } from '../services/storageService.ts';
import { APARATOS_PROPIO_KEY } from '../constants/storage-keys.ts';
import {
  TRAZOS_PREFIX,
  APARATOS_BY_TRAMO_KEY,
  HYDRO_DATA_STORAGE_KEY,
} from '../constants/storage-keys.ts';
import {
  resolveLinkRoles,
  estamparAsocsClearedTs,
  desasociarLdesvioDeBajante,
  GEO_TOL_BAJANTE,
} from './bajanteAssoc/index.ts';
import type { InheritPoolRamal, InheritPoolBajante } from './bajanteAssoc/index.ts';
import { emitAparatosClear, emitSanSync, EV_STORAGE } from './fixtureEvents.ts';

/** Deshace la asociación ENTRE PISOS: anula los dos punteros (origenId/descargaEnId), borra fantasma XFG, LDesvio y anillo de desplazamientos, y limpia los libros de herencia del piso destino. */
export function clearBajanteAssociation(
  eng: IPlanoEngineCore,
  sourcePlanId: string,
  sourceBajanteId: string,
  sourceNet: string,
  oldLinkValue: string,
  plans: SyncPlanInput[],
): void {
  const [targetPlanId, targetBajanteId] = splitPtr(oldLinkValue, '');
  if (!targetPlanId || !targetBajanteId) return;
  const loadedPlanId = String(eng._loadedPlanId ?? '');
  const reverseValue = `${sourcePlanId}|${sourceBajanteId}`;
  // Etiqueta del piso dueño de un doc: los docs arrastran la PROYECCIÓN del piso vecino con el
  // MISMO id de bajante; leer/escribir su libro por `find` plano tocaba la copia equivocada.
  const lblDePlan = (pid: string): string => {
    const n = plans.find((p) => String(p.id) === String(pid))?.nivel;
    return n != null && Number.isFinite(Number(n)) ? pisoLbl(Number(n)) : '';
  };

  // LD/ghost/anillo de ESTE enlace y nada más: el LD es LD_<upperId> en el piso inferior
  // (nuevo) o en el superior (legado sin migrar — mismo id, otro piso).
  const roles = resolveLinkRoles(
    sourcePlanId,
    sourceBajanteId,
    targetPlanId,
    targetBajanteId,
    plans,
  );
  // Localización pura (sin escribir): los roles NO se re-derivan aquí — `resolveLinkRoles`
  // ya preguntó primero al fantasma guardado; la decisión solo enumera qué limpiar.
  const decision = locateBajanteClearLink({
    sourcePlanId,
    sourceBajanteId,
    targetPlanId,
    targetBajanteId,
    sourceNet,
    roles,
  });
  const exactLd = decision.exactLd;
  if (roles && exactLd) {
    for (const retiro of decision.retirosLd) {
      removeCrossFloorLdesvioRamal(retiro.planId, retiro.sourceBajanteId);
    }
    for (const retiro of decision.retirosGhost) {
      removeCrossFloorGhost(retiro.targetPlanId, retiro.sourcePlanId, retiro.sourceBajanteId);
    }
    // El LD era un RAMAL ASOCIADO del elemento destino (registro real): al morir el enlace,
    // sale también de sus listas — si se queda, los espejos le escriben la carga del bajante
    // y aparece una clave fantasma de UDs (orig. usuario).
    if (decision.desasociarLd) {
      desasociarLdesvioDeBajante({ ...decision.desasociarLd, eng });
    }
    if (loadedPlanId === roles.lowerPlanId) {
      const vivo = bajanteLocalDe(eng, roles.lowerId) as
        (Record<string, unknown> & { id: string }) | undefined;
      if (vivo) {
        const recibe = ((vivo.recibeDeIds as string[] | undefined) || []).filter(
          (id) => id !== exactLd,
        );
        const manual = ((vivo.asocManual as string[] | undefined) || []).filter(
          (id) => id !== exactLd,
        );
        eng.updateElementById(vivo.id, { recibeDeIds: recibe, asocManual: manual });
      }
    }
    retirarAnilloDelEnlace(eng, roles, exactLd);
  } else {
    // Último recurso (sin ghost ni npts): barrido amplio legacy, en el orden de siempre.
    for (const retiro of decision.retirosGhost) {
      removeCrossFloorGhost(retiro.targetPlanId, retiro.sourcePlanId, retiro.sourceBajanteId);
    }
    for (const retiro of decision.retirosLd) {
      removeCrossFloorLdesvioRamal(retiro.planId, retiro.sourceBajanteId);
    }
  }
  retirarPunterosReciprocos(
    eng,
    sourcePlanId,
    sourceBajanteId,
    targetPlanId,
    targetBajanteId,
    sourceNet,
    decision,
    plans,
  );

  // Fantasma en el motor vivo: el piso abierto lo renderiza (punteada + cuarto de círculo)
  // aunque el storage ya se limpió — antes solo se filtraba si el cargado era el TARGET, y
  // desasociar desde el superior (SOURCE) dejaba el fantasma pintado (orig. usuario).
  // Filtro por enlace exacto, sin importar qué lado está cargado.
  if (decision.fantasmaMotorExacto) {
    const fm = decision.fantasmaMotorExacto;
    eng.crossFloorGhosts = eng.crossFloorGhosts.filter(
      (g) => !(g.sourcePlanId === fm.sourcePlanId && g.sourceBajanteId === fm.sourceBajanteId),
    );
  } else {
    eng.crossFloorGhosts = eng.crossFloorGhosts.filter(
      (g) =>
        !decision.fantasmasMotorAmplios.some(
          (p) => g.sourcePlanId === p.sourcePlanId && g.sourceBajanteId === p.sourceBajanteId,
        ),
    );
  }
  retirarPunterosEnMotorVivo(
    eng,
    loadedPlanId,
    sourcePlanId,
    sourceBajanteId,
    targetPlanId,
    targetBajanteId,
    reverseValue,
  );
  // El Ldesvio (ramal autogenerado) de ESTE enlace se borra del motor vivo por id exacto —
  // el filtro amplio por ambos ids borraba el LD de un enlace cruzado en el mismo piso.
  if (exactLd) eng.ramales = eng.ramales.filter((r) => r.id !== exactLd);
  limpiarDesplazamientosDelAnillo(eng, loadedPlanId, exactLd, decision);

  // Revertir la herencia de UC/UD (orig. usuario): al asociar se SUMÓ el agregado del bajante
  // superior a los ramales del inferior (y a su Ldesvio + ucAcum). Al desasociar se RESTA esa
  // misma porción, se borra la clave del Ldesvio, se resetea ucAcum y se refrescan los paneles
  // en vivo (eventos storage/aparatos-clear).
  try {
    // 1) Reversión EXACTA por libro de herencia (orig. usuario): `ucAplicado` en el bajante
    //    destino registra lo que la asociación SUMÓ por clave — al desasociar se resta eso
    //    (piso a 0), preservando asignaciones manuales posteriores; la clave del Ldesvio se
    //    borra, ucAcum vuelve a 0 y se refresca en vivo.
    const tgtTrazosSnap = loadFromStorage<{
      bajantes?: Array<{
        id: string;
        ucAcum?: number;
        ucAplicado?: Record<string, Record<string, number>>;
        ucAplicadoHidro?: Record<string, Record<string, number>>;
      }>;
    } | null>(TRAZOS_PREFIX + targetPlanId, null);
    const tb = bajanteDePisoEn(tgtTrazosSnap?.bajantes, targetBajanteId, lblDePlan(targetPlanId));
    // El motor VIVO manda sobre el storage cuando el piso destino es el cargado: el autosave
    // puede llevar hasta 1.5 s de retraso y un libro recién escrito solo existe en memoria.
    const liveTb = loadedPlanId === targetPlanId ? bajanteLocalDe(eng, targetBajanteId) : undefined;
    const aplicado =
      liveTb?.ucAplicado && Object.keys(liveTb.ucAplicado).length
        ? liveTb.ucAplicado
        : tb?.ucAplicado;
    const aplicadoHidro =
      liveTb?.ucAplicadoHidro && Object.keys(liveTb.ucAplicadoHidro).length
        ? liveTb.ucAplicadoHidro
        : tb?.ucAplicadoHidro;
    const snap = aplicado && Object.keys(aplicado).length ? aplicado : undefined;
    // Libro hidro gemelo; sin él (dibujos viejos) NO se resta nada del hidro — el fallback
    // viejo de restar el libro de APARATOS sobre el mapa de ACCESORIOS era una resta de
    // unidades mezcladas (lavamanos ≠ codos).
    const snapHidro =
      aplicadoHidro && Object.keys(aplicadoHidro).length ? aplicadoHidro : undefined;
    if (snap || snapHidro) {
      const apos = loadFromStorage<Record<string, Record<string, number>>>(
        APARATOS_BY_TRAMO_KEY,
        {},
      );
      const hydro = loadFromStorage<
        Record<string, { accesorios?: Record<string, number>; Lh?: number }>
      >(HYDRO_DATA_STORAGE_KEY, {});
      // SUELO de lo propio (foto `aparatos_propio_v1` del enlace): la resta de un libro
      // rancio jamás debe bajar la clave por debajo de lo propio del usuario — con la
      // doctrina libro-solo el disco del ramal YA no contiene herencia y restar el grupo
      // completo lo borraba todo (orig. auditoría F-1: desasociar limpiaba {lav:1} manual).
      // Sin foto (docs viejos / caso alineado antes del 1er pase) la resta es la de siempre.
      const fotoTodo =
        loadFromStorage<Record<
          string,
          {
            uc?: Record<string, Record<string, number>>;
            hidro?: Record<string, Record<string, number>>;
          }
        > | null>(APARATOS_PROPIO_KEY, {}) || {};
      // La foto del espejo va indexada por `${planoDestino}|${bajanteDestino}` (mismo enlace).
      const foto = fotoTodo[`${targetPlanId}|${targetBajanteId}`] || {};
      const propioUc = foto.uc || {};
      const propioHidro = foto.hidro || {};
      for (const [tk, applied] of Object.entries(snap || {})) {
        const cur = apos[tk];
        if (cur) {
          const propio = propioUc[tk] || {};
          for (const [k, v] of Object.entries(applied)) {
            const heredadoEnDisco = Math.max(0, (cur[k] || 0) - (propio[k] || 0));
            const nv = (cur[k] || 0) - Math.min(v as number, heredadoEnDisco);
            if (nv > 0) cur[k] = nv;
            else delete cur[k];
          }
          if (Object.keys(cur).length === 0) delete apos[tk];
        }
      }
      for (const [tk, applied] of Object.entries(snapHidro || {})) {
        const h = hydro[tk];
        if (h?.accesorios) {
          const propio = propioHidro[tk] || {};
          for (const [k, v] of Object.entries(applied)) {
            const heredadoEnDisco = Math.max(0, (h.accesorios[k] || 0) - (propio[k] || 0));
            const nv = (h.accesorios[k] || 0) - Math.min(v as number, heredadoEnDisco);
            if (nv > 0) h.accesorios[k] = nv;
            else delete h.accesorios[k];
          }
          if (Object.keys(h.accesorios).length === 0) delete h.accesorios;
        }
        // Sin accesorios ni valores queda un cascarón vacío creado por la herencia: fuera.
        if (h && !h.accesorios && !((h.Lh ?? 0) > 0)) delete hydro[tk];
      }
      if (tb) {
        tb.ucAcum = 0;
        delete tb.ucAplicado;
        delete tb.ucAplicadoHidro;
      }
      // La clave del Ldesvio es un espejo machine-written (panel de solo lectura): se borra
      // entera al desasociar. Scope EXACTO (id del upper de este enlace): el barrido amplio
      // borraba el LD de un enlace cruzado con el mismo id en otro piso.
      for (const clave of decision.clavesLdEspejo) {
        delete apos[clave];
        delete hydro[clave];
      }
      saveToStorage(APARATOS_BY_TRAMO_KEY, apos);
      saveToStorage(HYDRO_DATA_STORAGE_KEY, hydro);
      // La FOTO de lo propio de este enlace muere con él: sin este borrado la entrada de
      // `aparatos_propio_v1` quedaba para siempre y, si el set de ramales cambiaba antes de
      // una re-asociación, `propioDeClave` reaparecía el suelo stale como si fuera propio.
      delete fotoTodo[decision.fotoKey];
      saveToStorage(APARATOS_PROPIO_KEY, fotoTodo);
      // Sin snapshot del trazos destino (caché ausente, libro venía del motor vivo) no hay
      // nada que revertir en disco: escribir null fabricaba una caché muerta y el push vacío
      // a BD borraba el piso. Solo se re-escribe un documento existente.
      if (tgtTrazosSnap && String(loadedPlanId ?? '') !== String(targetPlanId)) {
        // Si el plano destino está ABIERTO, el motor es la verdad (y su autosave persiste):
        // reescribir el snapshot (un doc VIEJO) encima machacaría lo dibujado después.
        (tgtTrazosSnap as { ts?: number }).ts = Date.now();
        saveToStorage(TRAZOS_PREFIX + targetPlanId, tgtTrazosSnap);
        saveTrazosToDB(targetPlanId, tgtTrazosSnap);
      }
      try {
        writeSanDrawingSync(plans);
        writeHydroDrawingSync(plans);
      } catch {
        /* sync best-effort */
      }
      if (loadedPlanId === targetPlanId) {
        const t = bajanteLocalDe(eng, targetBajanteId);
        if (t)
          eng.updateElementById(t.id, {
            ucAcum: 0,
            ucAplicado: undefined,
            ucAplicadoHidro: undefined,
          });
      }
      emitAparatosClear();
      emitSanSync();
      window.dispatchEvent(new Event(EV_STORAGE));
      eng._markDirty?.();
      eng.render?.();
      return;
    }
    // Sin libro (dibujos viejos / otro dispositivo): la reversión exacta sale de la propia
    // clave LD — el espejo machine-written registra justo lo heredado. Solo sin LD se
    // recomputa en directo (mejor esfuerzo, sin topes).
    const apos = loadFromStorage<Record<string, Record<string, number>>>(APARATOS_BY_TRAMO_KEY, {});
    const hydro = loadFromStorage<
      Record<string, { accesorios?: Record<string, number>; Lh?: number }>
    >(HYDRO_DATA_STORAGE_KEY, {});
    const ldKeyExact = decision.claveLdExacta;
    const ldAgg: Record<string, number> = (ldKeyExact && apos[ldKeyExact]) || {};
    const ldHydro: Record<string, number> = (ldKeyExact && hydro[ldKeyExact]?.accesorios) || {};
    const agg: Record<string, number> = { ...ldAgg };
    const hydroAgg: Record<string, number> = { ...ldHydro };
    if (!Object.keys(agg).length && !Object.keys(hydroAgg).length) {
      // Enlace alineado viejo (sin LD): recomputar directo del lado source, sin cierre
      // transitivo (espeja lo que el apply viejo sumó) y sin topes.
      const srcRaw = loadFromStorage<{
        bajantes?: InheritPoolBajante[];
        ramales?: InheritPoolRamal[];
      } | null>(TRAZOS_PREFIX + sourcePlanId, null);
      const liveSrcBaj =
        loadedPlanId === sourcePlanId ? bajanteLocalDe(eng, sourceBajanteId) : undefined;
      const srcBaj =
        liveSrcBaj ?? bajanteDePisoEn(srcRaw?.bajantes, sourceBajanteId, lblDePlan(sourcePlanId));
      const byId = new Map((srcRaw?.ramales || []).map((r) => [r.id, r]));
      for (const rid of srcBaj?.recibeDeIds || []) {
        const sk = `${sourceNet}_${rid}_${sourcePlanId}`;
        for (const [k, v] of Object.entries(apos[sk] || {})) agg[k] = (agg[k] || 0) + (v as number);
        const fx = byId.get(rid)?.fixtures;
        if (!apos[sk] && fx)
          for (const [k, v] of Object.entries(fx)) agg[k] = (agg[k] || 0) + (v as number);
        for (const [k, v] of Object.entries(hydro[sk]?.accesorios || {}))
          hydroAgg[k] = (hydroAgg[k] || 0) + (v as number);
      }
    }
    // Clave del Ldesvio: se borra entera (el conector desaparece con la desasociación).
    if (ldKeyExact) {
      delete apos[ldKeyExact];
      delete hydro[ldKeyExact];
    } else {
      delete apos[decision.claveLdLegada];
      delete hydro[decision.claveLdLegada];
    }
    // Ramales del destino: restar el agregado heredado (piso a 0, sin claves vacías). Sin
    // listas (dibujos viejos): respaldo geométrico por extremo, no toda la red (eso restaba
    // UDs ajenas al bajante).
    const tgtRaw = loadFromStorage<{
      bajantes?: (InheritPoolBajante & { x?: number; y?: number })[];
      ramales?: (InheritPoolRamal & { net: string })[];
    } | null>(TRAZOS_PREFIX + targetPlanId, null);
    const tgtBaj = bajanteDePisoEn(tgtRaw?.bajantes, targetBajanteId, lblDePlan(targetPlanId));
    const liveTgtBaj =
      loadedPlanId === targetPlanId ? bajanteLocalDe(eng, targetBajanteId) : undefined;
    const effTgtBaj = liveTgtBaj ?? tgtBaj;
    const tgtRamalIds = [...(effTgtBaj?.recibeDeIds || []), ...(effTgtBaj?.alimentaIds || [])];
    if (tgtRamalIds.length === 0 && tgtRaw?.ramales?.length) {
      const bx = liveTgtBaj?.x ?? tgtBaj?.x;
      const by = liveTgtBaj?.y ?? tgtBaj?.y;
      for (const rr of tgtRaw.ramales) {
        if (rr.net !== sourceNet || !rr.id || rr.id.startsWith('LD_')) continue;
        if (bx == null || by == null || !rr.pts || rr.pts.length < 2) continue;
        const head = rr.pts[0];
        const tail = rr.pts[rr.pts.length - 1];
        if (
          Math.hypot(head[0] - bx, head[1] - by) < GEO_TOL_BAJANTE ||
          Math.hypot(tail[0] - bx, tail[1] - by) < GEO_TOL_BAJANTE
        )
          tgtRamalIds.push(rr.id);
      }
    }
    for (const rid of tgtRamalIds) {
      const tk = `${sourceNet}_${rid}_${targetPlanId}`;
      const cur = apos[tk];
      if (cur) {
        for (const [k, v] of Object.entries(agg)) {
          const nv = Math.max(0, (cur[k] || 0) - (v as number));
          if (nv > 0) cur[k] = nv;
          else delete cur[k];
        }
        if (Object.keys(cur).length === 0) delete apos[tk];
      }
      const h = hydro[tk];
      if (h?.accesorios) {
        for (const [k, v] of Object.entries(hydroAgg)) {
          const nv = Math.max(0, (h.accesorios[k] || 0) - (v as number));
          if (nv > 0) h.accesorios[k] = nv;
          else delete h.accesorios[k];
        }
        if (Object.keys(h.accesorios).length === 0) delete h.accesorios;
      }
    }
    saveToStorage(APARATOS_BY_TRAMO_KEY, apos);
    saveToStorage(HYDRO_DATA_STORAGE_KEY, hydro);
    // ucAcum del bajante destino vuelve a 0 — escritura directa al storage del piso destino
    // (no depende del parámetro plans, que llega vacío en algunos caminos de borrado).
    aplicarEnDocDePlan(eng, targetPlanId, (doc) => {
      const tb = (doc.bajantes || []).find((x) => (x as { id?: string }).id === targetBajanteId) as
        { id: string; ucAcum?: number } | undefined;
      if (tb && tb.ucAcum) tb.ucAcum = 0;
    });
    if (loadedPlanId === targetPlanId) {
      const t = bajanteLocalDe(eng, targetBajanteId);
      if (t) eng.updateElementById(t.id, { ucAcum: 0 });
    }
    // Refresco en vivo de paneles y tablas: reescribir sync (árbol sin el enlace) + eventos.
    try {
      writeSanDrawingSync(plans);
      writeHydroDrawingSync(plans);
    } catch {
      /* sync best-effort */
    }
    emitAparatosClear();
    emitSanSync();
    window.dispatchEvent(new Event(EV_STORAGE));
    eng._markDirty?.();
    eng.render?.();
  } catch {
    /* reversión best-effort */
  }

  // Marca de desasociación en AMBOS pisos (ver estamparAsocsClearedTs): corta la
  // resurrección desde cachés stale de otros dispositivos.
  estamparAsocsClearedTs(Array.from(new Set([sourcePlanId, targetPlanId])));
}
