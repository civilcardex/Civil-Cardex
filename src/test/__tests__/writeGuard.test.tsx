// @vitest-environment jsdom
// WriteGuard (H-03): candado de solo lectura por contenedor. Fuera del provider todo es
// editable (ninguna tabla existente cambia); dentro, un lector navega/consulta pero no edita.
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import WriteGuard, { usePuedeEditar } from '../../components/shared/WriteGuard.tsx';
import { renderEnJsdom } from '../render.tsx';

function Sonda() {
  return <p data-testid="permiso">{String(usePuedeEditar())}</p>;
}

function Contenido({
  onEditar,
  onExportar,
  onNavegar,
  onAcordeon,
  onGuardar,
}: {
  onEditar: () => void;
  onExportar: () => void;
  onNavegar: () => void;
  onAcordeon: () => void;
  onGuardar: () => void;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onGuardar();
      }}
    >
      <nav>
        <button type="button" onClick={onNavegar}>
          Siguiente
        </button>
      </nav>
      <button type="button" onClick={onEditar}>
        Editar
      </button>
      <button type="button" data-lectura="true" onClick={onExportar}>
        Exportar
      </button>
      <button type="button" aria-expanded="false" onClick={onAcordeon}>
        Acordeón
      </button>
      <details>
        <summary>Más</summary>texto
      </details>
      <input aria-label="Nombre" />
      <button type="submit">Guardar</button>
    </form>
  );
}

async function abrir(puedeEditar: boolean) {
  const handlers = {
    onEditar: vi.fn(),
    onExportar: vi.fn(),
    onNavegar: vi.fn(),
    onAcordeon: vi.fn(),
    onGuardar: vi.fn(),
  };
  const ui = await renderEnJsdom(
    <WriteGuard puedeEditar={puedeEditar}>
      <Contenido {...handlers} />
    </WriteGuard>,
  );
  return { ui, ...handlers };
}

const boton = (ui: Awaited<ReturnType<typeof abrir>>['ui'], texto: string) =>
  [...ui.container.querySelectorAll('button')].find((b) => b.textContent === texto)!;

describe('WriteGuard', () => {
  it('fuera de un WriteGuard la cuenta se considera editable', async () => {
    const ui = await renderEnJsdom(<Sonda />);
    try {
      expect(ui.container.textContent).toBe('true');
    } finally {
      await ui.unmount();
    }
  });

  it('en solo lectura bloquea botones de edición y envío, pero deja navegar, acordeón y exportar', async () => {
    const f = await abrir(false);
    try {
      await act(async () => boton(f.ui, 'Editar').click());
      expect(f.onEditar).not.toHaveBeenCalled();
      await act(async () => boton(f.ui, 'Guardar').click());
      expect(f.onGuardar).not.toHaveBeenCalled();

      await act(async () => boton(f.ui, 'Siguiente').click());
      expect(f.onNavegar).toHaveBeenCalledTimes(1);
      await act(async () => boton(f.ui, 'Exportar').click());
      expect(f.onExportar).toHaveBeenCalledTimes(1);
      await act(async () => boton(f.ui, 'Acordeón').click());
      expect(f.onAcordeon).toHaveBeenCalledTimes(1);

      // Aviso accesible del estado.
      expect(f.ui.container.querySelector('[role="status"]')?.textContent).toContain(
        'Solo lectura',
      );
    } finally {
      await f.ui.unmount();
    }
  });

  it('en solo lectura bloquea la escritura en campos (teclas de edición), no Tab', async () => {
    const f = await abrir(false);
    try {
      const input = f.ui.container.querySelector('input')!;
      const tecla = (key: string) => {
        const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        input.dispatchEvent(e);
        return e.defaultPrevented;
      };
      expect(tecla('a')).toBe(true);
      expect(tecla('Backspace')).toBe(true);
      expect(tecla('Tab')).toBe(false);
      expect(tecla('ArrowLeft')).toBe(false);
    } finally {
      await f.ui.unmount();
    }
  });

  it('el submit del formulario se frena aunque llegue por Enter', async () => {
    const f = await abrir(false);
    try {
      const form = f.ui.container.querySelector('form')!;
      let evento!: Event;
      await act(async () => {
        evento = new Event('submit', { bubbles: true, cancelable: true });
        form.dispatchEvent(evento);
      });
      expect(evento.defaultPrevented).toBe(true);
      expect(f.onGuardar).not.toHaveBeenCalled();
    } finally {
      await f.ui.unmount();
    }
  });

  it('con permiso de edición nada se bloquea', async () => {
    const f = await abrir(true);
    try {
      await act(async () => boton(f.ui, 'Editar').click());
      expect(f.onEditar).toHaveBeenCalledTimes(1);
      const input = f.ui.container.querySelector('input')!;
      const e = new KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true });
      input.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
      expect(f.ui.container.querySelector('[role="status"]')).toBeNull();
    } finally {
      await f.ui.unmount();
    }
  });
});
