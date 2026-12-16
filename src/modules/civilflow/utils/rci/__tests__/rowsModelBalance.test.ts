/**
 * Equilibrio hidráulico del modelo de filas RCI (Red Contra Incendio) contra el «ejemplo
 * de verificación» del motor: el caso conocido de 311,17 gpm (galones por minuto) a
 * 45,08 psi (libras por pulgada cuadrada), la suma equilibrada hacia la raíz y el detalle
 * nudo a nudo. Tolerancias ±0.05 (±0.5 en presiones grandes).
 */
import { describe, expect, it } from 'vitest';
import { filasRamales, filasTramos } from '../RCIRowsModel.ts';
import { filasDetalleNudo, filasNudos } from '../RCIRowsModel2.ts';
import { cerca } from './rowsModelTestHelpers.ts';
import { R, calcularRed } from './rowsModelNodeFixtures.ts';

describe('rowsModelBalance · equilibrio hidráulico y detalle nudo a nudo', () => {
  it('filasNudos: A 19.70, B 26.89 y la derivación C con 311.17 gpm @ 45.08 psi', () => {
    const nds = filasNudos(R.red!);
    expect(nds.map((n) => n.nudo)).toEqual(['A', 'B', 'C']);
    const a = nds[0];
    cerca(a.Preq, 19.7);
    expect(a.gobierna).toBe('R1');
    expect(a.esRaiz).toBe(false);
    expect(a.seAlimentaDe).toBe('B');
    expect(a.alimenta.map((x) => x.nombre)).toEqual(['R2', 'R1']);
    cerca(a.alimenta[0].Q, 87.87);
    cerca(a.alimenta[0].P, 13.84);
    cerca(a.alimenta[0].Qb!, 104.83);
    cerca(a.alimenta[1].Qb!, 87.87);
    cerca(nds[1].Preq, 26.89);
    expect(nds[1].gobierna).toBe('T1 (A → B)');
    const c = nds[2];
    expect(c.esRaiz).toBe(true);
    cerca(c.Preq, 45.08, 0.5);
    cerca(c.Qtotal, 311.17);
    cerca(c.Pequilibrada, 45.08, 0.5);
    expect(c.seAlimentaDe).toBe('Montante');
    expect(c.gobierna).toBe('T2 (B → C)');
  });

  it('nodo A: el tramo hacia la raíz lleva la SUMA EQUILIBRADA de los ramales que confluyen (sentido inverso a las flechas)', () => {
    /* Como en la imagen del usuario: RRCI1 y RRCI3 entregan en A; RRCI4 (A→raíz) lleva
     * Q1eq+Q3eq. Q propio del tramo debe ser el equilibrado (Qb), no la suma cruda Q1+Q3. */
    const redP1 = {
      raiz: 'ROOT',
      mat: 'Acero SCH 40',
      nodos: { A: { z: '' }, ROOT: { z: 2.5 } },
      ramales: [
        {
          id: 'p|RRCI1',
          nombre: 'RRCI1',
          con: 'A',
          dib: 3,
          Lr: 10,
          mat: 'Acero SCH 40',
          dn: 'auto',
          c90: 1,
          tee: 1,
        },
        {
          id: 'p|RRCI3',
          nombre: 'RRCI3',
          con: 'A',
          dib: 2,
          Lr: 6,
          mat: 'Acero SCH 40',
          dn: '2"',
          c90: 0,
          tee: 1,
        },
      ],
      tramos: [
        {
          id: 'p|RRCI4',
          nombre: 'RRCI4',
          de: 'A',
          a: 'ROOT',
          L: 5,
          mat: 'Acero SCH 40',
          dn: 'auto',
        },
      ],
    } as never;
    const rd = calcularRed(redP1);
    expect(rd.errs).toEqual([]);
    const ft = filasTramos(redP1, rd, 5.3, 2.5);
    const fr = filasRamales(redP1, rd);
    expect(ft[0].Qpropio).toBeCloseTo(ft[0].Q!, 2);
    expect(ft[0].Qpropio).toBeCloseTo(
      fr.reduce((s, f) => s + (f.Qeq ?? 0), 0),
      2,
    );
    expect(ft[0].Qotros).toBe(0);
    /* La columna Gobierna nombra al aporte que exige la presión del nudo A (RRCI1). */
    expect(fr.find((f) => f.nombre === 'RRCI1')?.gobiernaEn).toBe('RRCI1');
    expect(fr.find((f) => f.nombre === 'RRCI3')?.gobiernaEn).toBe('RRCI1');
  });

  it('filasDetalleNudo: R2 con pasos q 16.34 → P 8.51 → 13.84 (ramales en orden ascendente)', () => {
    const det = filasDetalleNudo(R.red!);
    expect(det.map((d) => d.nombre)).toEqual(['R1', 'R2', 'R3']);
    const r2 = det.find((d) => d.nombre === 'R2')!;
    expect(r2.rociadores).toBe('1–5');
    expect(r2.dn).toBe('1 1/2"');
    expect(r2.C).toBe(120);
    /* Los 5 rociadores que fluyen generan 5 pasos + el de llegada al nudo A. */
    expect(r2.pasos).toHaveLength(5);
    const p0 = r2.pasos[0];
    cerca(p0.Pini!, 8.51);
    cerca(p0.q!, 16.34);
    cerca(p0.Q!, 16.34);
    cerca(p0.L!, 4.3);
    cerca(p0.Pfin!, 8.67);
    expect(p0.ni).toBe('1');
    expect(p0.nf).toBe('2');
    const pFin = r2.pasos[r2.pasos.length - 1];
    expect(pFin.nf).toBe('A');
    cerca(pFin.Pfin!, 13.84);
    cerca(pFin.Q!, 87.87);
    expect(r2.pasos.every((p) => p.ok)).toBe(true);
    /* Cada ramal con res aparece una vez y con sus rociadores. */
    expect(det[2].rociadores).toBe('11–16');
  });

  it('filasDetalleNudo: el último paso rotula el nudo de conexión con su nombre visible', () => {
    const det = filasDetalleNudo(R.red!, { A: { def: true, nombre: 'Nudo A' } });
    const r2 = det.find((d) => d.nombre === 'R2')!;
    const pFin = r2.pasos[r2.pasos.length - 1];
    /* El rociador final del tramo (ni) queda numérico; el fin ya no es la clave interna. */
    expect(pFin.nf).toBe('Nudo A');
    expect(pFin.ni).toBe('5');
    expect(r2.pasos[0].ni).toBe('1');
    expect(r2.pasos[0].nf).toBe('2');
    /* El rótulo es la etiqueta del dibujo (RRCI1), no el código interno R1 del extractor. */
    const redEtiqueta = {
      ...R.red!,
      rams: R.red!.rams.map((x, i) => (i === 0 ? { ...x, r: { ...x.r, id: 'p1|RRCI1#s2r' } } : x)),
    };
    expect(filasDetalleNudo(redEtiqueta).some((d) => d.nombre === 'RRCI1')).toBe(true);
  });

  it('filasDetalleNudo: los ramales van en orden ascendente por su número aunque el cálculo los emita al revés', () => {
    const redAlReves = {
      ...R.red!,
      rams: [...R.red!.rams].reverse(),
    };
    const det = filasDetalleNudo(redAlReves);
    expect(det.map((d) => d.nombre)).toEqual(['R1', 'R2', 'R3']);
  });
});
