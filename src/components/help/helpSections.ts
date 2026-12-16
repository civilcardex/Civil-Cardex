import type { GUIA_TYPE, GuiaGrupo } from './helpGuideTypes.tsx';
import { GUIA_FLOW } from './helpGuideFlow.tsx';
import { GUIA_MANAGER } from './helpGuideManager.tsx';
import { GUIA_RECORTE } from './helpGuideCrop.tsx';

// Resolución de guía y estado abierto de secciones del panel de ayuda.
// Sin lectura de almacenamiento al importar: sessionStorage solo se toca
// dentro de las funciones, perezosamente y con try/catch.

/** Guía fusionada por clave de contexto: flow + manager + recorte (el editor de recorte publica su propia clave 'cf:recorte'). */
export const GUIA: GUIA_TYPE = {
  ...GUIA_FLOW,
  ...GUIA_MANAGER,
  // El editor de recorte publica su propio contexto (cf:recorte): su Ayuda muestra esta
  // misma sección colapsable, y el «REPETIR TOUR» del pie lanza el tour del recorte.
  'cf:recorte': [{ titulo: GUIA_RECORTE.titulo, items: GUIA_RECORTE.items }],
};

/** Busca la guía por prefijos: si la clave no existe, quita el último segmento ':' hasta encontrar (ej: cf:redes:vent → cf:redes). Devuelve también la clave que sí existió (para el pie contextual). */
export function resolverClaveGuia(key: string): string {
  let k = key;
  while (k && !GUIA[k]) {
    const i = k.lastIndexOf(':');
    if (i < 0) break;
    k = k.slice(0, i);
  }
  return k;
}

/** Minúsculas sin acentos para buscar (NFD + marcas combinantes fuera). Ej: 'Ventilación' → 'ventilacion'. */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Títulos guardados en sessionStorage para la clave (null si no hay nada o el JSON está corrupto). */
function leerAbiertosGuardados(key: string): string[] | null {
  try {
    const raw = sessionStorage.getItem(`ayuda:abiertos:${key}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string') : null;
  } catch {
    return null;
  }
}

/** Persiste los títulos abiertos de la clave (JSON string[]); sin almacenamiento no pasa nada. */
export function persistirAbiertos(keyCtx: string, open: Record<string, boolean>): void {
  try {
    const titulos = Object.entries(open)
      .filter(([, v]) => v)
      .map(([k]) => k.replace(/^guia:/, ''));
    sessionStorage.setItem(`ayuda:abiertos:${keyCtx}`, JSON.stringify(titulos));
  } catch {
    /* sin almacenamiento: los acordeones solo viven en memoria */
  }
}

/** Estado inicial de acordeones: lo guardado manda; si no, el grupo focoGrupo o el primer grupo con título. */
export function abiertosIniciales(
  keyCtx: string,
  guia: GuiaGrupo[],
  focoGrupo?: string,
): Record<string, boolean> {
  const guardados = leerAbiertosGuardados(keyCtx);
  if (guardados) {
    const rec: Record<string, boolean> = {};
    guardados.forEach((t) => {
      rec[`guia:${t}`] = true;
    });
    return rec;
  }
  const conTitulo = guia.filter((g) => g.titulo);
  const elegido = (focoGrupo && conTitulo.find((g) => g.titulo === focoGrupo)) || conTitulo[0];
  return elegido ? { [`guia:${elegido.titulo}`]: true } : {};
}
