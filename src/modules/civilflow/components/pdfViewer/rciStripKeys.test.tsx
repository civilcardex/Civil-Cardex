// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { RciSlStrip } from './ViewerStage.tsx';
import type { RciStripLectura } from './rciStripState.ts';

// R-07 (revisión 2026-12-11): Escape debe descartar SIN escribir (el blur posterior ya no
// confirma con el borrador del render anterior) y Enter debe confirmar EXACTAMENTE una vez.

const escribirSl = vi.fn((..._args: unknown[]) => ({ ok: true }) as { ok: true });
vi.mock('./rciStripState.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./rciStripState.ts')>();
  return { ...real, escribirSl: (...args: unknown[]) => escribirSl(...args) };
});

const lectura = {
  planId: 'PA',
  fila: { S: '3.7', L: '3.5' },
  tipologia: { id: 'T1', roc: { Nreq: 10 } },
  nombreTipologia: 'T1',
  globalS: '',
  globalL: '',
} as unknown as RciStripLectura;

const cuenta = { dibujados: 0, enFlujo: 0, gabDibujado: false };

// Escribir el valor con el setter nativo del prototipo (no input.value =): React trae su
// propio tracker y, si ve el mismo valor, NO dispararía onChange. Ej: teclear(input, '4.2', 'Escape').
// editar() usa la misma escritura, pero sin el keydown final.
async function teclear(input: HTMLInputElement, v: string, key: 'Enter' | 'Escape') {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

async function editar(input: HTMLInputElement, v: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('franja S/L · R-07', () => {
  beforeEach(() => escribirSl.mockClear());

  it('Escape descarta sin escribir y Enter confirma una sola vez', async () => {
    const r = await renderEnJsdom(<RciSlStrip lectura={lectura} cuenta={cuenta} />);
    try {
      const inputS = r.container.querySelector<HTMLInputElement>('input')!;
      /* Con foco REAL: sin él, el blur() del handler no dispara onBlur y el test pasaría
       * aunque salidaRef no existiera (el doble commit quedaría sin ejercitar). */
      await act(async () => {
        inputS.focus();
        await teclear(inputS, '4.2', 'Escape');
      });
      expect(escribirSl).not.toHaveBeenCalled();
      expect(document.activeElement).not.toBe(inputS); // el Escape sí sacó el foco (blur real)
      await act(async () => {
        inputS.focus();
        await teclear(inputS, '4.2', 'Enter');
      });
      expect(escribirSl).toHaveBeenCalledTimes(1);
      expect(escribirSl.mock.calls[0]?.[2]).toBe('4.2');
      expect(document.activeElement).not.toBe(inputS); // el Enter también bluró de verdad
      /* Paso final: editar y salir con blur (sin Enter/Escape) SÍ confirma — la marca de
       * salida anterior quedó limpia en onFocus/onBlur y no se traga este commit. */
      await act(async () => {
        inputS.focus();
        await editar(inputS, '5.1');
        inputS.blur();
      });
      expect(escribirSl).toHaveBeenCalledTimes(2);
      expect(escribirSl.mock.calls[1]?.[2]).toBe('5.1');
    } finally {
      await r.unmount();
    }
  });
});
