/**
 * Franja RCI del visor: lee el espejo del estado vivo de RCI (Red Contra Incendio) para el
 * piso activo y escribe S (separación entre rociadores) / L (separación entre ramales) en la
 * TIPOLOGÍA BASE del piso, propagando a los herederos — la misma semántica que la tabla
 * «Pisos del edificio» de la pestaña RCI, pero sin salir del visor. Jamás recoloca geometría
 * (sembrarRociadores queda fuera de aquí): solo criterios.
 */
import { clasificar } from '../../lib/rci/index.ts';
import { HZ } from '../../lib/rci/tables.ts';
import { propagarCambioDeBase } from '../../utils/rci/rciTypes.ts';
import { emitRciVivoSaved } from '../../utils/fixtureEvents.ts';
import {
  getActiveProyectoId,
  loadFromStorage,
  saveToStorage,
} from '../../services/storageService.ts';
import { encolarSaveRci } from '../../services/rciSaveQueue.ts';
import { RCI_ESTADO_VIVO_KEY } from '../../constants/storage-keys.ts';
import { devError } from '../../../../utils/devError.ts';
import type { PisoRow, RciState, Tips, Tipologia } from '../../lib/rci/types.ts';

/** Todo lo que la franja del visor necesita de UN plano: su fila del espejo, las tipologías
 *  derivadas, la tipología del piso (grupo base) y los valores globales como placeholder.
 *  Ej: leerEstadoRci('12')?.tipologia?.roc.Nreq → «Requeridos: 4». */
export interface RciStripLectura {
  planId: string;
  est: RciState;
  fila: PisoRow;
  filaIdx: number;
  tips: Tips;
  /** Tipología (grupo) del piso; null si no calcula rociadores (ej: riesgo «Sin rociadores»). */
  tipologia: Tipologia | null;
  /** Nombre visible: «T1» en grupos automáticos o «TT1 · OFICINAS» en niveles tipo. */
  nombreTipologia: string;
  /** El planId tiene red en el espejo → el plano activo ES una planta RCI. */
  esRci: boolean;
  /** Globales del proyecto (est.roc) como texto: placeholder cuando la fila está vacía. */
  globalS: string;
  globalL: string;
}

/** Resultado de escribir S/L: `ok:true` SOLO si el guardado quedó CONFIRMADO en local
 *  y en servidor (edición aceptada + save confirmado, H-6); `ok:false` con el motivo
 *  si algo falló (fuera de rango, piso sin tipología, copia local o servidor caídos)
 *  — el llamador conserva el borrador del input y no limpia. El motivo va al title. */
export type RciStripEscritura =
  { ok: true; valor: number; nombreTipologia: string } | { ok: false; motivo: string };

/** Acepta coma o punto decimal: '3,5' → 3.5. Null si no parsea. */
function numDe(v: unknown): number | null {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Valor como texto de celda: vacío si falta (vacío = hereda la global). */
function txtDe(v: unknown): string {
  return v === undefined || v === null || v === '' ? '' : String(v);
}

function hzDe(riesgo: string): (typeof HZ)[string] {
  return HZ[riesgo] || HZ['Riesgo leve'];
}

/** clasificar blindado: un espejo viejo o a medio escribir no debe tumbar el visor. */
function tipsDe(est: RciState): Tips | null {
  try {
    return clasificar(est);
  } catch (e) {
    devError('rciStripState: espejo RCI con forma inesperada', e);
    return null;
  }
}

/**
 * Lee el espejo del estado vivo RCI para el plano activo y resuelve su tipología base.
 * Ej: leerEstadoRci('12') → { fila: {S: 4.3, …}, tipologia: {roc: {Nreq: 4}}, … };
 * null si no hay espejo o el planId no tiene fila (plano ajeno a RCI).
 */
export function leerEstadoRci(
  planIdRaw: string | number | null | undefined,
): RciStripLectura | null {
  const planId = planIdRaw != null ? String(planIdRaw) : '';
  if (!planId) return null;
  const est = loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null);
  /* El plano es RCI si tiene FILA en el espejo: por planId o por `planta` (el motor usa la
   * planta como clave de su red; espejos viejos pueden traer solo una de las dos). NO exigir
   * est.redes[planId]: una fila vieja o una clave distinta escondía la franja aunque el
   * piso fuera RCI (ped. usuario 2026-12-04). */
  const esMismoPiso = (r: { planId?: unknown; planta?: unknown }): boolean =>
    String(r.planId || '') === planId || String(r.planta || '') === planId;
  const rows = est?.pisos?.rows;
  const filaIdx = rows ? rows.findIndex(esMismoPiso) : -1;
  if (!est || !rows || filaIdx < 0) return null;
  /* Espejo a medio escribir (clasificar falló): la franja se retira en vez de tumbar el visor
     — misma salida que el camino de escritura de abajo. */
  const tips = tipsDe(est);
  if (!tips) return null;
  const gid = tips.tipOf[filaIdx] ?? null;
  const tipologia = gid ? (tips.groups.find((g) => g.id === gid) ?? null) : null;
  return {
    planId,
    est,
    fila: rows[filaIdx],
    filaIdx,
    tips,
    tipologia,
    nombreTipologia: tipologia
      ? tipologia.tipo
        ? `${tipologia.id} · ${tipologia.tipo}`
        : tipologia.id
      : '',
    esRci: true, // una fila del espejo con este planId = piso RCI (ver arriba)
    globalS: txtDe(est.roc?.S),
    globalL: txtDe(est.roc?.L),
  };
}

/** Aviso de la franja: el piso tiene salida de manguera definida pero ningún gabinete
 *  (GAB) dibujado en este plano — ninguna info sale del dibujo, solo se avisa (ped. usuario
 *  2026-12-10). Ej: salida='2½"' y gabDibujado=false → true. */
export function faltaGabineteDibujado(fila: { salida?: unknown }, gabDibujado: boolean): boolean {
  const salida = String(fila?.salida || '').trim();
  return salida !== '' && salida !== 'Ninguna' && !gabDibujado;
}

/**
 * Fusiona la copia de BD en el espejo vivo conservando las filas del proyecto abierto: las
 * ediciones locales recientes mandan y solo se añaden los pisos que falten. Las filas de otro
 * proyecto se descartan (el espejo es global en localStorage).
 * Ej: espejo con {planId:'2', S:9} sin guardar + BD con {planId:'3'} → quedan ambos.
 */
export function fusionarEspejoRci(
  actual: RciState | null,
  bd: RciState,
  planesDelProyecto: ReadonlySet<string>,
): RciState {
  const claveDe = (f: RciState['pisos']['rows'][number]): string => {
    const r = f as typeof f & { planId?: unknown };
    return String(r.planId ?? f.planta ?? '');
  };
  const vigentes = (actual?.pisos?.rows ?? []).filter((f) => planesDelProyecto.has(claveDe(f)));
  const existentes = new Set(vigentes.map(claveDe));
  const nuevas = (bd.pisos?.rows ?? []).filter((f) => !existentes.has(claveDe(f)));
  // Conservar la versión original de los pisos locales para detectar conflictos al guardar.
  if (
    bd.revisionLocal &&
    actual?.revisionLocal &&
    (actual.revisionLocal.cuenta !== bd.revisionLocal.cuenta ||
      actual.revisionLocal.proyecto !== bd.revisionLocal.proyecto)
  )
    return bd;
  return {
    ...bd,
    revisionLocal:
      vigentes.length && actual?.revisionLocal ? actual.revisionLocal : bd.revisionLocal,
    pisos: { ...bd.pisos, rows: [...vigentes, ...nuevas] },
  };
}

/** Rango válido de S/L por riesgo (NFPA 13, Tabla 19.2.3.1.1): S exige mínimo 1,8 m *  (separación mínima entre rociadores) y el máximo de la fila HZ del riesgo; L solo el
 *  máximo (el mínimo de 1,8 m se mide entre centros reales en el plano, no entre ramales).
 *  Igual que rangoDe() en RCIFloorsTable. Ej: riesgo leve → S máx 4,6 m. */
export function rangoSl(campo: 'S' | 'L', riesgo: string): { min?: number; max: number } {
  const hz = hzDe(riesgo);
  return campo === 'S' ? { min: 1.8, max: hz.s } : { max: hz.l };
}

/**
 * Escribe S o L desde la franja del visor EN LA TIPOLOGÍA BASE del piso del planId: valida
 * rango (S: 1,8 – máximo del riesgo; L: solo máximo), toca la fila ★ del «Nivel tipo» (o el piso
 * base del grupo automático), propaga a los herederos y refresca las celdas de los miembros del
 * grupo. Persiste espejo + BD y avisa con EV_RCI_VIVO_SAVED. Si la copia local o el
 * servidor rechazan (H-6), devuelve `ok:false` sin dar el guardado por hecho: el
 * llamador conserva el borrador del input y puede reintentar. Devuelve el motivo sin
 * escribir si algo falla (fuera de rango, piso sin tipología…). Ej: escribirSl('12','S','3,5').
 */
export async function escribirSl(
  planIdRaw: string | number | null | undefined,
  campo: 'S' | 'L',
  valorTxt: string,
): Promise<RciStripEscritura> {
  const planId = planIdRaw != null ? String(planIdRaw) : '';
  if (!planId) return { ok: false, motivo: 'Sin plano activo.' };
  const est = loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null);
  if (!est?.pisos?.rows?.length) {
    return { ok: false, motivo: 'El proyecto RCI no tiene estado vivo (abra la pestaña RCI).' };
  }
  const i = est.pisos.rows.findIndex((r) => String(r.planId || '') === planId);
  if (i < 0) return { ok: false, motivo: 'Este plano no tiene fila en «Pisos del edificio».' };
  const n = numDe(valorTxt);
  if (n === null) return { ok: false, motivo: `«${valorTxt}» no es un número — no se guarda.` };
  if (n <= 0) return { ok: false, motivo: 'El valor debe ser mayor que 0 — no se guarda.' };

  const tips = tipsDe(est);
  const gid = tips ? (tips.tipOf[i] ?? null) : null;
  const g = tips && gid ? (tips.groups.find((x) => x.id === gid) ?? null) : null;
  if (!tips || !g) {
    return {
      ok: false,
      motivo: 'Piso sin tipología (¿riesgo «Sin rociadores»?): no hay dónde escribir S/L.',
    };
  }

  /* La celda vive en la BASE del grupo (el ★ del «Nivel tipo», o el piso base del automático):
     los herederos copian de ahí, igual que editando la tabla de la pestaña RCI. */
  const b = g.base;
  const riesgoBase = est.pisos.rows[b]?.riesgo || est.pisos.rows[i].riesgo;
  const rg = rangoSl(campo, riesgoBase);
  if ((rg.min !== undefined && n < rg.min) || n > rg.max) {
    const maxTxt = String(rg.max).replace('.', ',');
    return {
      ok: false,
      motivo:
        rg.min !== undefined
          ? `Fuera de rango: mínimo ${String(rg.min).replace('.', ',')} y máximo ${maxTxt} — no se guarda.`
          : `Fuera de rango: máximo ${maxTxt} — no se guarda.`,
    };
  }

  const despues: RciState = {
    ...est,
    pisos: {
      ...est.pisos,
      rows: est.pisos.rows.map((r, j) => (j === b ? { ...r, [campo]: n } : r)),
    },
  };
  /* Propagación canónica del ★: los pisos del mismo «Nivel tipo» copian la celda cambiada. */
  const propagado = propagarCambioDeBase(est, despues, b);
  /* Miembros del grupo SIN «Nivel tipo» (agrupados por criterios): también actualizan su
     celda para que la tabla los muestre iguales y el grupo no se parta en dos tipologías. */
  const filas = propagado.pisos.rows.map((r, j) =>
    j !== b && g.pisos.includes(j) && numDe(r[campo]) !== n ? { ...r, [campo]: n } : r,
  );
  const final: RciState = { ...propagado, pisos: { ...propagado.pisos, rows: filas } };

  /* H-6: el resultado LOCAL manda primero — si la cuota (espacio de navegador) rechaza,
     no se emite ni se va al servidor; el borrador del input queda intacto. */
  const localOk = saveToStorage(RCI_ESTADO_VIVO_KEY, final, { sinDiario: true });
  if (!localOk) {
    return {
      ok: false,
      motivo: 'No se pudo guardar la copia local (almacenamiento lleno) — no se guarda.',
    };
  }
  emitRciVivoSaved();
  const proyectoId = getActiveProyectoId();
  if (!proyectoId) {
    return { ok: false, motivo: 'Sin proyecto activo — la edición local queda sin confirmar.' };
  }
  /* H-6: el remoto manda en la cola serial (H-5); si falla, `ok:false` — el input no
     se limpia y el usuario reintenta (el espejo local ya trae la edición). */
  const remotoOk = await encolarSaveRci(proyectoId, final);
  if (!remotoOk) {
    return {
      ok: false,
      motivo: 'No se pudo guardar en el servidor — reintente; la edición local se conserva.',
    };
  }

  return {
    ok: true,
    valor: n,
    nombreTipologia: g.tipo ? `${g.id} · ${g.tipo}` : g.id,
  };
}
