// @vitest-environment jsdom
/** Gabinetes RCI (Red Contra Incendio) sobre el ejemplo de verificación: la ruta del
 *  montante muestra UN solo diámetro (el usado) sin desalinear columnas ni resultados. */
import { expect, it } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { clasificar, compute } from '../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../lib/rci/example.ts';
import RciGabinetes from './RCICabinets.tsx';

it('muestra un solo diámetro en la ruta del montante sin desalinear los resultados', async () => {
  const estado = ejemploVerificacion();
  const tips = clasificar(estado);
  const R = compute(estado, tips);
  const { container, unmount } = await renderEnJsdom(
    <RciGabinetes ctx={{ estado, tips, R, edit: false, editar: () => {} }} />,
  );
  try {
    const table = [...container.querySelectorAll('table')].find(
      (candidate) => candidate.caption?.textContent === 'Ruta del montante',
    )!;
    /* El rótulo vive en el disparador .tip-label del th (InfoPopover): es su primer nodo y la
       ayuda abre el globo popover sin alterar la etiqueta de la columna. */
    const titles = [...table.tHead!.rows[0].cells].map((th) => th.childNodes[0].textContent ?? '');
    expect(titles).toHaveLength(18);
    expect(titles.slice(2, 5)).toEqual(['q salida (gpm)', 'Material', 'Ø']);
    expect(titles).toContain('Ø usado');
    expect(titles).toContain('Accesorios');
    const rows = [...table.tBodies[0].rows];
    expect(rows).not.toHaveLength(0);
    expect(rows.map((row) => row.cells.length)).toEqual(rows.map(() => titles.length));
    const diameter = R.gab?.rows[0];
    expect(diameter?.ok).toBe(true);
    expect(rows[0].cells[5].textContent).toBe(diameter?.dnUsed);
  } finally {
    await unmount();
  }
});
