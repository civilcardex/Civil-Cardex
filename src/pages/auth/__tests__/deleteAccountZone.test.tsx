// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { act } from 'react';
import { MemoryRouter } from 'react-router';
import { renderEnJsdom } from '../../../test/render.tsx';
import { DeleteAccountZone } from '../DeleteAccountZone.tsx';

/* Supabase de mentira: el test no envía nada (solo ejercita el habilitado del botón final)
 * pero el import del cliente real lanzaría sin env. */
const h = vi.hoisted(() => ({
  supabase: {
    functions: { invoke: vi.fn(async () => ({ data: { ok: true }, error: null })) },
    auth: { signOut: vi.fn(async () => ({ error: null })) },
  },
}));

vi.mock('../../../lib/supabase', () => ({ supabase: h.supabase }));

/** Escribe en un input controlado saltando el tracker de React (setter nativo del prototipo). */
function escribir(input: HTMLInputElement, valor: string): void {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function escribirEn(container: HTMLElement, selector: string, valor: string): Promise<void> {
  const input = container.querySelector<HTMLInputElement>(selector);
  expect(input, `falta el input ${selector}`).not.toBeNull();
  await act(async () => {
    escribir(input as HTMLInputElement, valor);
    await Promise.resolve();
  });
}

function botonFinal(container: HTMLElement): HTMLButtonElement {
  const btn = [...container.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === 'Eliminar definitivamente',
  );
  expect(btn, 'falta el botón final').toBeDefined();
  return btn as HTMLButtonElement;
}

describe('DeleteAccountZone', () => {
  it('el botón final se habilita solo con correo coincidente (trim/mayúsculas) + contraseña', async () => {
    const { container, unmount } = await renderEnJsdom(
      <MemoryRouter>
        <DeleteAccountZone correoUsuario="ana@x.com" />
      </MemoryRouter>,
    );
    const abrir = [...container.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Eliminar mi cuenta',
    );
    expect(abrir, 'falta el botón de apertura').toBeDefined();
    await act(async () => {
      abrir?.click();
      await Promise.resolve();
    });

    // Correo precargado coincide, pero sin contraseña el botón final sigue deshabilitado.
    expect(botonFinal(container).disabled).toBe(true);

    await escribirEn(container, '#delete-account-password', 'secreto');
    expect(botonFinal(container).disabled).toBe(false);

    // Otro correo → deshabilitado otra vez.
    await escribirEn(container, '#delete-account-email', 'otro@x.com');
    expect(botonFinal(container).disabled).toBe(true);

    // Mismo correo con espacios y mayúsculas → habilitado (comparación trim + minúsculas).
    await escribirEn(container, '#delete-account-email', '  ANA@X.COM ');
    expect(botonFinal(container).disabled).toBe(false);

    await unmount();
  });
});
