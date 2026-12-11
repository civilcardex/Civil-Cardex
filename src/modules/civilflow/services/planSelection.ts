/** Selección, orden y guardas de restauración de planos (funciones puras que consume
 *  PlansContext): a qué plano marcar cargando/ok/fallido, qué metas guardar sin perder las
 *  de los PDFs que aún no llegaron y cuándo una descarga tardía NO debe publicar el plano
 *  (retirado por el usuario o duplicado). Ej: si el usuario quita el plano 3 mientras baja,
 *  `agregarSiAusente(prev, item3, retirados)` devuelve `prev` intacto. Extraído de
 *  PlansContext sin cambio de comportamiento — mismos retornos y mismas referencias. */
import type { PlanMeta } from '../lib/shared/projectTypes.ts';
import type { PlanFallido } from './planMetaUnion.ts';

/** Estado de avance de la restauración por plano: ids en vuelo + fallidos con su motivo.
 *  Ej: { cargando: [3], fallidos: [{ id: 4, motivo: 'descarga', ... }] }. */
export interface PlanRestoreState {
  cargando: number[];
  fallidos: PlanFallido[];
}

/** Quita el binario de cada plano vivo y deja solo su meta (lo que se persiste guarda la meta,
 *  nunca el File). Ej: [{ id: 1, file, name: 'a.pdf' }] → [{ id: 1, name: 'a.pdf' }]. */
export function metasDesdePlanes<T extends PlanMeta>(planes: readonly T[]): PlanMeta[] {
  return planes.map((p) => {
    if ('file' in p) {
      const { file: _file, ...meta } = p as T & { file?: unknown };
      return meta as unknown as PlanMeta;
    }
    return p;
  });
}

/** Meta de un plano + su PDF → plano vivo (mismo mapeo en restauración nube y reintento).
 *  `nombre` por defecto es el de la meta; la restauración LOCAL pasa el del archivo.
 *  Ej: planItemDeMeta(metaConNameViejo, file) conserva meta.name; con file.name, el del disco. */
export function planItemDeMeta(m: PlanMeta, file: File, nombre: string = m.name) {
  return {
    id: m.id,
    file,
    name: nombre,
    nivel: m.nivel,
    scale: m.scale,
    status: m.status,
    origen: m.origen,
    factorX: m.factorX || null,
    factorY: m.factorY || null,
    calGlobal: m.calGlobal || null,
    definedScale: m.definedScale || null,
  };
}

/** ¿Es un PDF subible? Por tipo MIME o por extensión `.pdf` (sin importar caja).
 *  Ej: esArchivoPdf({ type: '', name: 'PLANO.PDF' }) → true. */
export function esArchivoPdf(f: { type: string; name?: string }): boolean {
  return f.type === 'application/pdf' || f.name?.toLowerCase().endsWith('.pdf') || false;
}

/** Marca un plano como «descargando» (sin duplicar el id si ya estaba en vuelo).
 *  Ej: conCargando({ cargando: [1], fallidos: [] }, 1) devuelve el mismo estado. */
export function conCargando(state: PlanRestoreState, id: number): PlanRestoreState {
  return state.cargando.includes(id) ? state : { ...state, cargando: [...state.cargando, id] };
}

/** Saca un plano de la lista de «descargando» sin tocar los fallidos.
 *  Ej: descarga cancelada por retirado → sinCargando solo limpia el id en vuelo. */
export function sinCargando(state: PlanRestoreState, id: number): PlanRestoreState {
  return { ...state, cargando: state.cargando.filter((x) => x !== id) };
}

/** Marca un plano como restaurado: sale de «descargando» y de fallidos.
 *  Ej: el plano 6 que por fin bajó deja de aparecer como fallido con REINTENTAR. */
export function conOk(state: PlanRestoreState, id: number): PlanRestoreState {
  return {
    cargando: state.cargando.filter((x) => x !== id),
    fallidos: state.fallidos.filter((f) => f.id !== id),
  };
}

/** Registra un fallo de restauración con su meta completa: reemplaza el fallido previo del
 *  mismo id o anexa uno nuevo, y saca el id de «descargando».
 *  Ej: reintentar y que la descarga vuelva a caer → un solo fallido, con el motivo nuevo. */
export function conFallido(state: PlanRestoreState, meta: PlanFallido): PlanRestoreState {
  return {
    cargando: state.cargando.filter((x) => x !== meta.id),
    fallidos: state.fallidos.some((f) => f.id === meta.id)
      ? state.fallidos.map((f) => (f.id === meta.id ? meta : f))
      : [...state.fallidos, meta],
  };
}

/** Borrado explícito: el plano sale de «descargando» y de fallidos (la única vía que quita
 *  la meta de la unión guardada). Ej: quitar el 6 fallido → ya no se reintenta ni se guarda. */
export function sinPlanDeRestauracion(state: PlanRestoreState, id: number): PlanRestoreState {
  return {
    cargando: state.cargando.filter((x) => x !== id),
    fallidos: state.fallidos.filter((f) => f.id !== id),
  };
}

/** Publica un plano recién bajado SOLO si no fue retirado mientras bajaba y no está ya en la
 *  lista. Devuelve la MISMA referencia si no publica (sin re-render vacío).
 *  Ej: retirados {3} + agregarSiAusente([1], plano3, retirados) → [1] sin el 3. */
export function agregarSiAusente<T extends { id: number }>(
  prev: T[],
  item: T,
  retirados?: ReadonlySet<number>,
): T[] {
  return retirados?.has(item.id) || prev.some((p) => p.id === item.id) ? prev : [...prev, item];
}

/** Anexa un lote de planos que llegaron tarde (restauración local) saltando los ids ya
 *  presentes, en el orden del lote. Siempre devuelve una lista nueva (copia de `prev`).
 *  Ej: prev [1] + lote [1, 2] → [1, 2] (el 1 no se duplica). */
export function agregarLoteSiAusentes<T extends { id: number }>(prev: T[], items: T[]): T[] {
  const next = [...prev];
  for (const item of items) {
    if (next.some((p) => p.id === item.id)) continue;
    next.push(item);
  }
  return next;
}

/** Arma los planos vivos desde las metas locales y los archivos ya leídos de IndexedDB:
 *  conserva el orden de las metas y omite las que aún no tienen archivo. El nombre sale del
 *  ARCHIVO leído (no de la meta), igual que la restauración local original.
 *  Ej: metas [1, 2] con archivo solo en el 2 → [plano2 con file.name]. */
export function restauradosDesdeMetas(
  metas: PlanMeta[],
  archivos: readonly (File | null)[],
): ReturnType<typeof planItemDeMeta>[] {
  const restored: ReturnType<typeof planItemDeMeta>[] = [];
  for (let i = 0; i < metas.length; i++) {
    const file = archivos[i];
    const m = metas[i];
    if (file) restored.push(planItemDeMeta(m, file, file.name));
  }
  return restored;
}

/** Metas locales cuyo PDF aún no está en caché, en su orden (las que el sondeo en segundo
 *  plano sigue intentando resolver). Ej: metas [1, 2] con archivo solo en el 1 → [{ id: 2, m }]. */
export function faltantesDesdeMetas(
  metas: PlanMeta[],
  archivos: readonly (File | null)[],
): { id: number | string; m: PlanMeta }[] {
  const missing: { id: number | string; m: PlanMeta }[] = [];
  for (let i = 0; i < metas.length; i++) {
    if (!archivos[i]) missing.push({ id: metas[i].id, m: metas[i] });
  }
  return missing;
}

/** Quita de los pendientes los que acaban de resolverse (los ids se comparan como texto: en
 *  el sondeo local conviven ids numéricos y de cadena). Ej: pendientes [1, '2'] − {'2'} → [1]. */
export function pendientesTrasResueltos<T extends { id: number | string }>(
  pendientes: T[],
  resueltos: ReadonlySet<string>,
): T[] {
  return pendientes.filter((x) => !resueltos.has(String(x.id)));
}
