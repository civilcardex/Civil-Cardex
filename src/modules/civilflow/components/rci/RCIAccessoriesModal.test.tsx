// @vitest-environment jsdom
/** Modal de accesorios (Fase 3): cantidades FIT + especiales del catálogo, total en vivo
 *  y Guardar devuelve los cambios; «Usar los del dibujo» limpia la marca manual. */
import { expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { RciAccessoriesModal, type AccChanges } from './RCIAccessoriesModal.tsx';
import type { FilaRamalRci } from '../../utils/rci/RCIRowsModel.ts';

/** React 19 escucha `input` para onChange. */
const escribir = (input: HTMLInputElement, valor: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

const fila: FilaRamalRci = {
  indiceOrigen: 0,
  id: '1|RRCI1',
  nombre: 'RRCI1',
  con: 'A',
  dib: 5,
  fluyen: 4,
  auto: true,
  dn: '4"',
  mat: 'Acero SCH 40',
  troc: 'Colgante',
  Lr: 22.51,
  dnUsado: '4"',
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
  esp: 'DF',
};

it('edita cantidad de codo y especial DF; Guardar devuelve cambios', async () => {
  const onGuardar = vi.fn<(c: AccChanges) => void>();
  const r = await renderEnJsdom(
    <RciAccessoriesModal
      titulo="Accesorios del brazo · RRCI1"
      fila={fila}
      sistema="Húmedo"
      catEsp={[{ cod: 'DF', nombre: 'Detector de flujo', modo: 'LD', valor: 10, qref: '' }]}
      esRamal
      matRed="Acero SCH 40"
      onGuardar={onGuardar}
      onCerrar={() => {}}
    />,
  );
  try {
    const codo = document.querySelector<HTMLInputElement>(
      '[aria-label="Cantidad de Codo 90° estándar"]',
    )!;
    expect(document.body.textContent).toContain('Codo 90° estándar');
    expect(codo).toBeTruthy();
    escribir(codo, '2');
    await r.flush();
    const guardar = Array.from(document.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Guardar',
    )!;
    guardar.click();
    await r.flush();
    expect(onGuardar).toHaveBeenCalledTimes(1);
    const cambios = onGuardar.mock.calls[0][0];
    expect(cambios.c90).toBe('2');
    expect(cambios.esp).toContain('DF');
  } finally {
    await r.unmount();
  }
});

it('vaciar una cantidad guarda 0 explícito (quitar accesorio persiste frente al dibujo)', async () => {
  const onGuardar = vi.fn<(c: AccChanges) => void>();
  const r = await renderEnJsdom(
    <RciAccessoriesModal
      titulo="Accesorios del brazo · RRCI1"
      fila={{ ...fila, c90: 1 }}
      sistema="Húmedo"
      onGuardar={onGuardar}
      onCerrar={() => {}}
    />,
  );
  try {
    const codo = document.querySelector<HTMLInputElement>(
      '[aria-label="Cantidad de Codo 90° estándar"]',
    )!;
    expect(codo.value).toBe('1');
    escribir(codo, '');
    await r.flush();
    Array.from(document.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Guardar')!
      .click();
    await r.flush();
    expect(onGuardar.mock.calls[0][0].c90).toBe('0');
  } finally {
    await r.unmount();
  }
});

it('«Usar los del dibujo» invoca el callback de reset', async () => {
  const onUsar = vi.fn();
  const r = await renderEnJsdom(
    <RciAccessoriesModal
      titulo="Accesorios del brazo · RRCI1"
      fila={fila}
      sistema="Húmedo"
      onGuardar={() => {}}
      onUsarDibujo={onUsar}
      onCerrar={() => {}}
    />,
  );
  try {
    const btn = Array.from(document.querySelectorAll('button')).find((b) =>
      (b.textContent || '').includes('Usar los del dibujo'),
    )!;
    btn.click();
    await r.flush();
    expect(onUsar).toHaveBeenCalledTimes(1);
  } finally {
    await r.unmount();
  }
});
