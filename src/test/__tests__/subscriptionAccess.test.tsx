// @vitest-environment jsdom
/**
 * Vigencia en vivo dentro de un proyecto abierto: la factory `respuesta()` arma el RPC de
 * acceso con el reloj fijo en 2026-12-03T12:00:00Z (para que `proximo_cambio` venza a los
 * 5 s del caso) y `abrir()` monta el guard en /dibujoRedes/<id>. Ej: respuesta({ permiso:
 * 'vencido', acceso: false }) abre con aviso y sin cachear la denegación (R-05). El
 * beforeEach limpia la caché de acceso entre casos para que nada se filtre.
 */
import { act } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RequireModule from '../../components/subscriptions/RequireModule.tsx';
import { leerDetalleAcceso, type MotivoAcceso } from '../../lib/subscriptions/accessState.ts';
import {
  getWorkspaceWriteAccess,
  notifyWorkspaceWriteRejected,
  reportWorkspaceSave,
} from '../../lib/subscriptions/writeAccess.ts';
import { dispararRefetchSuscripciones } from '../../lib/subscriptions/subscriptionsService.ts';
import { renderEnJsdom } from '../render.tsx';
import { resetCacheAccesoParaTest } from '../../hooks/useSubscriptions.ts';

const { rpc, auth } = vi.hoisted(() => ({
  rpc: vi.fn(),
  auth: { user: { id: 'titular' }, loading: false },
}));
vi.mock('../../context/AuthContext.tsx', () => ({ useAuth: () => auth }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }));
vi.mock('../../lib/subscriptions/catalog.ts', () => ({ SUSCRIPCIONES_ACTIVAS: true }));

const proyectoId = '11111111-1111-4111-8111-111111111111';
const scope = { modulo: 'flow', proyectoId, userId: 'titular' } as const;

function respuesta({
  permiso = 'activo',
  acceso = true,
  proximo = null,
  puedeEditar = true,
  puedeLeer = true,
}: {
  permiso?: MotivoAcceso;
  acceso?: boolean;
  proximo?: string | null;
  puedeEditar?: boolean;
  puedeLeer?: boolean;
} = {}) {
  return {
    data: {
      ahora: '2026-12-03T12:00:00Z',
      sistema_activo: true,
      modulos: { flow: { acceso, motivo: permiso, proximo_cambio: proximo } },
      proyecto: { puede_leer: puedeLeer, puede_editar: puedeEditar, motivo: permiso },
    },
    error: null,
  };
}

async function abrir(children: React.ReactNode = <button type="button">Editar plano</button>) {
  return renderEnJsdom(
    <MemoryRouter initialEntries={[`/dibujoRedes/${proyectoId}`]}>
      <Routes>
        <Route
          path="/dibujoRedes/:proyectoId"
          element={<RequireModule modulo="flow">{children}</RequireModule>}
        />
        <Route path="/pricing" element={<p>Planes</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('vigencia de la suscripción en un proyecto abierto', () => {
  beforeEach(() => {
    rpc.mockReset();
    resetCacheAccesoParaTest();
  });
  afterEach(() => vi.useRealTimers());

  it('revalida al vencer y retira un proyecto que pierde el asiento', async () => {
    vi.useFakeTimers();
    rpc
      .mockResolvedValueOnce(respuesta({ proximo: '2026-12-03T12:00:05Z' }))
      .mockResolvedValueOnce(
        respuesta({ permiso: 'excedente', acceso: false, puedeLeer: false, puedeEditar: false }),
      );
    const ui = await abrir();
    try {
      expect(ui.container.textContent).toContain('Editar plano');
      expect(getWorkspaceWriteAccess(scope)).toBe('allowed');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });
      expect(rpc).toHaveBeenCalledTimes(2);
      expect(ui.container.textContent).toContain('fuera del cupo');
      expect(ui.container.textContent).not.toContain('Editar plano');
      expect(getWorkspaceWriteAccess(scope)).toBe('denied');
    } finally {
      await ui.unmount();
    }
  });

  it('conserva el proyecto y un borrador durante un fallo; restablece la edición al renovar', async () => {
    rpc
      .mockResolvedValueOnce(respuesta())
      .mockResolvedValueOnce({ data: null, error: { message: 'red' } });
    const ui = await abrir();
    try {
      const original = ui.container.querySelector('button');
      await act(async () => {
        expect(notifyWorkspaceWriteRejected(scope, { message: 'suscripcion_requerida' })).toBe(
          true,
        );
        reportWorkspaceSave(scope, 'plano-prueba', 'draft');
      });
      expect(ui.container.querySelector('[role="alert"]')?.textContent).toContain(
        'No pudimos comprobar',
      );
      expect(ui.container.textContent).toContain('pendientes guardados en este dispositivo');
      expect(ui.container.querySelector('[inert] button')).toBe(original);
      expect(getWorkspaceWriteAccess(scope)).toBe('checking');

      rpc.mockResolvedValueOnce(respuesta());
      await act(async () => dispararRefetchSuscripciones());
      expect(ui.container.querySelector('button')).toBe(original);
      expect(ui.container.querySelector('[inert]')).toBeNull();
      expect(getWorkspaceWriteAccess(scope)).toBe('allowed');
    } finally {
      await ui.unmount();
    }
  });

  it('comparte consultas del mismo alcance y descarta una respuesta incompleta', async () => {
    rpc.mockResolvedValue({ data: { sistema_activo: false }, error: null });
    const consulta = { modulo: scope.modulo, proyectoId: scope.proyectoId };
    const primera = leerDetalleAcceso(consulta, scope.userId);
    expect(leerDetalleAcceso(consulta, scope.userId)).toBe(primera);
    await expect(primera).resolves.toBeNull();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('con lectura sin edición (lector) el proyecto queda navegable y la edición bloqueada', async () => {
    rpc.mockResolvedValue(respuesta({ permiso: 'solo_lectura', puedeEditar: false }));
    const navegar = vi.fn();
    const editar = vi.fn();
    const exportar = vi.fn();
    const ui = await abrir(
      <>
        <nav>
          <button type="button" onClick={navegar}>
            Tablas
          </button>
        </nav>
        <button type="button" onClick={editar}>
          Editar plano
        </button>
        <button type="button" data-lectura="true" onClick={exportar}>
          Exportar
        </button>
      </>,
    );
    try {
      // H-03: `inert` solo mientras se verifica; con lectura autorizada hay navegación.
      expect(ui.container.querySelector('[inert]')).toBeNull();
      expect(ui.container.textContent).toContain('Editar plano');
      const pulsar = async (texto: string) => {
        const b = [...ui.container.querySelectorAll('button')].find(
          (el) => el.textContent === texto,
        )!;
        await act(async () => b.click());
      };
      await pulsar('Editar plano');
      expect(editar).not.toHaveBeenCalled();
      await pulsar('Tablas');
      expect(navegar).toHaveBeenCalledTimes(1);
      await pulsar('Exportar');
      expect(exportar).toHaveBeenCalledTimes(1);
      expect(
        [...ui.container.querySelectorAll('[role="status"]')].some((el) =>
          el.textContent?.includes('Solo lectura'),
        ),
      ).toBe(true);
      expect(getWorkspaceWriteAccess(scope)).toBe('denied');
    } finally {
      await ui.unmount();
    }
  });

  it('al VOLVER a entrar (desmontar y remontar el mismo módulo/proyecto) no reaparece el spinner de verificación', async () => {
    rpc.mockResolvedValue(respuesta());
    const ui = await abrir();
    try {
      expect(ui.container.textContent).toContain('Editar plano');
    } finally {
      await ui.unmount();
    }
    // La revalidación de fondo queda EN VUELO durante la segunda entrada: aun así abre
    // con el acceso ya confirmado, sin «Verificando suscripción…» a pantalla completa.
    // (Diferida y resuelta al final: una promesa eterna dejaría su entrada en el dedupe
    // en vuelo de accessState para los tests siguientes.)
    let resolver: (v: ReturnType<typeof respuesta>) => void = () => {};
    rpc.mockImplementation(
      () =>
        new Promise((res) => {
          resolver = res;
        }),
    );
    const ui2 = await abrir();
    try {
      expect(ui2.container.textContent).toContain('Editar plano');
      expect(ui2.container.textContent).not.toContain('Verificando suscripción');
    } finally {
      await ui2.unmount();
      resolver(respuesta());
    }
  });

  it('R-05: una denegación NO se cachea; al renovar, la nueva entrada abre el módulo', async () => {
    rpc.mockResolvedValueOnce(
      respuesta({ permiso: 'vencido', acceso: false, puedeEditar: false, puedeLeer: false }),
    );
    const ui = await abrir();
    try {
      expect(ui.container.textContent).toContain('Tu acceso a este módulo venció');
    } finally {
      await ui.unmount();
    }
    // Renovación en otra pestaña: el servidor ya concede acceso. Sin caché de la denegación,
    // la reentrada verifica de nuevo y termina en el módulo (no con el aviso de vencimiento).
    rpc.mockResolvedValueOnce(respuesta());
    const ui2 = await abrir();
    try {
      expect(ui2.container.textContent).toContain('Editar plano');
      expect(ui2.container.textContent).not.toContain('venció');
    } finally {
      await ui2.unmount();
    }
  });

  it('un titular vencido consulta su proyecto (sin inert) pero no edita', async () => {
    rpc.mockResolvedValue(
      respuesta({ permiso: 'vencido', acceso: false, puedeEditar: false, puedeLeer: true }),
    );
    const editar = vi.fn();
    const ui = await abrir(
      <button type="button" onClick={editar}>
        Editar plano
      </button>,
    );
    try {
      expect(ui.container.querySelector('[inert]')).toBeNull();
      const boton = ui.container.querySelector('button')!;
      await act(async () => boton.click());
      expect(editar).not.toHaveBeenCalled();
      expect(ui.container.querySelector('[role="alert"]')?.textContent).toContain('venció');
      expect(getWorkspaceWriteAccess(scope)).toBe('denied');
    } finally {
      await ui.unmount();
    }
  });
});
