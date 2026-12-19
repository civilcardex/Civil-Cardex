// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { NumInput } from '../shared/NumInput.tsx';
import { renderEnJsdom } from '../../../test/render.tsx';

// H-02 (auditoría 2026-12-11): mientras se teclea «1.234» no debe aplicarse el prefijo
// «1.23»; el modelo solo recibe una edición COMPLETA y válida (blur o Enter).

function inputDe(container: HTMLElement): HTMLInputElement {
  return container.querySelector('input')!;
}

async function teclear(input: HTMLInputElement, v: string): Promise<void> {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function salir(input: HTMLInputElement): Promise<void> {
  input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
}

describe('NumInput · edición completa', () => {
  it('no aplica prefijos: «1.234» tecleado carácter a carácter no emite «1.23»', async () => {
    const onChange = vi.fn();
    const r = await renderEnJsdom(<NumInput value={0} onChange={onChange} />);
    try {
      const input = inputDe(r.container);
      await act(async () => input.focus());
      for (const prefijo of ['1', '1.', '1.2', '1.23', '1.234']) {
        await act(async () => teclear(input, prefijo));
      }
      expect(onChange).not.toHaveBeenCalled();
      await act(async () => salir(input));
      // El texto final es ambiguo: se rechaza y el valor anterior queda intacto.
      expect(onChange).not.toHaveBeenCalled();
      expect(r.container.querySelector('.cm-num-error')).not.toBeNull();
      expect(input.getAttribute('aria-invalid')).toBe('true');
    } finally {
      await r.unmount();
    }
  });

  it('confirma al salir del campo cuando el texto completo es válido', async () => {
    const onChange = vi.fn();
    const r = await renderEnJsdom(<NumInput value={0} onChange={onChange} />);
    try {
      const input = inputDe(r.container);
      await act(async () => input.focus());
      for (const prefijo of ['1', '12', '123', '1234']) {
        await act(async () => teclear(input, prefijo));
      }
      expect(onChange).not.toHaveBeenCalled();
      await act(async () => salir(input));
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith(1234);
    } finally {
      await r.unmount();
    }
  });

  it('H-01: Escape descarta el borrador inválido y propaga la tecla sin confirmar', async () => {
    const onChange = vi.fn();
    const onKeyDown = vi.fn();
    const r = await renderEnJsdom(<NumInput value={0} onChange={onChange} onKeyDown={onKeyDown} />);
    try {
      const input = inputDe(r.container);
      await act(async () => input.focus());
      await act(async () => teclear(input, '1.234'));
      expect(input.getAttribute('aria-invalid')).toBe('true');
      await act(async () => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      expect(onChange).not.toHaveBeenCalled();
      expect(onKeyDown).toHaveBeenCalledTimes(1);
      // raw limpio: el aviso desaparece y el campo vuelve al valor guardado.
      expect(r.container.querySelector('.cm-num-error')).toBeNull();
      expect(input.getAttribute('aria-invalid')).toBeNull();
      expect(input.value).toBe('0');
    } finally {
      await r.unmount();
    }
  });

  it('H-04: dos campos con error simultáneo tienen ids de error únicos y bien asociados', async () => {
    const r = await renderEnJsdom(
      <>
        <NumInput value={0} onChange={vi.fn()} error="Error del campo A" />
        <NumInput value={0} onChange={vi.fn()} error="Error del campo B" />
      </>,
    );
    try {
      const inputs = [...r.container.querySelectorAll<HTMLInputElement>('input')];
      const errores = [...r.container.querySelectorAll<HTMLSpanElement>('.cm-num-error')];
      expect(inputs).toHaveLength(2);
      expect(errores).toHaveLength(2);
      expect(errores[0]!.id).not.toBe(errores[1]!.id);
      // Cada control describe SOLO su propio mensaje (aria-describedby -> ese id).
      expect(inputs[0]!.getAttribute('aria-describedby')).toBe(errores[0]!.id);
      expect(inputs[1]!.getAttribute('aria-describedby')).toBe(errores[1]!.id);
      expect(errores[0]!.textContent).toBe('Error del campo A');
      expect(errores[1]!.textContent).toBe('Error del campo B');
      expect(r.container.querySelectorAll('[id="cm-num-error"]')).toHaveLength(0);
    } finally {
      await r.unmount();
    }
  });

  it('confirma con Enter sin esperar al blur (1.234,56 pegado)', async () => {
    const onChange = vi.fn();
    const r = await renderEnJsdom(<NumInput value={0} onChange={onChange} />);
    try {
      const input = inputDe(r.container);
      await act(async () => input.focus());
      await act(async () => teclear(input, '1.234,56'));
      await act(async () => {
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      expect(onChange).toHaveBeenCalledWith(1234.56);
    } finally {
      await r.unmount();
    }
  });
});
