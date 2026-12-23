/** Persistencia y reglas de la selección «Redes a descargar» y de la configuración de memorias
 *  del Informe: redes y tablas excluidas en localStorage, con migración del formato viejo.
 *  Ej: excluir la red san (`san`) la saca de planos y memoria con todas sus tablas. */

/** Clave local de las redes/tablas excluidas de memoria y planos (una sola selección). */
export const EXCLUIDAS_KEY = 'civilflow_inf_memoria_excluidas_v1';

/** Selección persistida: redes excluidas (planos) y tablas excluidas (`red|título`, memoria). */
export interface Exclusiones {
  redes: string[];
  tablas: string[];
}

/** Tablas de memoria agrupadas por red: `id` = `red|título`, como las guarda la selección. */
export interface RedTablas {
  red: string;
  tablas: { id: string; titulo: string }[];
}

/** Lee la selección guardada; el formato viejo (array de redes) se migra sin perder nada.
 *  Ej: `["san"]` → `{ redes: ['san'], tablas: [] }`. */
export function leerExclusiones(storage?: Pick<Storage, 'getItem'>): Exclusiones {
  try {
    const raw = (storage ?? localStorage).getItem(EXCLUIDAS_KEY);
    if (!raw) return { redes: [], tablas: [] };
    const x = JSON.parse(raw) as unknown;
    if (Array.isArray(x)) return { redes: x as string[], tablas: [] };
    const o = (x || {}) as Partial<Exclusiones>;
    return {
      redes: Array.isArray(o.redes) ? o.redes : [],
      tablas: Array.isArray(o.tablas) ? o.tablas : [],
    };
  } catch {
    return { redes: [], tablas: [] };
  }
}

/** Guarda la selección en localStorage; si el navegador la bloquea, la selección sigue viva en memoria. */
export function persistirExclusiones(e: Exclusiones, storage?: Pick<Storage, 'setItem'>): void {
  try {
    (storage ?? localStorage).setItem(EXCLUIDAS_KEY, JSON.stringify(e));
  } catch {
    /* la selección sigue viva en memoria */
  }
}

/** Marca o desmarca una red completa: al excluirla excluye todas sus tablas; al incluirla las limpia.
 *  Ej: excluir `san` con tablas `san|Redes` y `san|Bajantes` → redes ['san'], tablas ambas. */
export function alternarRed(args: {
  red: string;
  incluir: boolean;
  redesExcluidas: ReadonlySet<string>;
  tablasExcluidas: ReadonlySet<string>;
  tablasDeRed: readonly { id: string }[];
}): Exclusiones {
  const { red, incluir, redesExcluidas, tablasExcluidas, tablasDeRed } = args;
  const ids = tablasDeRed.map((t) => t.id);
  const nr = new Set(redesExcluidas);
  const nt = new Set(tablasExcluidas);
  if (incluir) {
    nr.delete(red);
    for (const id of ids) nt.delete(id);
  } else {
    nr.add(red);
    for (const id of ids) nt.add(id);
  }
  return { redes: [...nr], tablas: [...nt] };
}

/** Marca o desmarca una tabla (`red|título`): al volver a marcarla reactiva su red, porque si no
 *  la red seguía excluida al exportar. Ej: incluir `san|Redes` borra `san` de redes excluidas. */
export function alternarTabla(args: {
  id: string;
  incluir: boolean;
  redesExcluidas: ReadonlySet<string>;
  tablasExcluidas: ReadonlySet<string>;
}): Exclusiones {
  const { id, incluir, redesExcluidas, tablasExcluidas } = args;
  const nt = new Set(tablasExcluidas);
  const nr = new Set(redesExcluidas);
  if (incluir) {
    nt.delete(id);
    // Volver a marcar una tabla reactiva su red: si no, la red seguía excluida al exportar.
    nr.delete(id.split('|')[0]);
  } else {
    nt.add(id);
  }
  return { redes: [...nr], tablas: [...nt] };
}

/** Selecciona o excluye todas las redes y tablas del inventario de una sola vez.
 *  Ej: con redesOpciones ['san','af'] e incluir=false → ambas redes y todas sus tablas excluidas. */
export function seleccionarTodo(args: {
  incluir: boolean;
  redesOpciones: readonly string[];
  redesTablas: readonly RedTablas[];
}): Exclusiones {
  const { incluir, redesOpciones, redesTablas } = args;
  const nr = incluir ? new Set<string>() : new Set(redesOpciones);
  const nt = incluir
    ? new Set<string>()
    : new Set(redesTablas.flatMap((r) => r.tablas.map((t) => t.id)));
  return { redes: [...nr], tablas: [...nt] };
}

/** Agrupa las tablas de memoria por red (sin rci (Contra Incendio), que se configura por capítulos)
 *  y arma el id `red|título` de cada una. Ej: 5 tablas san → un grupo red 'san' con 5 tablas. */
export function construirRedesTablas(
  memoriaTodas: readonly { red?: string; title: string }[],
): RedTablas[] {
  const m = new Map<string, { id: string; titulo: string }[]>();
  for (const t of memoriaTodas) {
    if (!t.red || t.red === 'rci') continue;
    const arr = m.get(t.red) || [];
    arr.push({ id: `${t.red}|${t.title}`, titulo: t.title });
    m.set(t.red, arr);
  }
  return [...m.entries()].map(([red, tablas]) => ({ red, tablas }));
}

/** Redes sin ninguna tabla marcada: también quedan fuera de los planos.
 *  Ej: san con sus 5 tablas excluidas → Set(['san']). */
export function redesSinTablas(
  redesTablas: readonly RedTablas[],
  excluidasTablas: ReadonlySet<string>,
): Set<string> {
  return new Set(
    redesTablas
      .filter((r) => r.tablas.length && r.tablas.every((t) => excluidasTablas.has(t.id)))
      .map((r) => r.red),
  );
}
