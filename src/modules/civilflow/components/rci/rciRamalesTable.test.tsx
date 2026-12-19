// @vitest-environment jsdom
/** Cabecera agrupada de 22 columnas (el grupo Brazo reúne «Accesorios del brazo» + «Longitud (m)» + «Cota»)
 *  y el resumen de solo lectura de accesorios con su Leq en bold blanca (los accesorios se
 *  leen del dibujo: sin botón «+ Agregar» ni modal de edición). */
import { expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { RciRamalesTable } from './RCIRamalesTable.tsx';
import type { FilaRamalRci } from '../../utils/rci/RCIRowsModel.ts';

/** Fila R1 de fábrica: 22,51 m, 5 dibujados y 4 que fluyen (Q/P en null: solo lectura). */
const ramal: FilaRamalRci = {
  indiceOrigen: 0,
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

/** Monta la tabla con/sin datos calculados (`populated`) y con guardado opcional. */
function montar(
  rams: FilaRamalRci[],
  populated: boolean,
  guardar?: (fila: FilaRamalRci, campo: string, valor: string) => void,
) {
  return renderEnJsdom(
    <RciRamalesTable
      rams={rams}
      rd={populated ? { dibTot: 5, flTot: 4 } : null}
      editRam={!!guardar}
      setRamal={(fila, campo) => (valor) => guardar?.(fila, campo, valor)}
      zRamTxt="5"
      okN={true}
      roc={{ Nreq: 4, Nramal: 4, Llargo: 14.17 }}
    />,
  );
}

it.each([false, true])(
  'cabecera, pie y cuerpo de 22 columnas; grupo Brazo = accesorios + longitud + cota (con datos: %s)',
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
        ['Brazo', 3, 1],
        ['Resultados', 10, 1],
      ]);
      /* Solo Ramal conserva rowSpan 2 (la Longitud pasó al grupo Brazo): +1, no +2. */
      expect(width(columns) + 1).toBe(22);
      /* El rótulo vive en el disparador .tip-label del th (InfoPopover): es el primer nodo y su
       *  texto sigue siendo la etiqueta de la columna. */
      const rotulo = (cell: HTMLTableCellElement): string => cell.childNodes[0].textContent ?? '';
      expect(rotulo(columns.cells[0])).toBe('Inicio');
      expect(rotulo(columns.cells[8])).toBe('Accesorios del brazo');
      expect(rotulo(columns.cells[9])).toBe('Longitud (m)');
      expect(rotulo(columns.cells[10])).toBe('Cota (m)');
      expect(rotulo(columns.cells[11])).toBe('Ø usado');
      expect(rotulo(columns.cells[19])).toBe('Gobierna');
      expect(rotulo(columns.cells[20])).toBe('Estado');
      expect(width(table.tBodies[0].rows[0])).toBe(22);
      const foot = table.tFoot!.rows[0];
      expect(width(foot)).toBe(22);
      if (populated) {
        const data = table.tBodies[0].rows[0].cells;
        expect([
          data[0].textContent,
          data[6].textContent,
          data[9].textContent,
          data[10].textContent,
          data[11].textContent,
        ]).toEqual(['RRCI1', '1–5', '', '—', '5']);
        expect([foot.cells[2].textContent, foot.cells[3].textContent]).toEqual(['5', '4']);
      }
    } finally {
      await unmount();
    }
  },
);

it('accesorios del brazo: solo lectura con Leq en bold blanca; sin botón ni modal', async () => {
  const { container, unmount, flush } = await montar([ramalAcc], true);
  try {
    /* Texto de solo lectura en DOS líneas: partes arriba, «Leq X m» debajo en bold blanca. */
    const leq = Array.from(container.querySelectorAll('span')).find(
      (s) => (s.textContent || '').trim() === 'Leq 9,15 m',
    );
    expect(leq, 'resumen con corrección húmeda (C=120) del 4"').toBeTruthy();
    expect(leq!.style.fontWeight).toBe('700');
    expect(leq!.style.color).toMatch(/255|#fff|white/i);
    expect(container.textContent).toContain('1 codo 90° · 1 tee giro');
    /* Sin botón «+ Agregar» ni botón alguno en la celda, y ningún modal al hacer click. */
    expect(
      Array.from(container.querySelectorAll('button')).some((b) =>
        (b.textContent || '').includes('Agregar'),
      ),
    ).toBe(false);
    expect(
      Array.from(container.querySelectorAll('button')).some((b) =>
        (b.textContent || '').includes('1 codo 90°'),
      ),
    ).toBe(false);
    leq!.click();
    await flush();
    expect(container.querySelector('dialog')).toBeNull();
  } finally {
    await unmount();
  }
});

it('ramal sin rociadores con flujo (fluyen 0): la celda Longitud muestra «No aplica»', async () => {
  const { container, unmount } = await montar([{ ...ramal, fluyen: 0, brazo: null }], true);
  try {
    const data = container.querySelector('table')!.tBodies[0].rows[0].cells;
    expect(data[10].textContent).toBe('No aplica');
    expect(data[9].textContent).toBe('');
  } finally {
    await unmount();
  }
});

it('sin campo «Otra longitud equivalente» editable y Ø CON opción «Auto» del HTML (Auto si no hay asignado)', async () => {
  const guardar = vi.fn();
  const otraFila = { ...ramalAcc, id: '1|RRCI8', nombre: 'R8', indiceOrigen: 1 };
  const { container, unmount } = await montar([otraFila, ramal], true, guardar);
  try {
    /* La Leq sale del dibujo/cálculo: ya no hay input manual de longitud adicional. */
    expect(
      [...container.querySelectorAll('label')].some((l) =>
        l.textContent?.includes('Otra longitud equivalente'),
      ),
    ).toBe(false);
    const selects = [
      ...container.querySelectorAll<HTMLSelectElement>('select[aria-label^="Diámetro del ramal"]'),
    ];
    expect(selects).toHaveLength(2);
    for (const s of selects) expect([...s.options].map((o) => o.value)).toContain('auto');
    /* R8 trae 4" asignado; RRCI1 (dn auto) muestra «Auto» como valor sin asignar (HTML). */
    expect(selects[0]!.value).toBe('4"');
    expect(selects[1]!.value).toBe('auto');
    expect(selects[1]!.selectedOptions[0]?.textContent).toBe('Auto');
  } finally {
    await unmount();
  }
});
