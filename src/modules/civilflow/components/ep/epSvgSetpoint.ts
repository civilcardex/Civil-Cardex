/** Barra de SETPOINT del EPC: presiones mín. descarga → arranque → P objetivo → parada, con la
 *  marca de la parada máxima admisible del Perfil (si existe); etiquetas arriba y abajo con
 *  resolución de colisión. Colores del PROYECTO (tokens del tema oscuro) con `style` porque los
 *  atributos de presentación no resuelven var().
 *  Función PURA sobre EpcR + unidad de presentación. Ej: svgSetpoint(calc, 'mca'). */
import type { EpcR } from './epEngine.ts';

const F = (n: number, d = 2): string => (isFinite(n) ? n.toFixed(d) : '—');

const UNI: Record<string, { f: number; s: string; d: number }> = {
  mca: { f: 1, s: 'm.c.a.', d: 1 },
  bar: { f: 0.0980665, s: 'bar', d: 2 },
  psi: { f: 1.42197, s: 'psi', d: 1 },
  kpa: { f: 9.80665, s: 'kPa', d: 0 },
};

/** Colores de la barra sobre el tema del proyecto: pista, zona mín→arranque, banda de
 *  operación, marcas (mín, arranque, objetivo, parada, máxima admisible). */
const C = {
  pista: 'var(--bg4)',
  zona: 'var(--af)',
  banda: 'var(--acc2)',
  min: 'var(--txt3)',
  arranque: 'var(--acc2)',
  set: 'var(--ll)',
  parada: 'var(--san)',
  max: 'var(--err)',
  maxVrp: 'var(--warn)',
};

/** Barra SVG del setpoint. Ej: svgSetpoint(calc,'mca') con las 5 marcas. */
export function svgSetpoint(r: EpcR, unidad: string): string {
  const U = UNI[unidad] || UNI.mca;
  const P = (v: number): string => F(v * U.f, U.d);
  // Igual que V() del HTML: un dato ausente/no finito se dibuja como 0 (nunca NaN en el SVG).
  const num = (v: number | null | undefined): number => (v != null && Number.isFinite(v) ? v : 0);
  const pdesc = num(r.pdesc);
  const ponMca = num(r.ponMca);
  const pset = num(r.pset);
  const poffMca = num(r.poffMca);
  const poffmax = r.poffmax != null && Number.isFinite(r.poffmax) ? r.poffmax : null;
  // Dominio con TODAS las marcas (incl. poffmax bajo el mínimo): ninguna etiqueta queda fuera.
  const vals = [pdesc, ponMca, pset, poffMca, ...(poffmax != null ? [poffmax] : [])];
  let lo = Math.floor(Math.min(...vals) - 4);
  let hi = Math.ceil(Math.max(...vals) + 4);
  if (hi - lo < 10) {
    lo -= 5;
    hi += 5;
  }
  const W = 380,
    H = 74,
    x0 = 8,
    x1 = W - 8;
  const X = (v: number): number => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);
  const yB = 30;
  const vrp = poffmax != null && poffMca > poffmax + 1e-6;
  const cM = vrp ? C.maxVrp : C.max;
  const FF = 'var(--body)';
  let g = `<rect x="${x0}" y="${yB}" width="${x1 - x0}" height="10" rx="5" style="fill:${C.pista}"/>`;
  g +=
    `<rect x="${X(pdesc)}" y="${yB}" width="${Math.max(X(ponMca) - X(pdesc), 0)}" height="10" style="fill:${C.zona};opacity:.45"/>` +
    `<rect x="${X(ponMca)}" y="${yB}" width="${Math.max(X(poffMca) - X(ponMca), 0)}" height="10" style="fill:${C.banda};opacity:.7"/>`;
  if (poffmax != null && poffmax < hi)
    g += `<rect x="${X(poffmax)}" y="${yB - 6}" width="${Math.max(x1 - X(poffmax), 0)}" height="22" style="fill:${cM};opacity:.12"/><line x1="${X(poffmax)}" y1="${yB - 10}" x2="${X(poffmax)}" y2="${yB + 20}" style="stroke:${cM}" stroke-width="2" stroke-dasharray="4 2"/>`;
  const top: Array<[number, string, string]> = [
    [ponMca, `arranque ${P(ponMca)}`, C.arranque],
    [poffMca, `parada ${P(poffMca)}`, C.parada],
  ];
  const bot: Array<[number, string, string]> = [
    [pdesc, `mín ${P(pdesc)}`, C.min],
    [pset, `P objetivo ${P(pset)}`, C.set],
  ];
  if (poffmax != null)
    top.push([poffmax, vrp ? `máx sin VRP ${P(poffmax)}` : `máx ${P(poffmax)}`, cM]);
  const lay = (L2: Array<[number, string, string]>, rows: number[]): string => {
    const used: Array<Array<[number, number]>> = rows.map(() => []);
    return L2.sort((a, b) => a[0] - b[0])
      .map(([v, t, c]) => {
        const w = t.length * 4.7;
        const x = Math.min(Math.max(X(v), x0 + w / 2), x1 - w / 2);
        let row = 0;
        while (
          row < rows.length - 1 &&
          used[row].some(([a, b]) => x - w / 2 < b + 4 && x + w / 2 > a - 4)
        )
          row++;
        used[row].push([x - w / 2, x + w / 2]);
        return `<text x="${x}" y="${rows[row]}" font-size="8.5" text-anchor="middle" style="fill:${c}" font-weight="700" font-family="${FF}">${t}</text>`;
      })
      .join('');
  };
  const tick = (v: number, c: string): string =>
    `<line x1="${X(v)}" y1="${yB - 4}" x2="${X(v)}" y2="${yB + 14}" style="stroke:${c}" stroke-width="2"/>`;
  g +=
    tick(pdesc, C.min) +
    tick(ponMca, C.arranque) +
    tick(pset, C.set) +
    tick(poffMca, C.parada) +
    lay(top, [yB - 8, yB - 19]) +
    lay(bot, [yB + 24, yB + 35]);
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block" role="img"><title>Setpoint: P mínima en la descarga, arranque, P objetivo, parada y parada máxima admisible</title>${g}</svg>`;
}
