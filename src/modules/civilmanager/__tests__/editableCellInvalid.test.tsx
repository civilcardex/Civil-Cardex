// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { EditableCell } from '../shared/EditableCell.tsx';
import { renderEnJsdom } from '../../../test/render.tsx';

// H-04: un importe ambiguo («850.000») NO se pierde en silencio — se conserva tipeado con
// borde rojo y aviso; al corregir («850000») confirma. El rechazo lo fija parseNumInput.
describe('EditableCell numérica con importe ambiguo', () => {
  it('rechaza 850.000 con aviso visible y confirma 850000 al corregir', async () => {
    const commits: string[] = [];
    const { container, unmount, flush } = await renderEnJsdom(
      <EditableCell editing value="0" tipo="numero" onCommit={(v) => commits.push(v)} />,
    );
    try {
      const input = container.querySelector('input')!;
      const teclear = async (v: string) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        // React delega onBlur en el nativo 'focusout' (blur NO dispara los handlers).
        input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        await flush();
      };
      await teclear('850.000');
      expect(commits).toEqual([]);
      expect(container.querySelector('.cm-num-error')).not.toBeNull();
      expect(input.getAttribute('aria-invalid')).toBe('true');
      await teclear('850000');
      expect(container.querySelector('.cm-num-error')).toBeNull();
      expect(commits).toEqual(['850000']);
    } finally {
      await unmount();
    }
  });
});

describe('R-06 - Enter confirma el importe vigente antes de avanzar', () => {
  it('la celda numerica emite el valor tecleado una vez y luego avanza', async () => {
    const commits: string[] = [];
    let avances = 0;
    const { container, unmount, flush } = await renderEnJsdom(
      <EditableCell
        editing
        value="0"
        tipo="moneda"
        onCommit={(v) => commits.push(v)}
        onKeyDown={() => {
          avances += 1;
        }}
      />,
    );
    try {
      const input = container.querySelector('input') as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        '850000',
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await flush();
      expect(commits).toEqual(['850000']);
      expect(avances).toBe(1);
    } finally {
      await unmount();
    }
  });

  it('un importe ambiguo no avanza y conserva el valor previo', async () => {
    const commits: string[] = [];
    let avances = 0;
    const { container, unmount, flush } = await renderEnJsdom(
      <EditableCell
        editing
        value="0"
        tipo="moneda"
        onCommit={(v) => commits.push(v)}
        onKeyDown={() => {
          avances += 1;
        }}
      />,
    );
    try {
      const input = container.querySelector('input') as HTMLInputElement;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
        input,
        '1.234',
      );
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await flush();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await flush();
      expect(commits).toEqual([]);
      expect(avances).toBe(0);
    } finally {
      await unmount();
    }
  });
});

// H-01: el input de texto comparte la clase 'cm-ni' con el numérico, pero su Enter NO debe
// pasar por parseNumInput («Cemento» se perdía, «0012» se volvía «12»); y Escape debe llegar
// a onKeyDown para que handleTabKeyDown cierre la fila (setEditIdx(null)).
describe('H-01 - texto exacto en Enter y Escape notificado al consumidor', () => {
  async function montar(tipo: 'texto' | 'moneda', inicial: string) {
    const commits: string[] = [];
    const estado = { teclas: 0 };
    const r = await renderEnJsdom(
      <EditableCell
        editing
        value={inicial}
        tipo={tipo}
        onCommit={(v) => commits.push(v)}
        onKeyDown={() => {
          estado.teclas += 1;
        }}
      />,
    );
    const input = r.container.querySelector('input') as HTMLInputElement;
    const teclear = async (v: string) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await r.flush();
    };
    const pulsar = async (key: string) => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await r.flush();
    };
    return { ...r, input, commits, estado, teclear, pulsar };
  }

  it('Enter en texto confirma «Cemento» exacto y avanza', async () => {
    const c = await montar('texto', '');
    try {
      await c.teclear('Cemento');
      await c.pulsar('Enter');
      expect(c.commits).toEqual(['Cemento']);
      expect(c.estado.teclas).toBe(1);
    } finally {
      await c.unmount();
    }
  });

  it('Enter en texto confirma «0012» sin parsearlo a «12» y avanza', async () => {
    const c = await montar('texto', '');
    try {
      await c.teclear('0012');
      await c.pulsar('Enter');
      expect(c.commits).toEqual(['0012']);
      expect(c.estado.teclas).toBe(1);
    } finally {
      await c.unmount();
    }
  });

  it('Escape en texto no confirma y avisa al consumidor para cerrar la fila', async () => {
    const c = await montar('texto', 'Arena');
    try {
      await c.teclear('Cemento');
      await c.pulsar('Escape');
      expect(c.commits).toEqual([]);
      expect(c.estado.teclas).toBe(1);
    } finally {
      await c.unmount();
    }
  });

  it('Escape en moneda no confirma el borrador y avisa al consumidor', async () => {
    const c = await montar('moneda', '0');
    try {
      await c.teclear('850000');
      await c.pulsar('Escape');
      expect(c.commits).toEqual([]);
      expect(c.estado.teclas).toBe(1);
    } finally {
      await c.unmount();
    }
  });
});
