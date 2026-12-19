// @vitest-environment jsdom
/** Columna «Accesorios» de Tramos del piso (ped. usuario): misma celda que «Accesorios del
 *  brazo» en Ramales del piso — lista de accesorios dibujados del tramo + su Leq total. */
import { expect, it } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { RciTramosTable } from './RCITramosTable.tsx';
import type { FilaTramoRci } from '../../utils/rci/RCIRowsModel.ts';
import { filasTramos } from '../../utils/rci/RCIRowsModel.ts';
import { extraerGris, mezclarOverrides } from '../../utils/rci/extract.ts';
import { docPharmasan } from '../../utils/rci/__tests__/rciPharmasanFixture.ts';

/** Tramo T1 de fábrica: nulos de cálculo (solo se ejercita la columna de accesorios). */
const tramo: FilaTramoRci = {
  id: '1|RRCI9',
  nombre: 'RRCI9',
  de: 'A',
  a: 'B',
  iniDibujo: '',
  finDibujo: '',
  mat: 'Acero SCH 40',
  dn: '4"',
  L: 3,
  desgPlanta: 3,
  desgBajada: null,
  dnUsado: '4"',
  Q: null,
  Pf: null,
  Pe: null,
  Pfin: null,
  V: null,
  Qpropio: null,
  Qotros: null,
  Pini: null,
  ok: false,
};

function montar(trams: FilaTramoRci[]) {
  return renderEnJsdom(
    <RciTramosTable
      trams={trams}
      fijosT={new Map()}
      red={undefined}
      editTram={false}
      setTramo={() => () => {}}
      setZNudo={() => () => {}}
      zRamTxt="5"
      raiz="B"
      altDeriv={2.5}
      sistema="Húmedo"
    />,
  );
}

it('tramo con 1 codo 90° + 1 tee muestra partes y Leq 9,15 m', async () => {
  const { container, unmount } = await montar([{ ...tramo, c90: 1, tee: 1 }]);
  try {
    expect(container.textContent).toContain('Accesorios');
    expect(container.textContent).toContain('1 codo 90°');
    expect(container.textContent).toContain('1 tee giro');
    expect(container.textContent).toMatch(/Leq 9[,.]15 m/);
  } finally {
    unmount();
  }
});

it('tramo sin accesorios: columna vacía, sin Leq', async () => {
  const { container, unmount } = await montar([tramo]);
  try {
    expect(container.textContent).not.toMatch(/Leq \d/);
  } finally {
    unmount();
  }
});

it('muestra los giros de A–B y B–C aunque la llegada al montante sea un ramal final', async () => {
  const doc = docPharmasan();
  const [r1, r2, lateral, r4, r5, ab, bc, cd, llegada] = doc.ramales!;
  const renombrar = (r: typeof r1, n: number) => ({ ...r, id: 'RRCI' + n, label: 'RRCI' + n });
  doc.ramales = [
    r1,
    r2,
    { ...renombrar(ab, 3), ini: 'A', fin: 'B', pts: ab.pts!.toReversed() },
    renombrar(lateral, 4),
    renombrar(r4, 5),
    renombrar(r5, 6),
    { ...renombrar(llegada, 7), ramalFinalDerivacion: true },
    cd,
    {
      ...renombrar(bc, 9),
      ini: 'B',
      fin: 'C',
      pts: [bc.pts!.at(-1)!, bc.pts![0]],
      totalL: 3.79,
      accMed: {},
    },
  ];
  const gris = extraerGris([{ planId: 'p2', label: 'P2', npt: 3, doc }]);
  const red = mezclarOverrides(gris, gris.estado).estado.redes.p2;
  const filas = filasTramos(red, null, 5.3, 1.5);
  const { container, unmount } = await montar(filas);
  try {
    const celdas = Object.fromEntries(
      Array.from(container.querySelectorAll('tbody tr'), (tr) => [
        tr.children[0].textContent,
        tr.children[6].textContent,
      ]),
    );
    /* A–B y B–C giran en su unión: tee contada con su Leq. C–D sigue derecho (tee de paso):
     * la columna la cuenta también con su Leq — por ramal (ped. usuario); en la hidráulica /
     * por diámetro la tee se carga una sola vez, en el tramo que gira. */
    expect(celdas.RRCI3).toContain('1 tee giro');
    expect(celdas.RRCI3).toMatch(/Leq [\d,]+ m/);
    expect(celdas.RRCI9).toContain('1 tee giro');
    expect(celdas.RRCI9).toMatch(/Leq [\d,]+ m/);
    expect(celdas.RRCI8).toContain('1 tee giro');
    expect(celdas.RRCI8).toMatch(/Leq [\d,]+ m/);
  } finally {
    unmount();
  }
});
