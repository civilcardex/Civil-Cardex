import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { pisoLbl } from '../../constants';
import { loadFromStorage, type PlanTrazos } from '../../services/storageService.ts';
import { APARATOS_BY_TRAMO_KEY } from '../../constants/storage-keys.ts';
import { distToPolyline, MIN_MURO_M } from '../../lib/shared/geometry';
import { distPoli, huecoMaxS } from '../../lib/PlanoEngine/RCIAutoDraw.ts';
import { leerDocDePlan } from '../../utils/readPlanDrawing';
import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';
import {
  analizarMurosTrazo,
  numeroRociador,
  rociadorFluye,
} from '../../lib/PlanoEngine/RCIAutoDraw.ts';
import { distanciaMaximaMuroRci } from '../../lib/rci/tables.ts';
import { factorMPorPx, pxToM } from '../../lib/PlanoEngine/planoCoords.ts';
import { escalaDeDoc } from '../../utils/planScale.ts';
import { RCI_ESTADO_VIVO_KEY } from '../../constants/storage-keys.ts';
import type { IPlanoEngineCore } from '../../lib/PlanoEngine/PlanoState.ts';

// Validación de cierre del visor: se ejecuta al pulsar "Cerrar dibujo" en la barra de redes.
// Bloquea el cierre (con alerta) mientras haya ramales sin UC/UD, elementos sin diámetro o
// bajantes con diámetro inferior al del ramal conectado. Devuelve true si el dibujo puede
// guardarse y cerrarse, false si se levantó alguna alerta.
type RevisarRamalInput = {
  net?: string;
  id?: string;
  label?: string;
  tipo?: string;
  uc?: number;
  aparatoInicio?: string;
  aparatoFin?: string;
  accesorioInicio?: string;
  accesorioFin?: string;
  fixtures?: Record<string, number>;
  pts?: number[][];
  ini?: string;
  _tribReversed?: boolean;
  mergesFrom?: unknown;
};

type BajanteAIndexar = {
  net?: string;
  id?: string;
  code?: string;
  alimentaIds?: string[];
  ucAplicado?: Record<string, unknown>;
};

/** Validación de cierre del visor: alerta si hay ramales sin UC (Unidades de Consumo)/UD (Unidades de Desague), elementos sin diámetro
 * o bajantes con diámetro menor al del ramal conectado. */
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
  const TEE_END_IDS = new Set([
    'teeDirecto',
    'teeReduccion',
    'teeLado',
    'teeSube',
    'teeBaja',
    'teeTapon',
    'teeLlaveTerminal',
    'te_linea',
    'te_ramal',
  ]);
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
  /** true = el tramo queda cubierto (tiene carga o no se puede evaluar); false = quedó marcado como pendiente. */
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
    if (TEE_END_IDS.has(r.accesorioInicio || '') || TEE_END_IDS.has(r.accesorioFin || ''))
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
  // Alineado con las tablas: un tramo sin carga PROPIA pero que RECIBE la descarga de otro
  // tramo CON UD no produce fila vacía (su UD llega por el grafo) — no se avisa. Sin esto,
  // receptores con UD visible agregada disparaban el aviso (orig. usuario). Dos refinamientos
  // del mismo reporte ("tramos con UD autosumada por flujo salían en la alerta"):
  // (1) la recepción se detecta por CUALQUIER extremo del alimentador — un ramal dibujado
  //     "al revés" descarga por pts[0] y el chequeo direccional (dest = último punto) nunca
  //     lo veía;
  // (2) cierre TRANSITIVO hasta punto fijo — en la cadena T(con aparatos)→RS1→RS2, RS1
  //     recibe de T y RS2 recibe de RS1; el pase único dejaba a RS2 marcado.
  const receptos = [...sinUc];
  const cargados = [...conUd];
  const extremoToca = (o: RevisarRamalInput, rPts: number[][]): boolean => {
    const oPts = o.pts;
    if (!oPts || oPts.length < 2) return false;
    return distToPolyline(oPts[0], rPts) < 2.0 || distToPolyline(oPts[oPts.length - 1], rPts) < 2.0;
  };
  let propagado = true;
  while (propagado) {
    propagado = false;
    for (let i = receptos.length - 1; i >= 0; i--) {
      const { r, planFor } = receptos[i];
      const rPts = r.pts;
      if (!rPts || rPts.length < 2) continue;
      const alimentado = cargados.some(
        ({ r: o }) => o.net === r.net && o.id !== r.id && extremoToca(o, rPts),
      );
      if (alimentado) {
        // El receptor queda cubierto y a su vez alimenta a los suyos en la próxima pasada.
        cargados.push({ r, planFor });
        receptos.splice(i, 1);
        propagado = true;
      }
    }
  }
  const vivos = receptos;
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

type DiamRamales = Array<{
  id?: string;
  label?: string;
  diametro?: string;
  esCanalId?: string | null;
}>;
type DiamBajantes = Array<{
  id?: string;
  code?: string;
  tipo?: string;
  dNominal?: string;
  recibeDeIds?: string[];
}>;

/** Lista recortada a 8 elementos con sufijo "y N más" — mismo formato en piso local y global. */
function formatLista(items: string[]): string {
  return `${items.slice(0, 8).join(', ')}${items.length > 8 ? ` y ${items.length - 8} más` : ''}`;
}

/** Lee la caché local de trazos de un piso (acepta JSON en crudo); null si no hay o está rota. */
function leerTrazos(id: string | number): PlanTrazos | null {
  return leerDocDePlan<PlanTrazos>(String(id));
}

/** Revisión de diámetros de un conjunto de trazos: elementos sin diámetro y bajantes/montantes con diámetro inferior al del ramal conectado. */
function revisarDiametros(ramales: DiamRamales, bajantes: DiamBajantes) {
  const sinDiam = [
    ...ramales
      .filter((r) => !r.diametro && !r.id?.startsWith('LD_') && !r.esCanalId)
      .map((r) => r.label || r.id || ''),
    ...bajantes
      .filter((b) => (b.tipo === 'bajante' || b.tipo === 'montante') && !b.dNominal)
      .map((b) => b.code || b.id || ''),
  ].filter(Boolean);
  const inferior: string[] = [];
  for (const b of bajantes) {
    if (b.tipo !== 'bajante' && b.tipo !== 'montante') continue;
    if (!b.dNominal) continue;
    const bIn = diamPulgFromLabel(String(b.dNominal).replace(/-/g, ' '));
    if (bIn <= 0) continue;
    for (const rid of b.recibeDeIds || []) {
      const ram = ramales.find((r) => r.id === rid);
      if (!ram || !ram.diametro) continue;
      const ramIn = diamPulgFromLabel(String(ram.diametro).replace(/-/g, ' '));
      if (ramIn > 0 && ramIn > bIn) {
        inferior.push(`${b.code || b.id} (${ram.label || ram.id} ${ram.diametro})`);
        break;
      }
    }
  }
  return { sinDiam, inferior };
}

/* ── Verificación RCI (Red Contra Incendio) al «Cerrar dibujo» ────────────────────────────
 * Los chequeos de muros y separaciones NO bloquean en vivo: se revisan todos juntos aquí y el
 * resultado sale como LISTA de incidencias (resumen modal), sin alertas de paso. Reglas por
 * ramal net rci tipo ramal: mínimo 0,10 m (MIN_MURO_M, NFPA 13) rociador↔muro; DMR (distancia
 * máxima direccional muro↔rociador = S máx ÷ 2, reusa chequeoMurosTrazo); S (separación entre
 * rociadores) como MÁXIMO entre vecinos y MÍNIMO entre cualquier pareja del piso; L (separación
 * entre ramales) como MÁXIMO por rociador contra el ramal paralelo más cercano de cada lado.
 * Ej: ramal con un rociador a 0,05 m del muro → [{ regla: 'Distancia mínima a muro', ... }]. */

/** Una incidencia del resumen RCI al cerrar: qué piso, qué elemento, qué regla y cuánto mide vs su límite (metros; null si la regla no se pudo medir, ej: falta S). */
export type IncidenciaRci = {
  piso: string;
  elemento: string;
  regla: string;
  medida: number | null;
  limite: number | null;
  /** Ubicación del muro culpable («muro vertical a la derecha de ROC-2») cuando la regla es de muros. */
  detalle?: string;
};

/** Ramal rci tal como llega del engine (piso activo) o del doc guardado (otros pisos). */
type RamalRciIn = {
  id?: string;
  label?: string;
  net?: string;
  tipo?: string;
  pts?: number[][];
  accesorioInicio?: string;
  accesorioFin?: string;
  accMed?: Record<string, string>;
};

/** Guía (línea de dibujo) que puede ser muro (esMuro) para la verificación RCI. */
type MuroLike = { esMuro?: boolean; pts?: number[][] };

/** Fila del espejo «rci_estado_vivo»: S/L/riesgo/tipo por planId más los globales del proyecto. */
type EstadoVivoRci = {
  clas?: { riesgo?: string };
  pisos?: {
    rows?: Array<{
      planId?: unknown;
      planta?: unknown;
      S?: unknown;
      L?: unknown;
      Dmuro?: unknown;
      riesgo?: unknown;
      pisoTipo?: unknown;
    }>;
  };
  roc?: { S?: unknown; L?: unknown; Dmuro?: unknown };
};

/** Todo lo que evaluarPiso necesita de UN piso: sus muros, sus ramales rci, su escala y sus S/L/DMR. */
type PisoRciCtx = {
  piso: string;
  muros: MuroLike[];
  ramales: RamalRciIn[];
  /** TODOS los ramales del piso (la excusa «otro ramal ya cubre ese muro» de chequeoMurosTrazo). */
  ramalesPlano: unknown[];
  scaleM: number;
  sM: number | null;
  dmM: number;
  lM: number | null;
  /** Motor mínimo (solo guideLines/ramales/scaleM/pxToM lee analizarMurosTrazo) con el set de muros dado — permite el 2.º pase DMR excluyendo muros ya denunciados por el mínimo. */
  engineDe: (muros: MuroLike[]) => IPlanoEngineCore;
};

/** ¿Los primeros tramos de dos polilíneas son paralelos? (mismo criterio de chequeoMurosTrazo: coseno ≥ 0,85). */
function sonParalelas(a: number[][], b: number[][]): boolean {
  const unit = (s: number[][]): { x: number; y: number } => {
    const l = Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1]) || 1;
    return { x: Math.abs((s[1][0] - s[0][0]) / l), y: Math.abs((s[1][1] - s[0][1]) / l) };
  };
  const ua = unit(a);
  const ub = unit(b);
  return ua.x * ub.x + ua.y * ub.y >= 0.85;
}

/** Punto del segmento AB más cercano a P (proyección acotada al segmento). */
function puntoEnSegmento(p: number[], a: number[], b: number[]): number[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-12) return a;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return [a[0] + t * dx, a[1] + t * dy];
}

/** Punto de la polilínea más cercano a P y si la proyección cayó DENTRO del tramo (o en su
 *  extremo) o más allá de una punta: en ese último caso la distancia es diagonal, no una
 *  separación perpendicular entre ramales. */
function puntoMasCercanoEnPoli(p: number[], pts: number[][]): { q: number[]; dentro: boolean } {
  let mejor = pts[0];
  let mejorD = Infinity;
  let dentro = false;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const t = l2 < 1e-12 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
    const q = puntoEnSegmento(p, a, b);
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < mejorD) {
      mejorD = d;
      mejor = q;
      dentro = t >= -1e-9 && t <= 1 + 1e-9;
    }
  }
  return { q: mejor, dentro };
}

/** Dirección unitaria del tramo del ramal que contiene a P (vértice o punto proyectado). */
function direccionEnPunto(pts: number[][], p: number[]): [number, number] | null {
  let k = pts.findIndex((q) => q === p);
  if (k < 0) {
    let mejorD = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const q = puntoEnSegmento(p, pts[i], pts[i + 1]);
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < mejorD) {
        mejorD = d;
        k = i;
      }
    }
  }
  if (k < 0 || pts.length < 2) return null;
  const a = pts[Math.min(k, pts.length - 2)];
  const b = pts[Math.min(k + 1, pts.length - 1)];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  return l > 1e-9 ? [dx / l, dy / l] : null;
}

/** Número positivo de un valor del espejo (acepta coma decimal); null si no trae dato válido. */
function numPositivo(v: unknown): number | null {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Lee el espejo del estado vivo RCI (S/L/riesgo por piso que siembra la pestaña de diseño); null si storage está bloqueado o vacío. */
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

/** Valor de la CELDA de un campo S/L/riesgo para un piso del espejo, con la herencia del
 *  «Nivel tipo» (ped. usuario 2026-12-04: los herederos NO repiten el dato — vive en la fila
 *  BASE del tipo, el ★/primero que lo definió): fila propia → primera fila de su mismo
 *  pisoTipo con dato → global del proyecto. Ej: piso heredero con S '' y base 'OFICINAS'
 *  con S 4.3 → 4.3. */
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

/** S del piso (celda propia o heredada del «Nivel tipo»; vacío = la global del proyecto). */
function sDeEstado(est: EstadoVivoRci | null, planId: string): number | null {
  return numPositivo(celdaDeEstado(est, planId, 'S'));
}

/** L del piso (celda propia o heredada del «Nivel tipo»; vacío = la global del proyecto). */
function lDeEstado(est: EstadoVivoRci | null, planId: string): number | null {
  return numPositivo(celdaDeEstado(est, planId, 'L'));
}

/** Dmuro adoptado del piso (celda propia o heredada; vacío = la global del proyecto). */
function dmuroDeEstado(est: EstadoVivoRci | null, planId: string): number | null {
  return numPositivo(celdaDeEstado(est, planId, 'Dmuro'));
}

/** Riesgo del piso para la DMR (celda propia o heredada; vacío = el global de clasificación). */
function riesgoDeEstado(est: EstadoVivoRci | null, planId: string): string {
  return String(celdaDeEstado(est, planId, 'riesgo') || '');
}

/** Nombre de piso para el resumen: nombre del plano, si no «Piso N» (pisoLbl), si no el id. */
function pisoDePlan(plan: PlanItem | undefined, idKey: string): string {
  const nombre = (plan?.name || '').trim();
  if (nombre) return nombre;
  if (plan?.nivel != null) return pisoLbl(Number(plan.nivel));
  return plan || idKey ? `Plano ${String(plan?.id ?? idKey)}` : 'Este piso';
}

/** Centros de rociador de un ramal (extremos y accMed marcados rociador, fluyan o no — están físicamente ahí). */
function centrosRociadorDe(r: RamalRciIn): Array<{ pt: number[]; lbl: string }> {
  const pts = r.pts || [];
  const centros: Array<{ pt: number[]; lbl: string }> = [];
  const push = (v: string | undefined, pt: number[] | undefined): void => {
    if (!v || !/rociador/i.test(v) || !pt) return;
    centros.push({ pt, lbl: numeroRociador(v) || 'rociador' });
  };
  push(r.accesorioInicio, pts[0]);
  for (const [k, v] of Object.entries(r.accMed || {})) {
    const m = k.match(/^accMed(\d+)$/);
    push(v, m ? pts[+m[1]] : undefined);
  }
  push(r.accesorioFin, pts[pts.length - 1]);
  return centros;
}

/** Peor pareja de centros por par de ramales a menos de `minPx`, con una grilla espacial del
 *  tamaño del mínimo: visita solo las celdas vecinas, así que da el MISMO resultado que el
 *  doble bucle sin costar O(n²) con miles de rociadores. `tolPx` descuenta el error numérico y
 *  los centros a <0,5 px se deduplican (mismo rociador compartido ramal/tributario).
 *  Ej: 2 centros a 1,7 m con minPx de 1,8 m → una pareja de 1,7 m. */
export function peoresParejasBajoMinimo(
  centros: Array<{ pt: number[]; ramal: string; lbl: string }>,
  minPx: number,
  tolPx = 0,
): Array<{ d: number; a: string; b: string }> {
  if (!(minPx > 0)) return [];
  const celdas = new Map<string, number[]>();
  const claveCelda = (cx: number, cy: number): string => `${cx},${cy}`;
  const nom = (x: { ramal: string; lbl: string }): string =>
    x.ramal ? `${x.ramal} ${x.lbl}` : x.lbl;
  // `orden` = primer par (i,j) que creó la entrada: reproduce el orden de inserción del doble
  // bucle (i ascendente, j ascendente), para que la salida sea idéntica, no solo equivalente.
  const peor = new Map<string, { d: number; a: string; b: string; orden: number }>();
  for (let i = 0; i < centros.length; i++) {
    const a = centros[i];
    const cx = Math.floor(a.pt[0] / minPx);
    const cy = Math.floor(a.pt[1] / minPx);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const lista = celdas.get(claveCelda(cx + dx, cy + dy));
        if (!lista) continue;
        for (const j of lista) {
          const b = centros[j];
          const d = Math.hypot(a.pt[0] - b.pt[0], a.pt[1] - b.pt[1]);
          if (d < 0.5) continue; // mismo centro compartido
          if (d >= minPx - tolPx) continue;
          const clave = [a.ramal, b.ramal].sort().join('|') || `${i}|${j}`;
          const prev = peor.get(clave);
          if (!prev)
            // Etiquetas en el MISMO orden que el doble bucle (índice menor primero), aunque
            // aquí se itere con j < i.
            peor.set(clave, { d, a: nom(b), b: nom(a), orden: j * centros.length + i });
          else {
            // El orden del doble bucle es el MÍNIMO par (i,j) que califica, no el primero que
            // descubre la grilla: se guarda el mínimo.
            prev.orden = Math.min(prev.orden, j * centros.length + i);
            if (d < prev.d) {
              // Como el doble bucle: la peor pareja reemplaza también las etiquetas.
              prev.d = d;
              prev.a = nom(b);
              prev.b = nom(a);
            }
          }
        }
      }
    }
    const propia = celdas.get(claveCelda(cx, cy));
    if (propia) propia.push(i);
    else celdas.set(claveCelda(cx, cy), [i]);
  }
  return [...peor.values()].sort((x, y) => x.orden - y.orden).map(({ orden: _o, ...v }) => v);
}

/** Redondeo a 2 decimales para mostrar metros en el resumen. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Tolerancia NUMÉRICA de las comparaciones (m): error del cálculo geométrico, no un rango
 *  de aceptación. Lo que se muestra se redondea aparte (round2 en la incidencia). */
const TOL_M = 1e-6;

/** ¿La medida SUPERA el límite? Compara el valor MEDIDO (no el redondeado a 2 decimales):
 *  3,5304 m sí supera 3,53 aunque se muestre «3,53». Ej: supera(3.5304, 3.53) = true. */
function supera(medida: number, limite: number): boolean {
  return medida > limite + TOL_M;
}

/** ¿La medida queda POR DEBAJO del mínimo? Mismo criterio estricto con tolerancia numérica.
 *  Ej: bajoMinimo(1.799, 1.8) = true (antes se aceptaba por mostrarse «1,80»). */
function bajoMinimo(medida: number, limite: number): boolean {
  return medida < limite - TOL_M;
}

/** Orientación de un tramo de muro: horizontal/vertical si un eje domina (≥85 % del largo,
 *  mismo criterio de paralelismo que usa el chequeo), diagonal si ninguno domina.
 *  Ej: [[0,0],[4000,200]] → horizontal · [[0,0],[200,4000]] → vertical. */
function orientacionMuro(arista: number[][]): 'horizontal' | 'vertical' | 'diagonal' {
  const a = arista[0];
  const b = arista[arista.length - 1];
  const dx = Math.abs(b[0] - a[0]);
  const dy = Math.abs(b[1] - a[1]);
  const l = Math.hypot(dx, dy) || 1;
  if (dx / l >= 0.85) return 'horizontal';
  if (dy / l >= 0.85) return 'vertical';
  return 'diagonal';
}

/** Ubica un muro culpable respecto del ramal: «muro vertical a la derecha de ROC-2». `punto`
 *  es el punto del ramal que produjo la medida (extremo del tramo en la DMR; centro del rociador
 *  en el mínimo) y se nombra ESE punto, no otro. Sin `punto`, la referencia es el rociador más
 *  cercano al muro (o la etiqueta). El lado sale de la orientación del muro: vertical →
 *  derecha/izquierda por dx; horizontal → arriba/abajo por dy (en el canvas y crece hacia abajo);
 *  diagonal → eje dominante. Ej: muro a −x de ROC-1 → «… a la izquierda de ROC-1». */
function describeMuro(
  ramal: RamalRciIn,
  arista: number[][] | undefined,
  punto?: number[],
): string | undefined {
  if (!arista || arista.length < 2) return undefined;
  const orient = orientacionMuro(arista);
  let ref = ramal.label || ramal.id || '';
  let refPt: number[] | null = punto ? [punto[0], punto[1]] : null;
  if (refPt) {
    const p = refPt;
    const roc = centrosRociadorDe(ramal).find(
      (c) => Math.hypot(c.pt[0] - p[0], c.pt[1] - p[1]) < 0.5,
    );
    if (roc) ref = roc.lbl;
  } else {
    let mejorD = Infinity;
    for (const c of centrosRociadorDe(ramal)) {
      const d = distToPolyline(c.pt, arista);
      if (d < mejorD) {
        mejorD = d;
        ref = c.lbl;
        refPt = c.pt;
      }
    }
    if (!refPt && ramal.pts && ramal.pts.length >= 2) {
      // Sin rociadores: la referencia es el punto del ramal más cercano al centro del muro.
      const mid = [
        (arista[0][0] + arista[arista.length - 1][0]) / 2,
        (arista[0][1] + arista[arista.length - 1][1]) / 2,
      ];
      refPt = puntoMasCercanoEnPoli(mid, ramal.pts).q;
    }
  }
  if (!refPt) return `muro ${orient} de ${ref}`;
  const q = puntoMasCercanoEnPoli(refPt, arista).q;
  const dx = q[0] - refPt[0];
  const dy = q[1] - refPt[1];
  const lado =
    orient === 'vertical'
      ? dx >= 0
        ? 'a la derecha'
        : 'a la izquierda'
      : orient === 'horizontal'
        ? dy >= 0
          ? 'abajo'
          : 'arriba'
        : Math.abs(dx) >= Math.abs(dy)
          ? dx >= 0
            ? 'a la derecha'
            : 'a la izquierda'
          : dy >= 0
            ? 'abajo'
            : 'arriba';
  return `muro ${orient} ${lado} de ${ref}`;
}

/** Motor mínimo para el análisis de muros sobre un doc guardado: solo lee guideLines, ramales, scaleM y pxToM. */
function engineDeDoc(guideLines: MuroLike[], ramales: unknown[], scaleM: number): IPlanoEngineCore {
  return {
    guideLines,
    ramales,
    scaleM,
    pxToM: (p: number) => pxToM(scaleM, p),
  } as unknown as IPlanoEngineCore;
}

/** Evalúa UN piso contra las 4 reglas (mínimo, DMR, S máximo, L máximo) y empuja sus incidencias. */
function evaluarPisoRci(ctx: PisoRciCtx, out: IncidenciaRci[]): void {
  const mPorPx = factorMPorPx(ctx.scaleM);
  const muros = ctx.muros.filter((g) => g.esMuro && g.pts && g.pts.length >= 2);
  for (const r of ctx.ramales) {
    const pts = r.pts as number[][];
    const lbl = r.label || r.id || '';
    // MÍNIMO por centro de rociador: una incidencia por rociador pegado (< 0,10 m) a cualquier
    // muro. Se compara lo que SE LEE (2 decimales): 0,0999 m se muestra «0,10» → cumple.
    const muroCercano = (p: number[]): MuroLike | undefined =>
      muros.reduce<MuroLike | undefined>(
        (mejor, g) =>
          !mejor ||
          distToPolyline(p, g.pts as number[][]) < distToPolyline(p, mejor.pts as number[][])
            ? g
            : mejor,
        undefined,
      );
    const violadores = centrosRociadorDe(r)
      .map((c) => ({
        ...c,
        dPx: Math.min(...muros.map((g) => distToPolyline(c.pt, g.pts as number[][]))),
      }))
      .filter((c) => bajoMinimo(c.dPx * mPorPx, MIN_MURO_M));
    for (const c of violadores)
      out.push({
        piso: ctx.piso,
        elemento: `${lbl} · ${c.lbl}`,
        regla: 'Distancia mínima a muro',
        medida: round2(c.dPx * mPorPx),
        limite: MIN_MURO_M,
        detalle: describeMuro(r, muroCercano(c.pt)?.pts as number[][] | undefined, c.pt),
      });
    // DMR direccional por ramal (reusa el chequeo EN VIVO): si el trazo entero quedó pegado a
    // un muro, ese aviso de mínimo ya salió arriba — se repite la DMR contra los DEMÁS muros
    // (pegarse a un muro CUMPLE la DMR, que es un máximo, y no debe tapar violaciones reales).
    if (muros.length > 0) {
      const an = analizarMurosTrazo(ctx.engineDe(muros), pts, ctx.dmM);
      const anM = an.dPx * mPorPx;
      if (an.tipo === 'minima') {
        if (violadores.length === 0 && bajoMinimo(anM, MIN_MURO_M))
          out.push({
            piso: ctx.piso,
            elemento: lbl,
            regla: 'Distancia mínima a muro',
            medida: round2(anM),
            limite: MIN_MURO_M,
            detalle: describeMuro(r, an.arista),
          });
        // Muros que YA se leen dentro del mínimo no se repiten para la DMR (pegarse cumple).
        const restantes = muros.filter(
          (g) => !bajoMinimo(distPoli(g.pts as number[][], pts) * mPorPx, MIN_MURO_M),
        );
        if (restantes.length > 0) {
          const an2 = analizarMurosTrazo(ctx.engineDe(restantes), pts, ctx.dmM);
          if (an2.tipo === 'dmr' && supera(an2.dPx * mPorPx, ctx.dmM))
            out.push({
              piso: ctx.piso,
              elemento: lbl,
              regla: 'Distancia máxima a muro (DMR)',
              medida: round2(an2.dPx * mPorPx),
              limite: ctx.dmM,
              detalle: describeMuro(r, an2.arista, an2.punto),
            });
        }
      } else if (an.tipo === 'dmr' && supera(anM, ctx.dmM)) {
        out.push({
          piso: ctx.piso,
          elemento: lbl,
          regla: 'Distancia máxima a muro (DMR)',
          medida: round2(anM),
          limite: ctx.dmM,
          detalle: describeMuro(r, an.arista, an.punto),
        });
      }
    }
    // S como MÁXIMO entre rociadores vecinos del ramal (lo que se lee igual al límite cumple).
    if (ctx.sM != null) {
      const peor = huecoMaxS(r, rociadorFluye);
      if (peor && supera(peor.hueco * mPorPx, ctx.sM))
        out.push({
          piso: ctx.piso,
          elemento: lbl,
          regla: 'Separación entre rociadores (S)',
          medida: round2(peor.hueco * mPorPx),
          limite: ctx.sM,
        });
    }
  }
  // S MÍNIMO entre CUALQUIER pareja de rociadores del piso (NFPA 13: 1,80 m entre centros, no
  // solo vecinos del mismo ramal: dos ramales intercalados también cuentan). Se guarda el peor
  // par por pareja de ramales. Se compara el valor MEDIDO con tolerancia numérica (no el
  // redondeado): 1,799 m NO cumple el mínimo de 1,80 aunque se muestre «1,80».
  const rocTodos = ctx.ramales.flatMap((r) =>
    centrosRociadorDe(r).map((c) => ({
      ...c,
      ramal: r.label || r.id || '',
    })),
  );
  const minRocPx = 1.8 / mPorPx;
  for (const v of peoresParejasBajoMinimo(rocTodos, minRocPx, TOL_M / mPorPx))
    out.push({
      piso: ctx.piso,
      elemento: `${v.a} ↔ ${v.b}`,
      regla: 'Separación mínima entre rociadores',
      medida: v.d * mPorPx,
      limite: 1.8,
    });
  // L como MÁXIMO: por CADA rociador, la ramal PARALELA más cercana a cada LADO; manda el peor
  // hueco a lo largo del ramal (no solo la distancia mínima entre dos polilíneas). Cubre ambos
  // lados y varios vecinos: un ramal de en medio no tapa el hueco de la otra banda.
  if (ctx.lM != null && ctx.lM > 0) {
    const conRoc = ctx.ramales.filter(
      (r) => centrosRociadorDe(r).length > 0 && !!r.pts && (r.pts as number[][]).length >= 2,
    );
    const peorPar = new Map<string, { d: number; a: RamalRciIn; b: RamalRciIn }>();
    for (const a of conRoc) {
      const aPts = a.pts as number[][];
      for (const c of centrosRociadorDe(a)) {
        const dir = direccionEnPunto(aPts, c.pt);
        if (!dir) continue;
        const mejor: Record<'izq' | 'der', { d: number; b: RamalRciIn } | null> = {
          izq: null,
          der: null,
        };
        for (const b of conRoc) {
          if (b === a) continue;
          const bPts = b.pts as number[][];
          if (!sonParalelas(aPts, bPts)) continue;
          // Solo cuenta la separación PERPENDICULAR: si la proyección del rociador cae fuera
          // del recorrido del vecino, el punto más cercano es su punta y la distancia sería
          // una diagonal (un ramal corto bloqueaba el cierre aunque cumpliera L).
          const { q, dentro } = puntoMasCercanoEnPoli(c.pt, bPts);
          if (!dentro) continue;
          const d = Math.hypot(q[0] - c.pt[0], q[1] - c.pt[1]);
          const cross = dir[0] * (q[1] - c.pt[1]) - dir[1] * (q[0] - c.pt[0]);
          if (Math.abs(cross) < 1e-9) continue;
          const lado = cross > 0 ? 'izq' : 'der';
          if (!mejor[lado] || d < mejor[lado].d) mejor[lado] = { d, b };
        }
        for (const lado of ['izq', 'der'] as const) {
          const m = mejor[lado];
          // Lo que se LEE igual al límite cumple: 3,5304 m vs L 3,53 no reporta.
          if (!m || !supera(m.d * mPorPx, ctx.lM)) continue;
          const clave = [a.id || a.label, m.b.id || m.b.label].sort().join('|');
          const prev = peorPar.get(clave);
          if (!prev || m.d > prev.d) peorPar.set(clave, { d: m.d, a, b: m.b });
        }
      }
    }
    for (const [, v] of peorPar)
      out.push({
        piso: ctx.piso,
        elemento: `${v.a.label || v.a.id || ''} ↔ ${v.b.label || v.b.id || ''}`,
        regla: 'Separación entre ramales (L)',
        medida: v.d * mPorPx,
        limite: ctx.lM,
      });
  }
}

/**
 * Verificación RCI al «Cerrar dibujo»: revisa el piso ACTIVO con el estado vivo del engine y los
 * DEMÁS planos confirmados con su doc guardado, y devuelve la lista de incidencias de muros y
 * separaciones (resumen modal; NO alerta en paso). onAlertHandler queda reservado — el resultado
 * se devuelve como lista y el que llama decide cómo mostrarlo.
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
      piso: pisoDePlan(planActivo, activoKey),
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
        piso: pisoDePlan(plan, key),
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
