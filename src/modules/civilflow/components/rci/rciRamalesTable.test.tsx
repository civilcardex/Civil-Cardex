// @vitest-environment jsdom
/** Cabecera agrupada de 21 columnas (el grupo Brazo reúne «Accesorios del brazo» + «Cota»),
 *  el botón-resumen de accesorios con su Leq (longitud equivalente) y el modal de detalle
 *  (modal nativo de ModalShell — sin rol de diálogo a mano, guard G9/G10). */
import { expect, it } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { RciRamalesTable } from './RCIRamalesTable.tsx';
import type { FilaRamalRci } from '../../utils/rci/RCIRowsModel.ts';

const ramal: FilaRamalRci = {
  id: '1|RRCI1',
  nombre: 'R1',
  con: 'A',
  dib: 5,
  fluyen: 4,
  auto: true,
  dn: 'auto',
  mat: 'Acero SCH 40',
  troc: 'Colgante',
  Lr: 22.51,
  dnUsado: null,
  Q: null,
  P: null,
  brazo: null,
  rocIni: 1,
  rocFin: 5,
  Pf: null,
  Pe: null,
  Keq: null,
  Vmax: null,
  Qeq: null,
  Peq: null,
  ok: false,
};

/** Ramal con accesorios estándar registrados: 1 codo 90° + 1 tee en 4" (Ø fijo, no auto). */
const ramalAcc: FilaRamalRci = { ...ramal, dn: '4"', c90: 1, tee: 1 };

function montar(rams: FilaRamalRci[], populated: boolean) {
  return renderEnJsdom(
    <RciRamalesTable
      rams={rams}
      piso="P1"
      rd={populated ? { dibTot: 5, flTot: 4 } : null}
      editRam={false}
      setRamal={() => () => {}}
      zRamTxt="5"
      okN={true}
      roc={{ Nreq: 4, Nramal: 4, Llargo: 14.17 }}
    />,
  );
}

it.each([false, true])(
  'cabecera, pie y cuerpo de 21 columnas; grupo Brazo = accesorios + cota (con datos: %s)',
  async (populated) => {
    const { container, unmount } = await montar(populated ? [ramal] : [], populated);
    try {
      const table = container.querySelector('table')!;
      const [groups, columns] = Array.from(table.tHead!.rows);
      const cells = (row: HTMLTableRowElement) => [...row.cells];
      const width = (row: HTMLTableRowElement) =>
        cells(row).reduce((n, cell) => n + cell.colSpan, 0);
      expect(cells(groups).map((cell) => [cell.textContent, cell.colSpan, cell.rowSpan])).toEqual([
        ['Ramal', 1, 2],
        ['Recorrido', 2, 1],
        ['Rociadores', 4, 1],
        ['Tubería del ramal (Ø único)', 2, 1],
        ['Brazo', 2, 1],
        ['Resultados', 10, 1],
      ]);
      /* Solo Ramal conserva rowSpan 2 (la Cota pasó al grupo Brazo): +1, no +2. */
      expect(width(columns) + 1).toBe(21);
      /* El rótulo vive en el disparador .tip-label del th (InfoPopover): es el primer nodo y su
       *  texto sigue siendo la etiqueta de la columna. */
      const rotulo = (cell: HTMLTableCellElement): string => cell.childNodes[0].textContent ?? '';
      expect(rotulo(columns.cells[0])).toBe('Inicio');
      expect(rotulo(columns.cells[8])).toBe('Accesorios del brazo');
      expect(rotulo(columns.cells[9])).toBe('Cota (m)');
      expect(rotulo(columns.cells[19])).toBe('Estado');
      expect(width(table.tBodies[0].rows[0])).toBe(21);
      const foot = table.tFoot!.rows[0];
      expect(width(foot)).toBe(21);
      if (populated) {
        const data = table.tBodies[0].rows[0].cells;
        expect([
          data[0].textContent,
          data[6].textContent,
          data[9].textContent,
          data[10].textContent,
        ]).toEqual(['RRCI1-P1', '1–5', '+ Agregar', '5']);
        expect([foot.cells[2].textContent, foot.cells[3].textContent]).toEqual(['5', '4']);
      }
    } finally {
      await unmount();
    }
  },
);

it('el botón de accesorios resume cantidades y Leq total; el click abre el detalle nativo', async () => {
  const { container, unmount, flush } = await montar([ramalAcc], true);
  try {
    /* El botón del HTML de referencia es de DOS líneas: partes arriba, «Leq X m» debajo. */
    const btn = Array.from(container.querySelectorAll('button')).find(
      (b) =>
        (b.textContent || '').includes('1 codo 90° · 1 tee giro') &&
        (b.textContent || '').includes('Leq 9,15 m'),
    );
    expect(btn, 'resumen con corrección húmeda (C=120) del 4"').toBeTruthy();
    btn!.click();
    await flush();
    const dlg = container.querySelector('dialog');
    expect(dlg, 'modal nativo con showModal (guard G9/G10)').toBeTruthy();
    expect(dlg!.textContent).toContain('Accesorios del brazo — R1');
    expect(dlg!.textContent).toContain('Válvula de retención (cheque)');
    expect(dlg!.textContent).toContain('Otra longitud equivalente');
    expect(dlg!.textContent).toContain('Total');
    /* Línea de contexto del HTML: material · Ø · C (el C del cálculo). */
    expect(dlg!.textContent).toContain('C = 120');
    /* Sin escritor conectado (setAccesorio), el detalle NO monta inputs de cantidad. */
    expect(dlg!.querySelector('input')).toBeNull();
    Array.from(dlg!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === '✕')!
      .click();
    await flush();
    expect(container.querySelector('dialog')).toBeNull();
  } finally {
    await unmount();
  }
});

it('ramal sin rociadores con flujo (fluyen 0): la celda Brazo muestra «No aplica»', async () => {
  const { container, unmount } = await montar([{ ...ramal, fluyen: 0, brazo: null }], true);
  try {
    const data = container.querySelector('table')!.tBodies[0].rows[0].cells;
    expect(data[11].textContent).toBe('No aplica');
    expect(data[9].textContent).toBe('+ Agregar');
  } finally {
    await unmount();
  }
});
