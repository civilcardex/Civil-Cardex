/** Número es-CO (miles con punto, decimales con coma) a `d` decimales; "—" si no es finito.
 *  El formato del HTML de referencia RCI: 1066.2 → "1.066,20" (toFixed daría "1066.20").
 *  Ej: fmtEs(37.704) === "37,70"; fmtEs(NaN) === "—". */
export const fmtEs = (x: unknown, d = 2): string =>
  typeof x === 'number' && isFinite(x)
    ? x.toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d })
    : '—';

/** Convierte un campo de entrada ("", null, número) en número; null si no es usable. Acepta
 *  miles es-CO bien agrupados con coma decimal («1.066,20» = 1066,2) y decimales con punto
 *  o coma («4,3» y «4.3» = 4,3); rechaza grupos mal formados («3.5,2»), formato en-US
 *  («1,234.56»), exponentes, infinitos y texto. Ej: parseNumEs('−2,5') = −2,5. */
export function parseNumEs(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? (v === 0 ? 0 : v) : null;
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (s === '') return null;
  if (s.includes(',')) {
    /* Coma = decimal único y último: a su izquierda solo entero plano o miles con punto
     * bien agrupados (1-3 dígitos y grupos de 3); fracción solo dígitos. */
    const m = /^([+\-−]?)(\d{1,3}(?:\.\d{3})+|\d+)?,(\d*)$/.exec(s);
    if (!m || (m[2] === undefined && m[3] === '')) return null;
    const signo = m[1] === '−' ? '-' : m[1];
    const entero = m[2] ? m[2].replace(/\./g, '') : '0';
    const n = Number(`${signo}${entero}${m[3] ? `.${m[3]}` : ''}`);
    return Number.isFinite(n) ? (n === 0 ? 0 : n) : null;
  }
  /* Sin coma: decimal con punto único, entero plano o .5/5. — nada más. */
  if (!/^[+\-−]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return null;
  const n = Number(s.replace('−', '-'));
  return Number.isFinite(n) ? (n === 0 ? 0 : n) : null;
}

/** Texto de un campo numérico de entrada ya guardado: coma decimal a 2 decimales si el
 *  texto trae un número válido según parseNumEs; si no, el texto tal cual. Ej: fmtEntradaNum('5.3')
 *  === '5,30'; fmtEntradaNum('') === ''; fmtEntradaNum('3.5,2') === '3.5,2'. */
export const fmtEntradaNum = (v: string): string => {
  if (v.trim() === '') return v;
  const n = parseNumEs(v);
  return n === null ? v : fmtEs(n);
};
