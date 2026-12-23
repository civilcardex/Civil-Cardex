/**
 * Lectura y formato de números de CivilManager: interpreta montos en formato local o
 * internacional y formatea miles/decimales para tablas. Ej: parseNumInput('1.234,56')
 * produce 1234.56 y fmt(1234.5) produce '1,234.50'.
 */

/** Lee el número completo. Ej: «1.234,56» y «1,234.56» producen 1234.56. */
export function parseNumInput(v: unknown, rejectAmbiguous = true): number | null {
  let s = String(v ?? '').trim();
  if (rejectAmbiguous && /^[+-]?[1-9]\d{0,2}[.,]\d{3}$/.test(s)) return null;
  if (/^[+-]?\d{1,3}([ \u00a0\u202f]\d{3})+([.,]\d+)?$/.test(s)) {
    s = s.replace(/[ \u00a0\u202f]/g, '').replace(',', '.');
  } else if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) && (s.includes(',') || /\..*\./.test(s))) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) && (s.includes('.') || /,.*,/.test(s))) {
    s = s.replace(/,/g, '');
  } else if (/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(s)) {
    s = s.replace(',', '.');
  } else {
    return null;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Lee números de cálculo y usa cero cuando no hay un valor numérico válido. Ej: «3,5» → 3.5. */
export function parseNum(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : (parseNumInput(v, false) ?? 0);
}

/** Formatea un número con separador de miles y d decimales (0-4) estilo en-US; NaN cae en 0 para no pintar "NaN" en la tabla. Ej: fmt(1234.5) -> "1,234.50". */
export function fmt(v: number, d = 2): string {
  const n = Number(v);
  return isNaN(n)
    ? (0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
    : n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
