/**
 * Inyección de Dmuro (RCI) al motor: el motor jamás lee storage — la capa React le pasa la
 * DMR (distancia máxima de rociador a muro) del piso ACTIVO al montar, cada vez que RCI lo
 * reescribe (EV_RCI_VIVO_SAVED), al cambiar de piso (EV_PLAN_LOADED) y entre pestañas
 * (EV_STORAGE cross-tab). La DMR sale del riesgo (S máx ÷ 2), acotada por el Dmuro adoptado.
 */
import { useEffect, type MutableRefObject } from 'react';
import PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import { getActiveProyectoId, loadFromStorage } from '../../services/storageService.ts';
import { loadRciDatos } from '../../services/projectDataService.ts';
import { RCI_ESTADO_VIVO_KEY, VISOR_ACTIVE_PLAN_ID_KEY } from '../../constants/storage-keys.ts';
import { EV_STORAGE, EV_RCI_VIVO_SAVED, EV_PLAN_LOADED } from '../../utils/fixtureEvents.ts';
import { distanciaMaximaMuroRci } from '../../lib/rci/tables.ts';
import { clasificar, compute } from '../../lib/rci/index.ts';
import type { RciState } from '../../lib/rci/types.ts';
import { renumeraRociadores } from '../../lib/PlanoEngine/RCIAutoDraw.ts';

/** Forma mínima del estado RCI que se lee: espejo local y, si falta, la copia persistida. */
type EstadoRciFuente = {
  clas?: { riesgo?: string };
  pisos?: {
    rows?: Array<{
      planId?: string;
      planta?: string;
      riesgo?: string;
      S?: number | string | null;
      L?: number | string | null;
      Dmuro?: number | string | null;
      pisoTipo?: string;
    }>;
  };
  roc?: {
    S?: number | string | null;
    L?: number | string | null;
    Dmuro?: number | string | null;
  };
} | null;

/** S, riesgo y Dmuro del piso ACTIVO. La fila se busca por `planId` o por `planta` (espejos
 *  viejos traen solo una de las dos); los herederos del «Nivel tipo» toman el dato de la fila
 *  BASE de su tipo y, si no, de la global del proyecto. Ej: fila heredera con S '' → S del ★. */
function resolverDe(estado: EstadoRciFuente, currentId: number | string | null | undefined) {
  const planId =
    currentId != null ? String(currentId) : localStorage.getItem(VISOR_ACTIVE_PLAN_ID_KEY);
  const fila = planId
    ? estado?.pisos?.rows?.find(
        (r) => String(r.planId || '') === planId || String(r.planta || '') === planId,
      )
    : null;
  const celda = (campo: 'S' | 'L' | 'Dmuro'): string | number | null | undefined => {
    const propio = fila?.[campo];
    if (propio !== '' && propio != null) return propio;
    const tipo = String(fila?.pisoTipo || '').trim();
    const base = tipo
      ? (estado?.pisos?.rows || []).find(
          (r) => String(r.pisoTipo || '').trim() === tipo && r[campo] !== '' && r[campo] != null,
        )
      : undefined;
    if (base) return base[campo];
    return campo === 'S' ? estado?.roc?.S : campo === 'L' ? estado?.roc?.L : estado?.roc?.Dmuro;
  };
  const riesgo =
    fila?.riesgo ||
    (String(fila?.pisoTipo || '').trim()
      ? (estado?.pisos?.rows || []).find(
          (r) =>
            String(r.pisoTipo || '').trim() === String(fila?.pisoTipo || '').trim() && r.riesgo,
        )?.riesgo
      : undefined) ||
    estado?.clas?.riesgo ||
    '';
  const s = Number(String(celda('S') ?? '').replace(',', '.'));
  const l = Number(String(celda('L') ?? '').replace(',', '.'));
  return {
    s: Number.isFinite(s) && s > 0 ? s : null,
    l: Number.isFinite(l) && l > 0 ? l : null,
    riesgo,
    dmuro: celda('Dmuro'),
  };
}

/** Ø usado por trazo (ramales y tramos en Auto) del plano activo, desde el cálculo completo del
 *  estado: mapa trazoId (sin planId ni sufijo de sección) → dn resuelto. La red manda es la
 *  TIPOLOGÍA del piso activo (un heredero de «Nivel tipo» calcula con la red del ★, cuya
 *  planta ≠ su planId: buscar solo por planta dejaba su etiqueta en «D=auto»); las demás
 *  tipologías solo rellenan trazos sin Ø. Sin red → vacío. */
export function dnUsadoPorTrazo(
  estado: unknown,
  currentId: number | string | null | undefined,
): Map<string, string> {
  const mapa = new Map<string, string>();
  try {
    const st = estado as RciState | null;
    if (!st?.redes) return mapa;
    const planId =
      currentId != null
        ? String(currentId)
        : (localStorage.getItem(VISOR_ACTIVE_PLAN_ID_KEY) ?? '');
    const tips = clasificar(st);
    const R = compute(st, tips);
    const filaIdx = (st.pisos?.rows || []).findIndex(
      (r) => String(r.planId || '') === planId || String(r.planta || '') === planId,
    );
    const gid = filaIdx >= 0 ? tips.tipOf?.[filaIdx] : undefined;
    const gPlanta = R.edif.groups.find((gr) => String(gr.planta) === planId);
    const rds = [
      gid ? R.edif.typ[gid]?.rd : undefined,
      gPlanta ? R.edif.typ[gPlanta.id]?.rd : undefined,
      ...(planId === '' ? [R.red] : []),
      ...Object.values(R.edif.typ).map((t) => t?.rd),
    ];
    const baseDe = (id: string): string =>
      id.includes('|') ? id.slice(id.indexOf('|') + 1).replace(/#(?:s\d+[rt]|\d+)$/, '') : id;
    for (const rd of rds) {
      for (const x of rd?.rams ?? []) {
        const dn = x.res?.valid ? x.res.dn : undefined;
        if (!dn) continue;
        const base = baseDe(String(x.r.id || ''));
        if (base && !mapa.has(base)) mapa.set(base, dn);
      }
      /* Tramos (no ramales): su Ø usado es el de la primera fila de su ruta (dnUsed), el
       * mismo que muestra la tabla «Tramos del piso». Sin esto su etiqueta quedaba D=auto. */
      for (const y of rd?.tramos ?? []) {
        const dn = y.res?.rows?.[0]?.dnUsed ?? y.res?.dn;
        if (!dn || dn === 'auto') continue;
        const base = baseDe(String(y.t?.id || ''));
        if (base && !mapa.has(base)) mapa.set(base, dn);
      }
    }
  } catch {
    /* sin cálculo: la etiqueta queda sin Ø auto */
  }
  return mapa;
}

export function useDmuroRciInjection(
  engineRef: MutableRefObject<PlanoEngine | null>,
  currentId: number | string | null | undefined,
): void {
  useEffect(() => {
    // Una petición a la BD por vez: si llega otra inyección (evento), la respuesta vieja se tira.
    let secuencia = 0;

    const aplicar = (
      d: {
        s: number | null;
        l?: number | null;
        riesgo: string;
        dmuro: string | number | null | undefined;
      },
      dnMapa?: Map<string, string>,
    ): void => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.sRci = d.s;
      eng.lRci = d.l ?? null;
      eng.dmuroRci = distanciaMaximaMuroRci(d.riesgo, d.dmuro);
      /* Ø usado en Auto: estampa el resuelto del cálculo en cada trazo rci sin diámetro digitado,
       * para que la etiqueta del plano muestre el diámetro calculado («D=…»). */
      let cambioDn = false;
      for (const el of eng.ramales ?? []) {
        if (el.net !== 'rci') continue;
        const dn =
          !el.diametro || el.diametro === 'auto' ? dnMapa?.get(String(el.id || '')) : undefined;
        if (el._dnAutoUsado !== dn) {
          el._dnAutoUsado = dn;
          cambioDn = true;
        }
      }
      if (cambioDn) eng.render();
      /* Numeración ROC-N al cargar el piso (ped. usuario 2026-11-13): rociadores guardados
       * antes del consecutivo quedan con el valor pelado ('rociador') y el glifo mostraba
       * «ROC-rociador». Al cargar/inyectar se estampa el # global por piso. Idempotente. */
      if (
        (
          eng as unknown as { ramales?: Array<{ net?: string; accMed?: Record<string, string> }> }
        ).ramales?.some(
          (r) =>
            r.net === 'rci' &&
            Object.values(r.accMed || {}).some((v) => /rociador/i.test(String(v))),
        )
      ) {
        renumeraRociadores(eng as never);
        eng.render();
      }
    };

    const inyectar = (): void => {
      const pedido = ++secuencia;
      const estVivo = loadFromStorage<EstadoRciFuente>(RCI_ESTADO_VIVO_KEY, null);
      const resuelto = resolverDe(estVivo, currentId);
      aplicar(resuelto, dnUsadoPorTrazo(estVivo, currentId));
      // Sin S en el espejo (proyecto recién abierto, espejo de otro proyecto…) se lee la copia
      // persistida del proyecto activo: el visor no debe quedarse sin círculos si S existe.
      if (resuelto.s != null) return;
      const pid = String(getActiveProyectoId() ?? '');
      if (!pid) return;
      void loadRciDatos(pid)
        .then((st) => {
          if (pedido !== secuencia) return;
          // La respuesta puede llegar DESPUÉS de cambiar de piso: el guard de secuencia es
          // por instancia del effect y no cubre el remonte. Si el piso vivo ya no es el que
          // pidió, se descarta (antes estampaba S/Dmuro del piso anterior).
          const eng = engineRef.current;
          const pisoVivo = (eng as unknown as { _loadedPlanId?: unknown } | null)?._loadedPlanId;
          if (currentId != null && String(pisoVivo ?? '') !== String(currentId)) return;
          aplicar(resolverDe(st as EstadoRciFuente, currentId), dnUsadoPorTrazo(st, currentId));
        })
        .catch(() => {});
    };
    inyectar();
    window.addEventListener(EV_RCI_VIVO_SAVED, inyectar);
    window.addEventListener(EV_PLAN_LOADED, inyectar);
    window.addEventListener(EV_STORAGE, inyectar);
    return () => {
      window.removeEventListener(EV_RCI_VIVO_SAVED, inyectar);
      window.removeEventListener(EV_PLAN_LOADED, inyectar);
      window.removeEventListener(EV_STORAGE, inyectar);
    };
  }, [currentId, engineRef]);
}
