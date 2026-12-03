// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../test/render.tsx';
import { PerfilPaisPanel } from '../config/ProfileCountryPanel.tsx';
import { EditableSection } from '../shared/EditLock.tsx';

const { rpc, patch, showToast } = vi.hoisted(() => ({
  rpc: vi.fn(),
  patch: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../../../lib/supabase.ts', () => ({ supabase: { rpc } }));
vi.mock('../shared/Toast.tsx', () => ({ showToast }));
vi.mock('../context.tsx', () => ({
  useCivilManager: () => ({
    state: { economiaRevision: true, config: { pais: 'CO' }, config_listas: { perfiles_pais: [] } },
    patch,
  }),
}));

async function montarPanel() {
  const render = await renderEnJsdom(
    <EditableSection dim={false}>
      <PerfilPaisPanel />
    </EditableSection>,
  );
  const confirmar = [...render.container.querySelectorAll('button')].find(
    (boton) => boton.textContent === 'Confirmar parámetros revisados',
  )!;
  return { ...render, confirmar };
}

describe('confirmación de parámetros económicos', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('cm_proyecto_activo_id', 'proyecto-1');
  });

  afterEach(() => localStorage.removeItem('cm_proyecto_activo_id'));

  it('permite confirmar en lectura y espera la respuesta antes de quitar el aviso', async () => {
    let resolver!: (respuesta: { error: null }) => void;
    rpc.mockReturnValueOnce(
      new Promise((resolve) => {
        resolver = resolve;
      }),
    );
    const { container, confirmar, unmount } = await montarPanel();
    try {
      expect(container.querySelector('fieldset')?.disabled).toBe(true);
      expect(confirmar.disabled).toBe(false);
      await act(async () => confirmar.click());
      expect(rpc).toHaveBeenCalledExactlyOnceWith('cm_confirmar_economia', {
        p_proyecto_id: 'proyecto-1',
      });
      expect(confirmar.disabled).toBe(true);
      expect(confirmar.textContent).toBe('Confirmando…');
      expect(patch).not.toHaveBeenCalled();

      await act(async () => resolver({ error: null }));
      expect(patch).toHaveBeenCalledExactlyOnceWith({ economiaRevision: false });
      expect(showToast).toHaveBeenCalledWith('Parámetros económicos confirmados');
    } finally {
      await unmount();
    }
  });

  it.each([
    ['rechazo del servidor', 'El propietario debe guardar'],
    ['fallo de conexión', 'Vuelve a intentarlo'],
  ])('mantiene el aviso y permite reintentar tras un %s', async (caso, mensaje) => {
    if (caso === 'rechazo del servidor') {
      rpc.mockResolvedValueOnce({ error: { message: 'no_autorizado_o_economia_pendiente' } });
    } else {
      rpc.mockRejectedValueOnce(new Error('sin conexión'));
    }
    const { container, confirmar, unmount } = await montarPanel();
    try {
      await act(async () => confirmar.click());
      expect(container.querySelector('[role="alert"]')?.textContent).toContain(mensaje);
      expect(confirmar.disabled).toBe(false);
      expect(patch).not.toHaveBeenCalled();
    } finally {
      await unmount();
    }
  });
});
