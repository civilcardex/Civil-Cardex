import { FRAC_CHAR_TO_DEC } from './diamInchesFromLabel.ts';

const DEC_KEYS = [0.5, 0.75, 0.25, 0.125, 0.375, 0.625, 0.875];
const FRAC: Record<number, string> = Object.fromEntries(
  Object.entries(FRAC_CHAR_TO_DEC)
    .filter(([, dec]) => DEC_KEYS.includes(dec))
    .map(([ch, dec]) => [dec, ch]),
);

/**
 * Formatea un número para las tablas (p. ej. 3.1416 con 2 decimales → '3.14'); si no hay dato muestra "—".
 * @param v - Valor a formatear.
 * @param d - Número de decimales (default 2).
 * @returns String formateado o "—".
 */
export const fmt = (v: unknown, d = 2) =>
  v == null || Number.isNaN(Number(v)) ? '—' : Number(v).toFixed(d);

/**
 * Fábrica de formateadores «número o guion» de las tablas técnicas: con
 * `exigirPositivo` (default) un valor ≤ 0 es «sin dato»; con false solo el 0 exacto.
 * `d` fija los decimales. Ej: `const fmtMca = fmtGuion(false); fmtMca(0)` → `'-'`.
 * @param exigirPositivo - ¿Solo valores > 0 tienen dato? (default true).
 * @param d - Número de decimales (default 2).
 * @returns Formateador número → string.
 */
export const fmtGuion =
  (exigirPositivo = true, d = 2) =>
  (v: number): string =>
    (exigirPositivo ? v > 0 : v !== 0) ? v.toFixed(d) : '—';

/**
 * Deja un nombre listo para usarlo como nombre de archivo (solo letras, dígitos,
 * espacios, guiones y guiones bajos; sin acentos ni símbolos raros).
 */
export function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9 _-]/g, '').trim();
}

/**
 * Pasa pulgadas decimales a la notación comercial de plomería (1.5 → '1-1/2"').
 * @param v - Valor en pulgadas decimales.
 * @returns String en pulgadas fraccionarias o "—" si ≤0.
 */
// Fracciones unicode → ASCII '3/4' + guion comercial en enteros mixtos ('1 ½' → '1-1/2').
const FRAC_ASCII: Record<string, string> = {
  '½': '1/2',
  '⅓': '1/3',
  '⅔': '2/3',
  '¼': '1/4',
  '¾': '3/4',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
};
/** Unicode a ASCII comercial ('½'→'1/2', '1 ½'→'1-1/2'; no-op si ya es ASCII). */
export function fracAscii(s: string): string {
  return s.replace(/(\d)?\s*[\u00a0]?([½⅓⅔¼¾⅛⅜⅝⅞])/g, (_m, ent: string | undefined, f: string) =>
    ent ? `${ent}-${FRAC_ASCII[f] ?? f}` : (FRAC_ASCII[f] ?? f),
  );
}

/**
 * Pulgadas decimales a notación comercial (1.5 -> '1-1/2"', 0.75 -> '3/4"', 2 -> '2"').
 * @param v diámetro en pulgadas decimales.
 * @returns la etiqueta con comilla; '—' si v <= 0 o no cae en fracción comercial.
 */
export function fmtPulg(v: number): string {
  if (!v || v <= 0) return '—';
  const ent = Math.floor(v);
  const dec = Math.round((v - ent) * 1000) / 1000;
  const frac = FRAC[dec];
  if (frac) return ent > 0 ? `${ent}-${fracAscii(frac)}"` : `${fracAscii(frac)}"`;
  if (dec === 0) return `${ent}"`;
  return `${v.toFixed(2)}"`;
}

/** Repara texto que se guardó doble-codificado (los símbolos raros tipo "â€"" o "Â½" vuelven a — y ½); lo que está limpio queda igual. */
// UTF-8 estricto nativo: la secuencia válida se decodifica, la inválida cae al byte CP1252.
const utf8Fatal = new TextDecoder('utf-8', { fatal: true });
// Glifos CP1252 de los bytes 0x80-0x9F EN ORDEN (€ ” …); los indefinidos conservan su
// control C1. Un literal compacto evita la tabla a mano y no depende de que el runtime
// tenga ICU para 'windows-1252' (Node sin ICU completo no lo implementa).
const CP1252_80_9F =
  '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f' +
  '\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';
const CP1252_BYTE = new Map<string, number>();
for (let i = 0; i < CP1252_80_9F.length; i++) CP1252_BYTE.set(CP1252_80_9F[i], 0x80 + i);

function charToByte(ch: string): number | null {
  const o = ch.charCodeAt(0);
  if (o < 0x100) return o;
  return CP1252_BYTE.get(ch) ?? null;
}

/** UTF-8 tolerante: cada secuencia válida se decodifica y el byte inválido se interpreta
 *  como CP1252 (así "â€\"" se repara a "—"). */
function lenientUtf8(bytes: number[]): string {
  const u8 = Uint8Array.from(bytes);
  let out = '';
  let i = 0;
  while (i < u8.length) {
    const b = u8[i];
    const len = b >= 0xf0 ? 4 : b >= 0xe0 ? 3 : b >= 0xc0 ? 2 : 1;
    if (i + len <= u8.length) {
      try {
        out += utf8Fatal.decode(u8.subarray(i, i + len));
        i += len;
        continue;
      } catch {
        /* secuencia inválida: el byte cae al fallback CP1252 */
      }
    }
    // Byte inválido: Latin-1 tal cual, salvo el bloque 0x80-0x9F que CP1252 redefine.
    out += b >= 0x80 && b <= 0x9f ? CP1252_80_9F[b - 0x80] : String.fromCharCode(b);
    i++;
  }
  return out;
}

/**
 * Repara texto doble-codificado ("â€\"" -> '—', "Â½" -> '½'); lo limpio pasa igual.
 * @param s texto posiblemente dañado (labels viejas, datos pegados de Excel).
 * @returns el texto con los bytes CP1252 re-decodificados como UTF-8 tolerante.
 */
export function sanitizeMojibake(s: string): string {
  if (!s) return s;
  let out = '';
  let run: number[] = [];
  const flush = () => {
    if (run.length) out += lenientUtf8(run);
    run = [];
  };
  for (const ch of s) {
    const b = charToByte(ch);
    if (b == null) {
      flush();
      out += ch;
    } else {
      run.push(b);
    }
  }
  flush();
  // "Â" que sobrevive al decodificador es un primer byte huérfano (p. ej. "Â" solo) — sobra.
  return out.replace(/\u00c2(?![\u0080-\u00bf])/g, '');
}

/**
 * Normaliza la etiqueta de un diámetro a ASCII comercial ("1½" → '1-1/2"'): repara texto
 * viejo mal codificado y quita los caracteres Unicode de fracción.
 * @param dn - String de etiqueta de diámetro cruda.
 * @returns Etiqueta normalizada.
 */
export function normalizeDnLabel(dn: string): string {
  // fracAscii cubre los 3 casos unicode; el guion en mixtos ya-ASCII ('1 1/2') se conserva.
  return fracAscii(sanitizeMojibake(dn)).replace(/(\d+) (\d+\/\d+)/, '$1-$2');
}

/** Primer segmento de una clave compuesta ("SECTOR-resto" → "SECTOR"). */
export function sectorDe(chip: string): string {
  return chip.split('-')[0];
}

/** Último segmento de una clave compuesta ("id-con-guiones-planId" → "planId").
 *  Con lastIndexOf: `split('-')[1]` truncaba ids con guion (AC-01-X-P1). */
export function planIdDeKey(key: string | undefined): string {
  if (!key) return '';
  const sep = key.lastIndexOf('-');
  return sep <= 0 ? '' : key.slice(sep + 1);
}
