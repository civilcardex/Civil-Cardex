// @vitest-environment jsdom
/** Catálogo de especiales RCI: preview por fila, validación inline del código (vacío/duplicado/
 *  reservado, sin bloquear) y leyenda «Símbolos RCI» con los especiales del proyecto. */
import { useState } from 'react';
import { expect, it } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { TablaEsp } from './RCISpecialAccTable.tsx';
import type { EspAcc } from '../../lib/rci/tables.ts';
import type { RciState } from '../../lib/rci/types.ts';

/** React 19 escucha `input` para onChange. */
const escribir = (input: HTMLInputElement, valor: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

/** Estado mínimo con editor funcional: solo importa `esp` (el resto del RciState va en cast). */
function Harness({ espInicial }: { espInicial: EspAcc[] }) {
  const [estado, setEstado] = useState<RciState>(
    () => ({ esp: espInicial }) as unknown as RciState,
  );
  return <TablaEsp estado={estado} editar={(fn) => setEstado((e) => fn(e))} />;
}

const espBase: EspAcc[] = [
  { cod: 'VA', nombre: 'Válvula de alarma', modo: 'LD', valor: 50, qref: '' },
  { cod: 'XX', nombre: 'Especial proyecto', modo: 'Leq', valor: 5, qref: '' },
];

it('pinta preview por fila y leyenda Símbolos RCI con grupos y dinámicos', async () => {
  const r = await renderEnJsdom(<Harness espInicial={espBase} />);
  try {
    await r.flush();
    const texto = document.body.textContent || '';
    expect(texto).toContain('Vista previa');
    expect(texto).toContain('Símbolos RCI');
    for (const g of [
      'Válvulas',
      'Control y detección',
      'Rociadores',
      'Riostras',
      'Especiales del proyecto',
    ])
      expect(texto).toContain(g);
    for (const n of [
      'Válvula mariposa',
      'Válvula de globo (VG)',
      'Válvula de alarma (VA)',
      'Filtro en Y (FY)',
      'Rociador colgante',
      'Riostra de cuatro vías',
      'Especial proyecto (XX)',
    ])
      expect(texto).toContain(n);
    // Cada canvas lleva role img + aria-label con su nombre (fila y leyenda).
    const labels = Array.from(document.querySelectorAll('canvas[role="img"]')).map((c) =>
      c.getAttribute('aria-label'),
    );
    expect(labels).toContain('Símbolo de Válvula de alarma');
    expect(labels).toContain('Rociador colgante');
    expect(labels).toContain('Especial proyecto (XX)');
    // Sin EDITAR no hay avisos de código.
    expect(texto).not.toContain('Código reservado');
  } finally {
    await r.unmount();
  }
});

it('al editar: código en mayúsculas y aviso de reservado sin bloquear', async () => {
  const r = await renderEnJsdom(<Harness espInicial={espBase} />);
  try {
    await r.flush();
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'EDITAR')!
      .click();
    await r.flush();
    expect(document.body.textContent).toContain('Código reservado: usará el símbolo estándar');
    const cod1 = document.querySelector<HTMLInputElement>('[aria-label="Código del accesorio 2"]')!;
    escribir(cod1, 'va');
    await r.flush();
    expect(cod1.value).toBe('VA');
    expect(document.body.textContent).toContain('Código duplicado');
  } finally {
    await r.unmount();
  }
});

it('código vacío avisa al editar', async () => {
  const r = await renderEnJsdom(
    <Harness espInicial={[{ cod: '', nombre: '', modo: 'Leq', valor: '', qref: '' }]} />,
  );
  try {
    await r.flush();
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'EDITAR')!
      .click();
    await r.flush();
    expect(document.body.textContent).toContain('Código vacío');
    expect(
      document.querySelectorAll('canvas[role="img"]')[0]?.getAttribute('aria-label'),
    ).toContain('sin código');
  } finally {
    await r.unmount();
  }
});
