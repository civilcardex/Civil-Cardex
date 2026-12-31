// Verificaci?n RCI (Red Contra Incendio) al cerrar el dibujo: extra?da de
// closeValidation.ts (etapa 3 del programa de desmonolitizaci?n) sin cambio de
// comportamiento; closeValidation.ts re-exporta revisarRciCierre.
import { revisarApoyos, type PisoApoyos } from '../../lib/rci/checks/drawingSupports';
import { factorMPorPx } from '../../lib/PlanoEngine/planoCoords';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { pisoLbl } from '../../constants';
import { requiereSismo } from '../../constants/rciCountryStandards.ts';
import { loadFromStorage } from '../../services/storageService.ts';
import { RCI_ESTADO_VIVO_KEY } from '../../constants/storage-keys.ts';
import { leerDocDePlan } from '../../utils/readPlanDrawing';
import { distanciaMaximaMuroRci } from '../../lib/rci/tables.ts';
import { escalaDeDoc } from '../../utils/planScale.ts';
import {
  engineDeDoc,
  evaluarPisoRci,
  type IncidenciaRci,
  type MuroLike,
  type RamalRciIn,
} from './closeValidationRciFloor.ts';

/* ── Verificación RCI (Red Contra Incendio) al «Cerrar dibujo» ────────────────────────────
 * Los chequeos de muros y separaciones NO bloquean en vivo: se revisan todos juntos aquí y el
 * resultado sale como LISTA de incidencias (resumen modal), sin alertas de paso. Reglas por
 * ramal net rci tipo ramal: mínimo 0,10 m (MIN_MURO_M, NFPA 13) rociador↔muro; DMR (distancia
 * máxima direccional muro↔rociador = S máx ÷ 2, reusa chequeoMurosTrazo); S (separación entre
 * rociadores) como MÁXIMO entre vecinos y MÍNIMO entre cualquier pareja del piso; L (separación
 * entre ramales) como MÁXIMO por rociador contra el ramal paralelo más cercano de cada lado.
 * Ej: ramal con un rociador a 0,05 m del muro → [{ regla: 'Distancia mínima a muro', ... }]. */

/** Positivo finito de un valor del espejo (acepta coma decimal), o null si no trae dato válido, para que el llamante caiga a su respaldo. Ej: '4,3' → 4.3; 'abc', 0 o -1 → null. */
function numPositivo(v: unknown): number | null {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Fila del espejo «rci_estado_vivo»: S/L/riesgo/tipo por planId más los globales del proyecto; espejo que la pestaña de diseño lee sin el visor abierto. Ej: {pisos:{rows:[{planId:'P1', S:4.3}]}, roc:{S:4.3}}. */
type EstadoVivoRci = {
  clas?: { riesgo?: string };
  meta?: { pais?: unknown };
  local?: { reqSismo?: unknown; losaRestr?: unknown };
  pisos?: {
    rows?: Array<{
      planId?: unknown;
      planta?: unknown;
      npt?: unknown;
      S?: unknown;
      L?: unknown;
      Dmuro?: unknown;
      riesgo?: unknown;
      pisoTipo?: unknown;
    }>;
  };
  roc?: { S?: unknown; L?: unknown; Dmuro?: unknown };
};

function leerEstadoVivo(): EstadoVivoRci | null {
  return loadFromStorage<EstadoVivoRci | null>(RCI_ESTADO_VIVO_KEY, null);
}

function filaDeEstado(
  est: EstadoVivoRci | null,
  planId: string,
): { S?: unknown; L?: unknown; Dmuro?: unknown; riesgo?: unknown; pisoTipo?: unknown } | undefined {
  if (!est || !planId) return undefined;
  return est.pisos?.rows?.find(
    (f) => String(f.planId || '') === planId || String(f.planta || '') === planId,
  );
}

/** Valor de la celda de un campo S/L/riesgo de un piso del espejo, con herencia del «Nivel tipo»: los herederos no repiten el dato, vive en la fila base.
 *  Ej: piso heredero con S '' y base con S 4.3 → 4.3; sin dato en ninguna fila → global roc/clas.
 */
function celdaDeEstado(
  est: EstadoVivoRci | null,
  planId: string,
  campo: 'S' | 'L' | 'Dmuro' | 'riesgo',
): unknown {
  const fila = filaDeEstado(est, planId);
  const propio = fila ? fila[campo] : undefined;
  if (propio !== '' && propio !== undefined && propio !== null) return propio;
  const tipo = String(fila?.pisoTipo || '').trim();
  if (tipo) {
    const base = (est?.pisos?.rows || []).find(
      (r) =>
        String(r.pisoTipo || '').trim() === tipo &&
        r[campo] !== '' &&
        r[campo] !== undefined &&
        r[campo] !== null,
    );
    if (base) return base[campo];
  }
  if (campo === 'S') return est?.roc?.S;
  if (campo === 'L') return est?.roc?.L;
  if (campo === 'Dmuro') return est?.roc?.Dmuro;
  return est?.clas?.riesgo || '';
}

function sDeEstado(est: EstadoVivoRci | null, planId: string): number | null {
  return numPositivo(celdaDeEstado(est, planId, 'S'));
}

function lDeEstado(est: EstadoVivoRci | null, planId: string): number | null {
  return numPositivo(celdaDeEstado(est, planId, 'L'));
}

function dmuroDeEstado(est: EstadoVivoRci | null, planId: string): number | null {
  return numPositivo(celdaDeEstado(est, planId, 'Dmuro'));
}

function riesgoDeEstado(est: EstadoVivoRci | null, planId: string): string {
  return String(celdaDeEstado(est, planId, 'riesgo') || '');
}

/** Cota (m) del piso en el espejo vivo, para el rótulo «Piso N (x m)» igual que el desplegable
 *  «Seleccionar nivel» del panel derecho. Sin dato → null (solo va la etiqueta). */
function nptDeEstado(est: EstadoVivoRci | null, planId: string): number | null {
  const fila = filaDeEstado(est, planId) as { npt?: unknown } | undefined;
  const n =
    typeof fila?.npt === 'number'
      ? fila.npt
      : parseFloat(String(fila?.npt ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Nombre de piso para el resumen: la etiqueta del nivel del desplegable del panel derecho
 *  («Piso 2 (3 m)»), si no el nombre del plano, si no «Plano <id>». Ej: nivel 2 con npt 3 →
 *  «Piso 2 (3 m)» (antes salía el nombre del archivo PDF y no se sabía en qué piso estaba). */
function pisoDePlan(plan: PlanItem | undefined, idKey: string, npt?: number | null): string {
  if (plan?.nivel != null) {
    const base = pisoLbl(Number(plan.nivel));
    return npt != null && Number.isFinite(npt) ? `${base} (${npt} m)` : base;
  }
  const nombre = (plan?.name || '').trim();
  if (nombre) return nombre;
  return plan || idKey ? `Plano ${String(plan?.id ?? idKey)}` : 'Este piso';
}

/**
 * Verificación rci (Red Contra Incendio) al «Cerrar dibujo»: revisa el piso activo con el estado vivo del engine y los demás planos confirmados con su doc guardado, y devuelve incidencias de muros y separaciones para resumen (onAlertHandler reservado, sin uso); no alerta en paso.
 * Ej: sin incidencias en todos los pisos → [].
 */
export function revisarRciCierre(
  eng: PlanoEngine,
  planos: PlanItem[] | undefined,
  planIdActivo: number | string | null | undefined,
  _onAlertHandler?: (title: string, msg: string) => void,
): IncidenciaRci[] {
  const incidencias: IncidenciaRci[] = [];
  const est = leerEstadoVivo();
  /* El diseño sísmico es una decisión del proyecto: sin «Sí» no se emiten incidencias sísmicas
   * (los símbolos dibujados se conservan, pero no se evalúan como incumplimiento). El valor
   * vacío cuenta como el defecto del perfil del país, no como «sin definir». */
  const reqSismo = requiereSismo(est as Parameters<typeof requiereSismo>[0] | null | undefined);
  const cacheTrazos = new Map<string, { ramales?: RamalRciIn[]; guideLines?: MuroLike[] } | null>();
  const trazosDe = (id: string | number) => {
    const key = String(id);
    if (!cacheTrazos.has(key)) cacheTrazos.set(key, leerDocDePlan(key));
    return cacheTrazos.get(key) ?? null;
  };
  const ramalesRci = (ramales: RamalRciIn[] | undefined): RamalRciIn[] =>
    // Todos los ramales rci con geometría, incluidos los tributarios: el chequeo de muros es
    // del sistema completo, no solo de los tramos hidráulicos principales.
    (ramales || []).filter((r) => r.net === 'rci' && Array.isArray(r.pts) && r.pts.length >= 2);
  const murosDe = (guideLines: MuroLike[] | undefined): MuroLike[] => guideLines || [];
  // ── Piso ACTIVO: la autoridad es el engine (guías/muros y ramales vivos, su escala) ──
  // S/L/DMR se leen PRIMERO del espejo «rci_estado_vivo» re-leído AHORA (ped. usuario
  // 2026-12-04: definir S/L en las tablas y cerrar sin reabrir el visor NO debe pedir S de
  // nuevo); el engine (inyectado al montar) queda de respaldo por si el espejo no existe.
  const activoKey = planIdActivo != null ? String(planIdActivo) : '';
  const planActivo = (planos || []).find((p) => String(p.id) === activoKey);
  const sActivo = sDeEstado(est, activoKey) ?? (eng.sRci != null && eng.sRci > 0 ? eng.sRci : null);
  // La DMR sale del RIESGO (S máx ÷ 2), acotada por el Dmuro adoptado. Si el espejo no tiene
  // la fila de ESTE piso, manda la DMR ya inyectada al motor (no caer a riesgo leve): con el
  // riesgo extra real (1,85 m) una separación de 2 m debe marcar y con leve (2,30) pasaría.
  const dmActivo = filaDeEstado(est, activoKey)
    ? distanciaMaximaMuroRci(riesgoDeEstado(est, activoKey), dmuroDeEstado(est, activoKey))
    : (eng.dmuroRci ?? distanciaMaximaMuroRci('', null));
  const pisos: PisoApoyos[] = [
    {
      planId: activoKey,
      label: pisoDePlan(planActivo, activoKey, nptDeEstado(est, activoKey)),
      npt: nptDeEstado(est, activoKey),
      doc: eng,
      mPorPx: factorMPorPx(eng.scaleM),
    },
  ];
  evaluarPisoRci(
    {
      piso: pisoDePlan(planActivo, activoKey, nptDeEstado(est, activoKey)),
      muros: murosDe(eng.guideLines as unknown as MuroLike[]),
      ramales: ramalesRci(eng.ramales as unknown as RamalRciIn[]),
      ramalesPlano: eng.ramales,
      scaleM: eng.scaleM,
      sM: sActivo,
      dmM: dmActivo,
      lM: lDeEstado(est, activoKey),
      reqSismo,
      engineDe: (muros) => engineDeDoc(muros, eng.ramales, eng.scaleM),
    },
    incidencias,
  );
  // ── Demás pisos confirmados: doc guardado (caché por cierre; el prefetch ya corrió) ──
  for (const plan of (planos || []).filter(
    (p) => p.status === 'confirmed' && String(p.id) !== activoKey,
  )) {
    const doc = trazosDe(plan.id);
    if (!doc) continue;
    const key = String(plan.id);
    // Escala del DOC (como el dibujo memo de RCIDesign): metros por px con que se guardó ese piso.
    const scaleM = escalaDeDoc(plan.id) ?? 0.5;
    pisos.push({
      planId: key,
      label: pisoDePlan(plan, key, nptDeEstado(est, key)),
      npt: nptDeEstado(est, key),
      doc,
      mPorPx: factorMPorPx(scaleM),
    });
    const sM = sDeEstado(est, key);
    const ramales = (doc.ramales || []) as unknown[];
    evaluarPisoRci(
      {
        piso: pisoDePlan(plan, key, nptDeEstado(est, key)),
        muros: murosDe(doc.guideLines),
        ramales: ramalesRci(doc.ramales),
        ramalesPlano: ramales,
        scaleM,
        sM,
        dmM: distanciaMaximaMuroRci(riesgoDeEstado(est, key), dmuroDeEstado(est, key)),
        lM: lDeEstado(est, key),
        reqSismo,
        engineDe: (muros) => engineDeDoc(muros, ramales, scaleM),
      },
      incidencias,
    );
  }
  incidencias.push(...revisarApoyos(pisos, reqSismo, est?.local?.losaRestr === 'Sí'));
  return incidencias;
}
