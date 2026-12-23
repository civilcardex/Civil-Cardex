/** Métricas del resumen de Gabinetes RCI (Red Contra Incendio): presión mínima en la salida más
 *  remota, caudal, salidas activas y demanda en brida del cuarto de bombas. Ej: Clase III con
 *  2 pisos activos → «Presión mínima · salida más remota (P3, cota 13,40 m)», 250 gpm,
 *  2, 500 gpm @ 127,4 psi · 30 min. */
import { fmt } from '../../utils/rci/RCIRowsModel2.ts';
import { num } from '../../lib/rci/hydraulics.ts';
import type { RciResult } from '../../lib/rci/types.ts';
import type { MetricaRci } from './RCISummary.tsx';
import { gabPiso } from './cabinetNode.ts';

/** Arma las 4 métricas del resumen de la ruta de gabinetes (presión mínima, caudal, salidas
 *  activas y demanda en brida con duración). Ej: ejemplo de verificación → 100,0 psi ·
 *  250 gpm · 2 salidas activas · 500,0 gpm @ 127,4 psi · 30 min. */
export function construirMetricasCabinet(R: RciResult): MetricaRci[] {
  /* Resumen del renderGab del HTML (4 métricas): presión mínima con la cota de la salida dentro de
   * la primera, caudal, salidas activas y demanda en brida + duración. La cota de cada gabinete es
   * NPT − cota de la bomba + altura de salida del gabinete (mont.hS, Entradas → Montantes), que es
   * la que usa el motor para zi; no interviene la altura de la conexión de bomberos. */
  const r0 = R.sp.rows[0];
  const outs = R.sp.rows.filter((r) => r.salida);
  const g = R.gab;
  const qAsignado =
    outs.reduce((a, r) => a + (num(r.qFijo) || 0), 0) +
    R.sp.rows.reduce((a, r) => a + (r.qExtra || 0), 0);
  return [
    {
      k: r0
        ? `Presión mínima · salida más remota (${gabPiso(r0.ni)}, cota ${fmt(num(r0.zi))} m)`
        : 'Presión mínima · salida más remota',
      v: `${fmt(R.sp.Preq, 1)} psi`,
      ayuda: `NFPA 14: solo en la salida hidráulicamente más remota; abajo llega más presión por diferencia de cota. Su cota es NPT − cota de la bomba + altura de la salida del gabinete (${fmt(R.edif.hS, 2)} m, Entradas → Montantes); NFPA 14: entre 0,90 y 1,50 m sobre el NPT.`,
    },
    {
      k:
        outs.length > 1
          ? `Caudal · dos salidas más remotas (${outs.map((r) => gabPiso(r.ni)).join(' + ')})`
          : 'Caudal · salida más remota',
      v: `${fmt(R.sp.Qreq, 0)} gpm`,
      ayuda: `Caudal requerido por la clase de montantes; asignado en las salidas activas: ${fmt(qAsignado, 0)} gpm.`,
    },
    {
      k: 'Salidas activas',
      v: `${outs.length}`,
      ayuda:
        'Salidas que descargan en el cálculo: las dos más remotas en Clase I y III, la más remota en Clase II.',
    },
    {
      k: 'Demanda en brida (cuarto de bombas) · duración',
      v: `${g && g.valid ? `${fmt(g.Qend, 1)} gpm @ ${fmt(g.Pend, 1)} psi` : 'Ruta incompleta'} · ${fmt(R.sp.dur, 0)} min`,
      peligro: !(g && g.valid),
      ayuda:
        'Caudal y presión al cerrar la ruta en la brida de descarga de la bomba, con la duración de referencia de los montantes.',
    },
  ];
}
