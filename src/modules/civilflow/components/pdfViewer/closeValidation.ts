import { TEES_ACC_MED } from '../../utils/sanFittingsCatalog.ts';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { pisoLbl } from '../../constants';
import { loadFromStorage, type PlanTrazos } from '../../services/storageService.ts';
import { APARATOS_BY_TRAMO_KEY } from '../../constants/storage-keys.ts';
import { leerDocDePlan } from '../../utils/readPlanDrawing';
import { distanciaMaximaMuroRci } from '../../lib/rci/tables.ts';
import {
  engineDeDoc,
  evaluarPisoRci,
  peoresParejasBajoMinimo,
  type IncidenciaRci,
  type MuroLike,
  type RamalRciIn,
} from './closeValidationRciFloor.ts';
import {
  revisarDiametros,
  resolverReceptoresCubiertos,
  type DiamBajantes,
  type DiamRamales,
  type RevisarRamalInput,
} from './ramalCloseRules.ts';

export { peoresParejasBajoMinimo };
export type { IncidenciaRci } from './closeValidationRciFloor.ts';
import { escalaDeDoc } from '../../utils/planScale.ts';
import { RCI_ESTADO_VIVO_KEY } from '../../constants/storage-keys.ts';

// Validación de cierre del visor: se ejecuta al pulsar "Cerrar dibujo" en la barra de redes.
// Bloquea el cierre (con alerta) mientras haya ramales sin UC/UD, elementos sin diámetro o
// bajantes con diámetro inferior al del ramal conectado. Devuelve true si el dibujo puede
// guardarse y cerrarse, false si se levantó alguna alerta.

type BajanteAIndexar = {
  net?: string;
  id?: string;
  code?: string;
  alimentaIds?: string[];
  ucAplicado?: Record<string, unknown>;
};

/** Validación de cierre del visor: alerta y bloquea el cierre si hay ramales sin UC (Unidades de Consumo)/UD (Unidades de Desague), elementos sin diámetro, bajantes con diámetro menor al del ramal conectado o ramales rci (Red Contra Incendio) tipo ramal sin un único material por piso. Ej: ramal RS1 sin UC/UD ni aparatos → onAlert('UC/UD pendientes', …) y false.
 */
export function validateBeforeClose(
  eng: PlanoEngine,
  planos: PlanItem[] | undefined,
  onAlert: (title: string, msg: string) => void,
): boolean {
  // Ítem 10: antes de validar diámetros, todo ramal/tributario debe tener UC/UD o un
  // aparato/accesorio en sus extremos — un ramal sin carga aguas abajo produce una fila
  // vacía en las tablas de diseño. El UC/UD real se asigna en las tablas de diseño vía
  // los conteos de aparatos (fixtures en APARATOS_BY_TRAMO_KEY, clave
  // `${net}_${id}_${planId}`), no en el campo `uc` del motor (que nace en 0) — se lee
  // ese mapa para no marcar ramales que ya tienen UC asignado. Exclusiones confirmadas:
  // red vent (no lleva UC), los Ldesvio de bajante (auto LD_*) y los stubs automáticos
  // de tapón. Los tramos auto-creados por splits (mergesFrom) SÍ se validan: son la
  // continuación aguas abajo que acumula el UC de la cadena.
  const planId = eng._loadedPlanId;
  const aparatosMap = loadFromStorage<Record<string, Record<string, number>>>(
    APARATOS_BY_TRAMO_KEY,
    {},
  );
  // Ítem 10: las exclusiones confirmadas son vent, Ldesvio automáticos (LD_*) y stubs de
  // tapón — más las uniones tee en extremos (la tee conecta ramas que cargan su propio
  // UC/UD). Los tramos auto-creados por splits (mergesFrom) NO se excluyen: acumulan el
  // UC de la cadena y deben aparecer si nadie les asignó aparatos. Lo demás — un extremo
  // con codo, un tributario sin derivación visible, etc. — SÍ se lista si no tiene UC/UD.

  const sinUc: { label: string; r: RevisarRamalInput; planFor: number | string | null }[] = [];
  // Tramos CON carga propia (uc/aparatos/fixtures/mapa): alimentadores potenciales del grafo.
  const conUd: { r: RevisarRamalInput; planFor: number | string | null }[] = [];
  const revisados = new Set<string>();
  // Espejos de salida y herencia (orig. usuario): un ramal/tributario SIN carga propia pero
  // que NACE de un bajante/caja (alimentaIds o ini = código) o figura en un libro de herencia
  // (ucAplicado) tiene sus UDs autoasignadas y su panel es de solo lectura — exigirle UD
  // propia bloquearía un cierre que el usuario no puede resolver. Pasan la validación.
  const salidasConDuenio = new Set<string>();
  const codigosBajante = new Set<string>();
  const conLibroHerencia = new Set<string>();
  const indexarBajantes = (bajantes: BajanteAIndexar[] | undefined) => {
    for (const b of bajantes || []) {
      if (!b || !b.id) continue;
      codigosBajante.add(`${b.net}_${b.code || b.id}`);
      for (const rid of b.alimentaIds || []) salidasConDuenio.add(`${b.net}_${rid}`);
      for (const k of Object.keys(b.ucAplicado || {})) conLibroHerencia.add(`${b.net}_${k}`);
    }
  };
  indexarBajantes(eng.bajantes);
  /** true = el tramo queda cubierto (tiene carga o no se puede evaluar) y no se marca pendiente; false = quedó marcado pendiente. Ej: ramal de red vent (Ventilacion) → true sin revisar carga. */
  const revisarRamal = (r: RevisarRamalInput, planFor: number | string | null): boolean => {
    if (!r.net || !r.id) return true;
    // Los tramos auto-creados por suma de flujo (mergesFrom, continuación de una
    // bifurcación) ya llevan las UC/UD acumuladas según la dirección de flujo — no
    // deben disparar la alerta de pendientes.
    if (r.mergesFrom) return true;
    // La clave de dedupe INCLUYE el plan: el mismo id de ramal puede existir en
    // varios planos confirmados (pisos replicados), y uno con fixtures en un plano no
    // exime al mismo id en otro — sin el plan, el primer barrido marcaba "revisado" al
    // resto y la lista de UC/UD pendientes quedaba incompleta.
    const clave = `${r.net}_${r.id}_${planFor ?? 'engine'}`;
    if (revisados.has(clave)) return true;
    revisados.add(clave);
    if (r.net === 'vent') return true;
    // Aguas lluvias (orig. usuario): SIN chequeo de UC/UD — sus tramos no llevan unidades de
    // descarga. En ll el cierre valida solo diámetros.
    if (r.net === 'll') return true;
    // RCI (ped. usuario): igual que ll — sus tramos no llevan UC/UD; el cierre solo exige
    // diámetro (el material lo siembra el diseñador rci, no se exige en el dibujo).
    if (r.net === 'rci') return true;
    if (r.id.startsWith('LD_')) return true;
    if (r.accesorioFin === 'tapon' || r.accesorioInicio === 'tapon') return true;
    const tipo = r.tipo || 'ramal';
    if (tipo !== 'ramal' && tipo !== 'tributario') return true;
    if ((r.uc || 0) > 0) {
      conUd.push({ r, planFor });
      return true;
    }
    if (r.aparatoInicio || r.aparatoFin) {
      conUd.push({ r, planFor });
      return true;
    }
    // Aparatos persistidos EN el elemento (PlanoRamal.fixtures — writeDiameterToDrawing/sync los
    // escriben): es carga asignada, igual que el mapa — sin esto, convertir ramal↔tributario
    // (o cualquier edición que recree el tramo) disparaba "UC/UD pendientes" con aparatos vivos
    // (orig. usuario).
    if (r.fixtures && Object.values(r.fixtures).some((v) => Number(v) > 0)) {
      conUd.push({ r, planFor });
      return true;
    }
    if (TEES_ACC_MED.has(r.accesorioInicio || '') || TEES_ACC_MED.has(r.accesorioFin || ''))
      return true;
    {
      // Cobertura por id Y por etiqueta: datos históricos podem keyear aparatos con la
      // etiqueta visible (T2RS7) mientras el id del engine es un uniq — sin esto el aviso
      // disparaba con aparatos visibles en el panel (orig. usuario).
      const prefixes = [`${r.net}_${r.id}`];
      if (r.label && r.label !== r.id) prefixes.push(`${r.net}_${r.label}`);
      const hasFixtures = Object.keys(aparatosMap).some(
        (k) =>
          prefixes.some((prefix) => k === prefix || k.startsWith(prefix + '_')) &&
          Object.keys(aparatosMap[k]).length > 0,
      );
      if (hasFixtures) {
        conUd.push({ r, planFor });
        return true;
      }
    }
    // Salida con dueño (espejo) o herencia por libro: UD autoasignada, panel solo lectura.
    if (salidasConDuenio.has(`${r.net}_${r.id}`)) {
      conUd.push({ r, planFor });
      return true;
    }
    if (r.ini && codigosBajante.has(`${r.net}_${r.ini}`)) {
      conUd.push({ r, planFor });
      return true;
    }
    if (conLibroHerencia.has(`${r.net}_${r.id}`)) {
      conUd.push({ r, planFor });
      return true;
    }
    sinUc.push({ label: r.label || r.id, r, planFor });
    return false;
  };
  // El nivel CARGADO es la autoridad para su net_id Y su ETIQUETA: los pisos replicados
  // guardan copias con ids uniq DISTINTOS pero la misma etiqueta (T3 en P1 y T3 en P2) — si el
  // T3 visible está cubierto, la copia sin aparatos de otro plano no dispara la alerta: el
  // usuario ve sus UDs asignadas y el aviso era un falso positivo por piso (orig. usuario:
  // T3 con 2 UD recibía el aviso tras borrar un segmento del brazo de la doble).
  const engineCovered = new Set<string>();
  const engineCoveredLabels = new Set<string>();
  for (const r of eng.ramales) {
    if (revisarRamal(r, planId)) {
      engineCovered.add(`${r.net}_${r.id}`);
      if (r.label) engineCoveredLabels.add(`${r.net}_${r.label}`);
    }
  }
  // El engine solo ve el NIVEL cargado — un nivel sin los planos confirmados restantes
  // dejaba la lista incompleta (ramales de otros planos sin UC/UD no salían). Se barren
  // los trazos guardados de cada plano confirmado con el mismo criterio, deduplicando
  // por red+id (el plano actual ya quedó cubierto por el engine).
  // Caché de parseo por cierre: el barrido UC/UD y el global de diámetros comparten una
  // única lectura/parseo por piso (el JSON de un plano se parseaba dos veces).
  const cacheTrazos = new Map<string, PlanTrazos | null>();
  const trazosDe = (id: string | number): PlanTrazos | null => {
    const key = String(id);
    if (!cacheTrazos.has(key)) cacheTrazos.set(key, leerTrazos(id));
    return cacheTrazos.get(key) ?? null;
  };
  for (const plan of (planos || []).filter((p) => p.status === 'confirmed')) {
    const data = trazosDe(plan.id);
    if (!data) continue;
    // El dueño de una salida vive en el mismo piso: indexar sus bajantes antes de revisar.
    indexarBajantes((data.bajantes || []) as BajanteAIndexar[]);
    for (const r of (data.ramales || []) as RevisarRamalInput[]) {
      if (engineCovered.has(`${r.net}_${r.id}`)) continue;
      if (r.label && engineCoveredLabels.has(`${r.net}_${r.label}`)) continue;
      const antes = sinUc.length;
      if (!revisarRamal(r, plan.id)) {
        sinUc[antes].label += ` (${plan.name || 'Plano ' + plan.id})`;
      }
    }
  }
  const vivos = resolverReceptoresCubiertos(sinUc, conUd);
  if (vivos.length > 0) {
    // Lista COMPLETA — recortarla a 8 ocultaba elementos pendientes (reporte: "la
    // alerta no muestra todos los elementos con UC/UD pendientes").
    const lista = vivos.map((e) => e.label).join(', ');
    onAlert(
      'UC/UD pendientes',
      `${vivos.length} ramal(es) sin UC/UD asignado: ${lista}. Asigna unidades de descarga o aparatos antes de cerrar el dibujo.`,
    );
    return false;
  }
  // Todo elemento de tubería debe llevar diámetro antes de poder cerrar el dibujo — un
  // ramal/tributario con diametro vacío (o una bajante/montante sin dNominal)
  // produciría una tabla de diseño/memoria rota. Bloquear el cierre y listar los
  // elementos faltantes en lugar de guardar silenciosamente un dibujo incompleto.
  const { sinDiam, inferior } = revisarDiametros(eng.ramales, eng.bajantes);
  if (sinDiam.length > 0) {
    onAlert(
      'Diámetros pendientes',
      `${sinDiam.length} elemento(s) sin diámetro asignado: ${formatLista(sinDiam)}. Asigna los diámetros antes de cerrar el dibujo.`,
    );
    return false;
  }
  if (inferior.length > 0) {
    onAlert(
      'Diámetro no permitido',
      `Bajante(s)/montante(s) con diámetro inferior al del ramal conectado: ${formatLista(inferior)}. Ajusta los diámetros antes de cerrar el dibujo.`,
    );
    return false;
  }
  // Validación GLOBAL (orig. usuario): los pisos NO cargados también deben cumplir antes de
  // cerrar. Con el prefetch global de trazos cada plano confirmado tiene caché local en este
  // punto; sin ella, el piso se salta (comportamiento anterior: se podía cerrar igual).
  for (const plan of (planos || []).filter(
    (p) => p.status === 'confirmed' && String(p.id) !== String(planId ?? ''),
  )) {
    const data = trazosDe(plan.id);
    if (!data) continue;
    const piso = plan.nivel != null ? `${pisoLbl(Number(plan.nivel))}: ` : '';
    const otro = revisarDiametros(
      (data.ramales || []) as DiamRamales,
      (data.bajantes || []) as DiamBajantes,
    );
    if (otro.sinDiam.length > 0) {
      onAlert(
        'Diámetros pendientes',
        `${piso}${otro.sinDiam.length} elemento(s) sin diámetro asignado: ${formatLista(otro.sinDiam)}. Asigna los diámetros antes de cerrar el dibujo.`,
      );
      return false;
    }
    if (otro.inferior.length > 0) {
      onAlert(
        'Diámetro no permitido',
        `${piso}Bajante(s)/montante(s) con diámetro inferior al del ramal conectado: ${formatLista(otro.inferior)}. Ajusta los diámetros antes de cerrar el dibujo.`,
      );
      return false;
    }
  }
  /* MATERIAL rci (ped. usuario): en cada piso, TODOS los ramales rci deben tener material
   * asignado y el MISMO para todos — un piso con materiales mezclados o vacíos rompe el
   * «Material de los ramales» del diseño. Local (motor) + pisos confirmados (doc cached). */
  const revisarMaterialRci = (
    ramales: Array<{ id?: string; label?: string; net?: string; tipo?: string; material?: string }>,
  ): string | null => {
    const rci = (ramales || []).filter((r) => r.net === 'rci' && r.tipo === 'ramal');
    if (rci.length === 0) return null;
    const sinMat = rci.filter((r) => !(r.material || '').trim()).map((r) => r.label || r.id || '');
    if (sinMat.length > 0)
      return `${sinMat.length} ramal(es) sin material asignado: ${formatLista(sinMat)}. Asigna el material en el desplegable «Material de los ramales».`;
    const materiales = [...new Set(rci.map((r) => (r.material || '').trim()))];
    if (materiales.length > 1)
      return `Materiales mezclados en el piso (${materiales.join(' · ')}): todos los ramales de un mismo piso deben llevar el mismo material. Cambia el desplegable «Material de los ramales».`;
    return null;
  };
  const matLocal = revisarMaterialRci(eng.ramales as never);
  if (matLocal) {
    onAlert('Material de ramales pendiente', matLocal);
    return false;
  }
  for (const plan of (planos || []).filter((p) => p.status === 'confirmed')) {
    if (String(plan.id) === String(planId ?? '')) continue;
    const data = trazosDe(plan.id);
    if (!data) continue;
    const matOtro = revisarMaterialRci(
      (data.ramales || []) as never as Array<{
        id?: string;
        label?: string;
        net?: string;
        tipo?: string;
        material?: string;
      }>,
    );
    if (matOtro) {
      const piso = plan.nivel != null ? `${pisoLbl(Number(plan.nivel))}: ` : '';
      onAlert('Material de ramales pendiente', `${piso}${matOtro}`);
      return false;
    }
  }
  return true;
}

/** Lista recortada a 8 elementos con sufijo "y N más", mismo formato en piso local y global, para acotar el texto de las alertas. Ej: 10 elementos → "a, b, c, d, e, f, g, h y 2 más". */
function formatLista(items: string[]): string {
  return `${items.slice(0, 8).join(', ')}${items.length > 8 ? ` y ${items.length - 8} más` : ''}`;
}

function leerTrazos(id: string | number): PlanTrazos | null {
  return leerDocDePlan<PlanTrazos>(String(id));
}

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
        engineDe: (muros) => engineDeDoc(muros, ramales, scaleM),
      },
      incidencias,
    );
  }
  return incidencias;
}
