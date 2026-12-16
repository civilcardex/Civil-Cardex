import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';

/** ¿El valor del accesorio es un ROCIADOR que fluye? (NF = no fluye, se excluye del conteo).
 *  El marcador NF va justo antes del '#' en cualquier tipo ('rociadorNF#3',
 *  'rociadorMontanteNF#5'). */
export function rociadorFluye(v: string | undefined): boolean {
  return !!v && /rociador/i.test(v) && !/NF(?:#|$)/.test(v);
}

/** Fija el estado «Fluye» de UN rociador sin tocar su tipo ni su consecutivo ROC-N. El flag NF
 *  va justo antes del '#'. Ej: 'rociadorMontante#7' + false → 'rociadorMontanteNF#7'; el número
 *  7 no cambia, aunque el rociador deje de contarse para el cálculo. */
export function fijarFluyeRociador(v: string, fluye: boolean): string {
  const [base, num] = v.split('#');
  const tipo = base.replace(/NF$/, '');
  if (!/rociador/i.test(tipo)) return v;
  return `${tipo}${fluye ? '' : 'NF'}${num ? `#${num}` : ''}`;
}

/** ¿Se pintan los círculos guía de radio S de ESTE ramal? APAGADOS por defecto: solo se
 *  pintan con `circulosOcultos = false` explícito (el usuario los mostró); sin flag o en
 *  true quedan ocultos. Ej: ramal nuevo sin flag → sin círculos hasta mostrarlos. */
export function circulosVisiblesDe(r: PlanoRamal | null | undefined): boolean {
  return r?.circulosOcultos === false;
}

/** Etiqueta ROC-N de un rociador de extremo (inicio/fin), sacada de su consecutivo `#`.
 *  Ej: 'rociadorMontante#7' → 'ROC-7'. null si el accesorio no es un rociador numerado. */
export function numeroRociador(v: string | undefined): string | null {
  const m = /^(?:rociador(?:NF)?|rociador(?:Montante|Seco|Oculto|Area)(?:NF)?)#(\d+)$/.exec(
    String(v || ''),
  );
  return m ? `ROC-${m[1]}` : null;
}

/** ¿Este RAMAL tiene al menos un rociador sembrado? (base 'rociador'/'rociadorMontante' en
 *  extremos y accMed, con o sin NF ni # — la misma detección del renderer de círculos S).
 *  Ej: el botón «Ocultar círculos S» solo aparece con el ramal seleccionado con rociadores. */
export function ramalConRociadores(r: PlanoRamal | undefined | null): boolean {
  if (!r || r.net !== 'rci') return false;
  const esRoc = (v: unknown): boolean => {
    const base = String(v || '')
      .split('#')[0]
      .replace(/NF$/, '');
    return base === 'rociador' || base === 'rociadorMontante';
  };
  return (
    esRoc(r.accesorioInicio) ||
    esRoc(r.accesorioFin) ||
    Object.values(r.accMed || {}).some((v) => esRoc(String(v)))
  );
}

/** Centros (px del plano) de los rociadores de un ramal: extremos y accMed marcados rociador.
 *  Misma detección que el renderer de círculos S. Ej: accMed1='rociadorNF#13' → pts[1]. */
function centrosRociadorPx(r: PlanoRamal): number[][] {
  const pts = r.pts || [];
  const esRoc = (v: unknown): boolean => {
    const base = String(v || '')
      .split('#')[0]
      .replace(/NF$/, '');
    return base === 'rociador' || base === 'rociadorMontante';
  };
  const out: number[][] = [];
  if (esRoc(r.accesorioInicio) && pts[0]) out.push(pts[0]);
  if (esRoc(r.accesorioFin) && pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  for (const [k, v] of Object.entries(r.accMed || {})) {
    const m = /^accMed(\d+)$/.exec(k);
    if (m && esRoc(v) && pts[+m[1]]) out.push(pts[+m[1]]);
  }
  return out;
}

/** Ramales cuyos círculos S son el MISMO dibujo que los de r: él mismo, copias con su id (duplicados legacy del motor) y ramales con un rociador en la MISMA posición (una conexión comparte el vértice).
 * Alternar desde uno debe alcanzarlos a todos o el círculo compartido sigue visible. Ej: RRCI3 y RRCI4 con ROC-13 en común → ambos.
 */
export function ramalesDelMismoRociador(engine: IPlanoEngineCore, r: PlanoRamal): PlanoRamal[] {
  const centros = centrosRociadorPx(r);
  const comparte = (otros: number[][]): boolean =>
    centros.some((p) => otros.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.5));
  return engine.ramales.filter((o) => {
    if (o.net !== 'rci') return false;
    if (o.id === r.id) return true;
    return comparte(centrosRociadorPx(o));
  });
}

/** Valor guardado al CREAR un rociador: entra como «No fluye» hasta que el usuario lo active.
 *  Ej: elegir «Rociador montante» guarda 'rociadorMontanteNF' (y luego el consecutivo '#N'). */
export function valorRociadorNuevo(accId: string): string {
  return /rociador/i.test(accId) && !/NF(?:#|$)/.test(accId) ? `${accId}NF` : accId;
}

/** ¿El texto de Inicio/Fin de un ramal rci (Red Contra Incendio) es solo una ETIQUETA DE ROCIADOR («Rociador #1», «rociadorNF#3», «ROC-7»)? Esos no se pintan ni como rótulo ni en columnas de recorrido: su identificador es el glifo ROC-N.
 * Ej: esEtiquetaRociador("ROCIADOR#1") → true · ("Eje F") → false.
 */
export function esEtiquetaRociador(texto: string | undefined): boolean {
  return /^\s*(?:rociador(?:\s*(?:montante|seco|oculto|area))?\s*(?:nf)?|roc)\s*#?\s*-?\s*\d*\s*$/i.test(
    String(texto || ''),
  );
}

/** Distancia en px entre rociadores VECINOS a lo largo de un ramal (orden vértice): devuelve
 *  el hueco MÁS GRANDE y la pareja de etiquetas que lo causa — null si hay < 2 rociadores. */
export function huecoMaxS(
  r: {
    pts?: number[][];
    accesorioInicio?: string;
    accesorioFin?: string;
    accMed?: Record<string, string>;
  },
  esRoc: (v: string | undefined) => boolean,
): { hueco: number; de: string; a: string } | null {
  const pts = r.pts || [];
  const posiciones: Array<{ d: number; lbl: string }> = [];
  if (esRoc(r.accesorioInicio)) posiciones.push({ d: 0, lbl: 'cabeza' });
  const dists: number[] = [0];
  for (let i = 1; i < pts.length; i++)
    dists.push(dists[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  for (const [k, v] of Object.entries(r.accMed || {})) {
    const m = k.match(/^accMed(\d+)$/);
    if (!m || !esRoc(v)) continue;
    posiciones.push({ d: dists[+m[1]] ?? 0, lbl: `ROC-${v.split('#')[1] || '?'}` });
  }
  if (esRoc(r.accesorioFin)) posiciones.push({ d: dists[dists.length - 1] ?? 0, lbl: 'cola' });
  if (posiciones.length < 2) return null;
  posiciones.sort((a, b) => a.d - b.d);
  let peor: { hueco: number; de: string; a: string } | null = null;
  for (let i = 1; i < posiciones.length; i++) {
    const hueco = posiciones[i].d - posiciones[i - 1].d;
    if (!peor || hueco > peor.hueco)
      peor = { hueco, de: posiciones[i - 1].lbl, a: posiciones[i].lbl };
  }
  return peor;
}
