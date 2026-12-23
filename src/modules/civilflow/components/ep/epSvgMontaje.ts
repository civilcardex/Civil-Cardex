/** Esquema de MONTAJE del cuarto de bombas: dibuja exactamente nt+nr bombas (reserva con
 *  trazo discontinuo y texto), colectores de succión/impulsión y escudo. Los diámetros
 *  etiquetados salen del cálculo adoptado (mismo inventario que pérdidas y memoria).
 *  Ej: svgMontaje(calc, 'mca') con 2+1 dibuja 3 bombas y «2 en trabajo + 1 en reserva». */
import { bombasValidas } from './epHydraulics.ts';
import type { EpCalc } from './epAdapter.ts';

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function svgMontaje(r: EpCalc): string {
  if (!bombasValidas(r.nt, r.nr)) return '';
  const ntot = r.nt + r.nr;
  const W = 640;
  const H = 150 + ntot * 64;
  const x0 = 30;
  const bw = 180;
  const bh = 40;
  const gap = 64;
  const y0 = 70;
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Montaje del cuarto de bombas: ${r.nt} en trabajo más ${r.nr} en reserva" style="width:100%;height:auto;display:block">`;
  g += `<rect x="0" y="0" width="${W}" height="${H}" fill="none"/>`;
  g += `<line x1="${x0}" y1="38" x2="${W - 30}" y2="38" stroke="var(--af,#4fc3f7)" stroke-width="6"/><text x="${x0}" y="30" font-size="12" fill="currentColor">Colector de impulsión DN ${r.dnImp.dn}</text>`;
  g += `<line x1="${x0}" y1="${y0 - 14}" x2="${W - 30}" y2="${y0 - 14}" stroke="var(--suc,#81c784)" stroke-width="6"/><text x="${x0}" y="${y0 - 22}" font-size="12" fill="currentColor">Colector de succión DN ${r.dnSuc.dn}</text>`;
  for (let i = 0; i < ntot; i++) {
    const y = y0 + i * gap;
    const reserva = i >= r.nt;
    g += `<rect x="${x0}" y="${y}" width="${bw}" height="${bh}" rx="6" fill="none" stroke="currentColor" stroke-width="2"${reserva ? ' stroke-dasharray="6 4"' : ''}/>`;
    g += `<text x="${x0 + bw / 2}" y="${y + bh / 2 + 4}" font-size="12" text-anchor="middle" fill="currentColor">${reserva ? 'RESERVA' : 'BOMBA'} ${i + 1}</text>`;
    g += `<line x1="${x0 + bw / 2}" y1="${y}" x2="${x0 + bw / 2}" y2="${y0 - 14}" stroke="currentColor" stroke-width="2"/>`;
    g += `<line x1="${x0 + bw / 2}" y1="${y + bh}" x2="${x0 + bw / 2}" y2="38" stroke="currentColor" stroke-width="2"/>`;
    g += `<text x="${x0 + bw + 10}" y="${y + bh / 2 + 4}" font-size="11" fill="currentColor">DN ${r.dnB.dn} · ${r.dnBs.dn}</text>`;
  }
  g += `<text x="${x0}" y="${H - 12}" font-size="12" fill="currentColor">${r.nt} en trabajo + ${r.nr} en reserva · ${esc(r.modBomba || 'sin modelo (predimensionamiento)')}</text>`;
  g += '</svg>';
  return g;
}
