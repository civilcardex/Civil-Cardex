// @vitest-environment jsdom
import { act, StrictMode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ModulePage from '../../pages/ModulePage.tsx';
import { ProjectCreationIntent } from '../../pages/auth/ProjectCreationIntent.tsx';
import { ProtectedRoute } from '../../components/ProtectedRoute.tsx';
import { consumirIntencionNavegacion, enlaceAbsoluto } from '../../lib/siteOrigins.ts';
import { renderEnJsdom } from '../render.tsx';

const { verificarAccesoModulo, auth } = vi.hoisted(() => ({
  verificarAccesoModulo: vi.fn<() => Promise<boolean | null>>(),
  auth: { user: { id: 'usuario' } as { id: string } | null, loading: false },
}));

vi.mock('../../context/AuthContext.tsx', () => ({ useAuth: () => auth }));
vi.mock('../../lib/subscriptions/subscriptionsService.ts', () => ({ verificarAccesoModulo }));
vi.mock('../../components/ModulePageLayout.tsx', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

function RutaActual() {
  const { pathname, search, hash } = useLocation();
  return <output>{pathname + search + hash}</output>;
}

async function montarApp(modulo: string, bloqueando = true) {
  const abrir = vi.fn();
  const vista = await renderEnJsdom(
    <StrictMode>
      <MemoryRouter initialEntries={['/proyectos?crear=' + modulo + '&vista=1#principal']}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route
              path="/proyectos"
              element={<ProjectCreationIntent bloqueando={bloqueando} onAbrir={abrir} />}
            />
          </Route>
          <Route path="*" element={null} />
        </Routes>
        <RutaActual />
      </MemoryRouter>
    </StrictMode>,
  );
  return { ...vista, abrir, ruta: () => vista.container.querySelector('output')?.textContent };
}

describe('Inicio de proyecto desde las páginas de módulo', () => {
  beforeEach(() => {
    auth.user = { id: 'usuario' };
    verificarAccesoModulo.mockReset();
  });

  it.each(['flow', 'manage'] as const)('envía %s a proyectos del origen app', async (modulo) => {
    const { container, unmount } = await renderEnJsdom(
      <MemoryRouter>
        <ModulePage moduleId={modulo} />
      </MemoryRouter>,
    );
    const boton = container.querySelector<HTMLButtonElement>('button.flow-cta, button.mh-cta')!;
    const original = window.location;
    const destino = { href: '' };
    Object.defineProperty(window, 'location', { value: destino, configurable: true });
    try {
      expect(boton.textContent).toContain('Iniciar nuevo proyecto');
      expect(boton.querySelector('[aria-hidden="true"]')?.textContent).toBe('rocket_launch');
      await act(async () => boton.click());
      expect(destino.href).toBe(enlaceAbsoluto('app', '/proyectos?crear=' + modulo));
      expect(verificarAccesoModulo).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, 'location', { value: original, configurable: true });
      await unmount();
    }
  });

  it('sin sesión conserva la intención para el ingreso o registro de app', async () => {
    auth.user = null;
    const vista = await montarApp('flow');
    expect(vista.ruta()).toBe('/login');
    expect(consumirIntencionNavegacion()).toBe('/proyectos?crear=flow&vista=1#principal');
    expect(consumirIntencionNavegacion()).toBeNull();
    expect(vista.abrir).not.toHaveBeenCalled();
    await vista.unmount();
  });

  it.each(['flow', 'manage'])(
    'abre una sola vez %s y conserva el resto de la ruta',
    async (modulo) => {
      verificarAccesoModulo.mockResolvedValue(true);
      const vista = await montarApp(modulo);
      expect(verificarAccesoModulo).toHaveBeenCalledWith(modulo);
      expect(vista.abrir).toHaveBeenCalledExactlyOnceWith(modulo);
      expect(vista.ruta()).toBe('/proyectos?vista=1#principal');
      await vista.unmount();
    },
  );

  it('con licencia vencida ofrece precios sin abrir el diálogo', async () => {
    verificarAccesoModulo.mockResolvedValue(false);
    const vista = await montarApp('manage');
    expect(vista.ruta()).toBe('/pricing?modulo=manage');
    expect(vista.abrir).not.toHaveBeenCalled();
    await vista.unmount();
  });

  it('permite reintentar un error de consulta', async () => {
    verificarAccesoModulo.mockResolvedValue(null);
    const vista = await montarApp('flow');
    expect(vista.container.querySelector('[role="alert"]')).not.toBeNull();
    expect(vista.abrir).not.toHaveBeenCalled();
    verificarAccesoModulo.mockResolvedValue(true);
    await act(async () => vista.container.querySelector('button')!.click());
    expect(vista.abrir).toHaveBeenCalledExactlyOnceWith('flow');
    await vista.unmount();
  });

  it('sin suscripciones solo acepta módulos conocidos', async () => {
    const invalida = await montarApp('otro', false);
    expect(invalida.abrir).not.toHaveBeenCalled();
    await invalida.unmount();
    const valida = await montarApp('manage', false);
    expect(valida.abrir).toHaveBeenCalledExactlyOnceWith('manage');
    expect(verificarAccesoModulo).not.toHaveBeenCalled();
    await valida.unmount();
  });
});
