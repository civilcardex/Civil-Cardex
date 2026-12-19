// @vitest-environment jsdom
/** Catálogo de especiales RCI: sin columna Vista previa ni leyenda «Símbolos RCI» (ped.
 *  usuario 2026-12-17), nota Crane visible y validación inline del código (vacío/duplicado/
 *  reservado/>3, sin bloquear). */
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import * as datos from '../../services/projectDataService.ts';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { TablaEsp } from './RCISpecialAccTable.tsx';
import { MidRamalAccessorySelector } from '../pdfViewer/drawingElementContextMenu/midRamalAccessorySelector.tsx';
import { saveToStorage, setActiveProyectoId } from '../../services/storageService.ts';
import type { PlanoRamal } from '../../lib/PlanoEngine/PlanoState.ts';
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

it('el especial creado en Entradas aparece al abrir el ramal aunque la copia local esté atrasada', async () => {
  setActiveProyectoId('11111111-1111-4111-8111-111111111111');
  saveToStorage('rci_estado_vivo', { esp: espBase });
  const tabla = await renderEnJsdom(<Harness espInicial={espBase} />);
  try {
    const boton = (texto: string) =>
      Array.from(tabla.container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(texto),
      )!;
    boton('EDITAR').click();
    await tabla.flush();
    boton('Añadir accesorio').click();
    await tabla.flush();
    escribir(tabla.container.querySelector('[aria-label="Código del accesorio 3"]')!, 'avm');
    escribir(tabla.container.querySelector('[aria-label="Nombre del accesorio 3"]')!, 'avmamsmda');
    await tabla.flush();
  } finally {
    await tabla.unmount();
  }
  const abrir = () =>
    renderEnJsdom(
      <MidRamalAccessorySelector
        element={
          {
            id: 'RRCI1',
            net: 'rci',
            pts: [
              [0, 0],
              [100, 0],
            ],
          } as unknown as PlanoRamal
        }
        midRamalHit={{ segmentIdx: 0, x: 50, y: 0 }}
        engineRef={{ current: null }}
        selElement={null}
        setSelElement={() => {}}
        setContextMenuState={() => {}}
      />,
    );
  const menu = await abrir();
  try {
    expect(menu.container.querySelector('option[value="AVM"]')?.textContent).toBe(
      'Avmamsmda (AVM)',
    );
    const leer = vi.spyOn(datos, 'loadRciDatos').mockResolvedValue({
      esp: [{ cod: 'XYZ', nombre: 'Otro', modo: 'LD', valor: 10, qref: '' }],
    } as unknown as RciState);
    setActiveProyectoId('22222222-2222-4222-8222-222222222222');
    const otro = await abrir();
    try {
      await otro.flush();
      expect(leer).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222');
      expect(otro.container.querySelector('option[value="AVM"]')).toBeNull();
      expect(otro.container.querySelector('option[value="XYZ"]')?.textContent).toBe('Otro (XYZ)');
    } finally {
      await otro.unmount();
      leer.mockRestore();
    }
  } finally {
    await menu.unmount();
    setActiveProyectoId(null);
    localStorage.removeItem('civilflow_rci_estado_vivo');
    localStorage.removeItem('civilflow_rci_catalogo_11111111-1111-4111-8111-111111111111');
    localStorage.removeItem('civilflow_rci_catalogo_22222222-2222-4222-8222-222222222222');
  }
});

it('sin Vista previa ni leyenda Símbolos RCI; nota Crane presente y nombre editable', async () => {
  const r = await renderEnJsdom(<Harness espInicial={espBase} />);
  try {
    await r.flush();
    const texto = document.body.textContent || '';
    expect(texto).not.toContain('Vista previa');
    expect(texto).not.toContain('Símbolos RCI');
    expect(texto).toContain('Crane TP-410');
    /* El nombre del accesorio vive en la columna Accesorio (2ª), no en una vista previa. */
    const nombre = document.querySelector<HTMLInputElement>(
      '[aria-label="Nombre del accesorio 1"]',
    );
    expect(nombre?.value).toBe('Válvula de alarma');
    const headers = Array.from(document.querySelectorAll('th')).map((t) => t.textContent?.trim());
    expect(headers.slice(0, 3)).toEqual(['Código', 'Accesorio', 'Cómo se da la pérdida']);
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
  } finally {
    await r.unmount();
  }
});
