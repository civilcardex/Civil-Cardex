// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act } from 'react';
import { renderYVer } from '../../../test/render.tsx';
import { useProfileData, type ProfileUser } from '../useProfileData.ts';
import { useProfileProjects } from '../useProfileProjects.ts';
import { useProfileOpening } from '../useProfileOpening.ts';
import { useProfileLogout } from '../useProfileLogout.ts';
import { fetchPerfil, savePerfil } from '../../../lib/profile/profileService.ts';
import {
  fetchProyectos,
  deleteProyecto,
  type ProyectoRow,
} from '../../../modules/civilflow/services/projectsService.ts';
import {
  fetchCmProyectos,
  deleteCmProyecto,
} from '../../../modules/civilmanager/services/cmProjectsService.ts';
import {
  getActiveProyectoId,
  setActiveProyectoId,
} from '../../../modules/civilflow/services/storageService.ts';
import { abrirProyectoCf } from '../workspaceHandoff.ts';
import { leerDetalleAcceso } from '../../../lib/subscriptions/accessState.ts';
import { clearLocalWorkspace } from '../../../modules/civilflow/services/workspaceReset.ts';
import { devError } from '../../../utils/devError.ts';

/* Caracterización de los hooks extraídos de ProfilePage (extracción verbatim, sin cambio de
   comportamiento): datos del perfil con edición inline, listado de proyectos CF+CM con
   borrado, apertura con guard de concurrencia, y cierre de sesión. */

const h = vi.hoisted(() => {
  return {
    supabase: {
      auth: {
        refreshSession: vi.fn(),
        signOut: vi.fn(),
      },
    },
    storage: {
      activo: null as string | null,
      escrituras: [] as (string | null)[],
    },
  };
});

vi.mock('../../../lib/supabase', () => ({ supabase: h.supabase }));

vi.mock('../../../lib/profile/profileService.ts', () => ({
  fetchPerfil: vi.fn(),
  savePerfil: vi.fn(),
}));

vi.mock('../../../utils/devError.ts', () => ({ devError: vi.fn() }));

vi.mock('../../../modules/civilflow/services/projectsService.ts', () => ({
  fetchProyectos: vi.fn(),
  deleteProyecto: vi.fn(),
}));

vi.mock('../../../modules/civilmanager/services/cmProjectsService.ts', () => ({
  fetchCmProyectos: vi.fn(),
  deleteCmProyecto: vi.fn(),
}));

vi.mock('../../../modules/civilflow/services/storageService.ts', () => ({
  getActiveProyectoId: () => h.storage.activo,
  setActiveProyectoId: (id: string | null) => {
    h.storage.activo = id;
    h.storage.escrituras.push(id);
  },
}));

vi.mock('../workspaceHandoff.ts', () => ({
  abrirProyectoCf: vi.fn(async () => true),
}));

vi.mock('../../../lib/subscriptions/accessState.ts', () => ({
  leerDetalleAcceso: vi.fn(),
}));

vi.mock('../../../lib/subscriptions/catalog.ts', () => ({
  SUSCRIPCIONES_ACTIVAS: true,
}));

vi.mock('../../../modules/civilflow/services/workspaceReset.ts', () => ({
  clearLocalWorkspace: vi.fn(),
}));

const USUARIO: ProfileUser = { id: 'u1', email: 'ana@x.com' };

const PERFIL_FILA = {
  nombre: 'Ana',
  apellido: 'Gómez',
  profesion: 'Ingeniera Civil',
  matricula: '123A',
  telefono: '310',
};

function span(cont: HTMLElement, test: string): string {
  return cont.querySelector(`[data-test="${test}"]`)?.textContent ?? '(ausente)';
}

function boton(cont: HTMLElement, aria: string): HTMLButtonElement {
  const el = cont.querySelector(`button[aria-label="${aria}"]`);
  expect(el, `falta el botón ${aria}`).not.toBeNull();
  return el as HTMLButtonElement;
}

async function click(cont: HTMLElement, aria: string): Promise<void> {
  await act(async () => {
    boton(cont, aria).click();
    await Promise.resolve();
  });
}

/** Probe mínimo que expone el estado del hook de datos en el DOM (caracterización). */
function DataProbe({ user }: { user: ProfileUser | null }) {
  const d = useProfileData({ user });
  return (
    <div>
      <span data-test="loading">{String(d.loading)}</span>
      <span data-test="nombre">{d.nombreCompleto || '—'}</span>
      <span data-test="perfil">{JSON.stringify(d.perfil)}</span>
      {d.editField === null ? (
        <span data-test="editor">(cerrado)</span>
      ) : (
        <span data-test="editor">{`${d.editField}:${d.editValue}`}</span>
      )}
      {d.editError ? <span role="alert">{d.editError}</span> : null}
      <button type="button" aria-label="iniciar" onClick={() => d.handleEditStart('telefono')}>
        iniciar
      </button>
      <button type="button" aria-label="escribir" onClick={() => d.setEditValue('311')}>
        escribir
      </button>
      <button type="button" aria-label="guardar" onClick={() => void d.handleEditSave('telefono')}>
        guardar
      </button>
      <button type="button" aria-label="cancelar" onClick={() => d.handleEditCancel()}>
        cancelar
      </button>
      <input
        aria-label="Telefono"
        value={d.editValue}
        onChange={() => {}}
        onKeyDown={(e) => d.handleEditKeyDown(e, 'telefono')}
      />
    </div>
  );
}

/** Probe mínimo del hook de proyectos (caracterización). */
function ProjectsProbe({ cerrarCf, cerrarCm }: { cerrarCf: () => void; cerrarCm: () => void }) {
  const p = useProfileProjects({
    user: USUARIO,
    cerrarConfirmCf: cerrarCf,
    cerrarConfirmCm: cerrarCm,
  });
  return (
    <div>
      <span data-test="cf">{p.proyectos.map((x) => x.id).join(',')}</span>
      <span data-test="cm">{p.cmProyectos.map((x) => x.id).join(',')}</span>
      <span data-test="loading">{String(p.proyLoading)}</span>
      <span data-test="cmListError">{String(p.cmListError)}</span>
      <button type="button" aria-label="borrar-cf" onClick={() => void p.handleDeleteProject('p1')}>
        borrar cf
      </button>
      <button
        type="button"
        aria-label="borrar-cm"
        onClick={() => void p.handleDeleteCmProyecto('cm1')}
      >
        borrar cm
      </button>
    </div>
  );
}

/** Probe mínimo del hook de apertura (caracterización). */
function OpeningProbe({ navigate }: { navigate: (to: string) => void }) {
  const o = useProfileOpening({ user: USUARIO, projectCtx: null, plansCtx: null, navigate });
  const proyCf = { id: 'p1', user_id: 'u1', codigo: 'C1', nombre: 'P1' } as ProyectoRow;
  return (
    <div>
      <span data-test="error">{o.errorApertura || ''}</span>
      <span data-test="opening">{o.openingId || ''}</span>
      <span data-test="cmOpening">{o.cmOpeningId || ''}</span>
      <button type="button" aria-label="abrir-cf" onClick={() => void o.openProyecto(proyCf)}>
        cf
      </button>
      <button
        type="button"
        aria-label="abrir-cm"
        onClick={() =>
          void o.openCmProyecto({ id: 'cm1', codigo: 'M1', nombre: 'M1', created_at: '2026-01-01' })
        }
      >
        cm
      </button>
    </div>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  h.storage.activo = null;
  h.storage.escrituras = [];
  window.alert = vi.fn();
});

describe('useProfileData', () => {
  it('monta el perfil traído y termina la carga', async () => {
    vi.mocked(fetchPerfil).mockResolvedValue({
      data: PERFIL_FILA,
      error: null,
    } as never);
    const cont = await renderYVer(<DataProbe user={USUARIO} />);
    expect(span(cont, 'loading')).toBe('false');
    expect(span(cont, 'nombre')).toBe('Ana Gómez');
    expect(span(cont, 'perfil')).toContain('"matricula":"123A"');
  });

  it('ante 401 refresca la sesión y reintenta sin mostrar error', async () => {
    vi.mocked(fetchPerfil)
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'JWT expired', status: 401 },
      } as never)
      .mockResolvedValueOnce({ data: PERFIL_FILA, error: null } as never);
    const cont = await renderYVer(<DataProbe user={USUARIO} />);
    expect(h.supabase.auth.refreshSession).toHaveBeenCalledTimes(1);
    expect(span(cont, 'loading')).toBe('false');
    expect(span(cont, 'nombre')).toBe('Ana Gómez');
  });

  it('sin usuario no consulta y deja de cargar', async () => {
    const cont = await renderYVer(<DataProbe user={null} />);
    expect(fetchPerfil).not.toHaveBeenCalled();
    expect(span(cont, 'loading')).toBe('false');
    expect(span(cont, 'nombre')).toBe('—');
  });

  it('guardar sin cambios cierra el editor y NO llama save_perfil', async () => {
    vi.mocked(fetchPerfil).mockResolvedValue({ data: PERFIL_FILA, error: null } as never);
    const cont = await renderYVer(<DataProbe user={USUARIO} />);
    await click(cont, 'iniciar');
    expect(span(cont, 'editor')).toBe('telefono:310');
    await click(cont, 'guardar');
    expect(savePerfil).not.toHaveBeenCalled();
    expect(span(cont, 'editor')).toBe('(cerrado)');
  });

  it('guardado fallido mantiene el editor abierto con el borrador y muestra el error', async () => {
    vi.mocked(fetchPerfil).mockResolvedValue({ data: PERFIL_FILA, error: null } as never);
    vi.mocked(savePerfil).mockResolvedValue({
      data: null,
      error: { message: 'fallo BD' },
    } as never);
    const cont = await renderYVer(<DataProbe user={USUARIO} />);
    await click(cont, 'iniciar');
    await click(cont, 'escribir');
    await click(cont, 'guardar');
    expect(savePerfil).toHaveBeenCalledTimes(1);
    expect(savePerfil).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'ana@x.com', telefono: '311' }),
    );
    // El borrador se conserva y el editor NO se cierra.
    expect(span(cont, 'editor')).toBe('telefono:311');
    expect(cont.querySelector('[role="alert"]')?.textContent).toBe('fallo BD');
  });

  it('guardado exitoso actualiza el campo y cierra el editor', async () => {
    vi.mocked(fetchPerfil).mockResolvedValue({ data: PERFIL_FILA, error: null } as never);
    vi.mocked(savePerfil).mockResolvedValue({ data: null, error: null } as never);
    const cont = await renderYVer(<DataProbe user={USUARIO} />);
    await click(cont, 'iniciar');
    await click(cont, 'escribir');
    await click(cont, 'guardar');
    expect(span(cont, 'editor')).toBe('(cerrado)');
    expect(span(cont, 'perfil')).toContain('"telefono":"311"');
    expect(devError).not.toHaveBeenCalled();
  });

  it('Enter en el input guarda y Escape cancela', async () => {
    vi.mocked(fetchPerfil).mockResolvedValue({ data: PERFIL_FILA, error: null } as never);
    vi.mocked(savePerfil).mockResolvedValue({ data: null, error: null } as never);
    const cont = await renderYVer(<DataProbe user={USUARIO} />);
    await click(cont, 'iniciar');
    const input = cont.querySelector('input[aria-label="Telefono"]');
    expect(input).not.toBeNull();
    await act(async () => {
      input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await Promise.resolve();
    });
    expect(span(cont, 'editor')).toBe('(cerrado)');
    await click(cont, 'iniciar');
    await click(cont, 'escribir');
    await act(async () => {
      cont
        .querySelector('input[aria-label="Telefono"]')!
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await Promise.resolve();
    });
    expect(savePerfil).toHaveBeenCalledTimes(1);
    expect(span(cont, 'editor')).toBe('(cerrado)');
  });
});

describe('useProfileProjects', () => {
  it('carga CF y CM en paralelo y expone las dos listas', async () => {
    vi.mocked(fetchProyectos).mockResolvedValue([
      { id: 'p1', user_id: 'u1', codigo: 'C1', nombre: 'P1' },
      { id: 'p2', user_id: 'u1', codigo: 'C2', nombre: 'P2' },
    ] as ProyectoRow[]);
    vi.mocked(fetchCmProyectos).mockResolvedValue({
      rows: [{ id: 'cm1', codigo: 'M1', nombre: 'M1', created_at: '2026-01-01' }],
      next: null,
    } as never);
    const cont = await renderYVer(<ProjectsProbe cerrarCf={() => {}} cerrarCm={() => {}} />);
    expect(span(cont, 'loading')).toBe('false');
    expect(span(cont, 'cf')).toBe('p1,p2');
    expect(span(cont, 'cm')).toBe('cm1');
    expect(span(cont, 'cmListError')).toBe('false');
  });

  it('borrar el proyecto ACTIVO quita la fila y limpia el puntero de proyecto activo', async () => {
    vi.mocked(fetchProyectos).mockResolvedValue([
      { id: 'p1', user_id: 'u1', codigo: 'C1', nombre: 'P1' },
    ] as ProyectoRow[]);
    vi.mocked(fetchCmProyectos).mockResolvedValue({ rows: [], next: null } as never);
    h.storage.activo = 'p1';
    const cerrarCf = vi.fn();
    const cont = await renderYVer(<ProjectsProbe cerrarCf={cerrarCf} cerrarCm={() => {}} />);
    vi.mocked(deleteProyecto).mockResolvedValue(true);
    await click(cont, 'borrar-cf');
    expect(deleteProyecto).toHaveBeenCalledWith('p1');
    expect(span(cont, 'cf')).toBe('');
    expect(getActiveProyectoId()).toBeNull();
    expect(cerrarCf).toHaveBeenCalledTimes(1);
  });

  it('borrar un proyecto CM quita la fila y cierra su confirmación', async () => {
    vi.mocked(fetchProyectos).mockResolvedValue([] as ProyectoRow[]);
    vi.mocked(fetchCmProyectos).mockResolvedValue({
      rows: [{ id: 'cm1', codigo: 'M1', nombre: 'M1', created_at: '2026-01-01' }],
      next: null,
    } as never);
    const cerrarCm = vi.fn();
    const cont = await renderYVer(<ProjectsProbe cerrarCf={() => {}} cerrarCm={cerrarCm} />);
    vi.mocked(deleteCmProyecto).mockResolvedValue(true);
    await click(cont, 'borrar-cm');
    expect(span(cont, 'cm')).toBe('');
    expect(cerrarCm).toHaveBeenCalledTimes(1);
    // El puntero de proyecto activo CF no se toca en un borrado CM.
    expect(h.storage.escrituras).toEqual([]);
  });
});

describe('useProfileOpening', () => {
  it('bloquea la segunda apertura mientras la primera está en vuelo', async () => {
    vi.mocked(leerDetalleAcceso).mockResolvedValue({
      sistema_activo: true,
      ahora: '2026-01-01T00:00:00Z',
      modulos: {},
      proyecto: { puede_leer: true, puede_editar: true, motivo: 'activo' },
    } as never);
    // CF en vuelo: el traspaso nunca resuelve dentro del test.
    vi.mocked(abrirProyectoCf).mockImplementation(() => new Promise<boolean>(() => {}) as never);
    const navigate = vi.fn();
    const cont = await renderYVer(<OpeningProbe navigate={navigate} />);
    await click(cont, 'abrir-cf');
    expect(span(cont, 'opening')).toBe('p1');
    await click(cont, 'abrir-cm');
    // El guard de concurrencia: no marca cmOpeningId ni navega.
    expect(span(cont, 'cmOpening')).toBe('');
    expect(navigate).not.toHaveBeenCalled();
    expect(abrirProyectoCf).toHaveBeenCalledTimes(1);
  });

  it('sin acceso de lectura muestra el error, no traspasa y libera el guard', async () => {
    vi.mocked(leerDetalleAcceso).mockResolvedValue({
      sistema_activo: true,
      ahora: '2026-01-01T00:00:00Z',
      modulos: {},
      proyecto: { puede_leer: false, puede_editar: false, motivo: 'revocado' },
    } as never);
    const navigate = vi.fn();
    const cont = await renderYVer(<OpeningProbe navigate={navigate} />);
    await click(cont, 'abrir-cf');
    expect(abrirProyectoCf).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(span(cont, 'error')).toBe('El proyecto ya no está disponible para tu cuenta.');
    // El finally del guard dejó la apertura libre para reintentar.
    expect(span(cont, 'opening')).toBe('');
  });

  it('abre el proyecto CM: semilla localStorage y navegación al workarea', async () => {
    vi.mocked(leerDetalleAcceso).mockResolvedValue({
      sistema_activo: true,
      ahora: '2026-01-01T00:00:00Z',
      modulos: {},
      proyecto: { puede_leer: true, puede_editar: true, motivo: 'activo' },
    } as never);
    const navigate = vi.fn();
    const cont = await renderYVer(<OpeningProbe navigate={navigate} />);
    await click(cont, 'abrir-cm');
    expect(localStorage.getItem('cm_proyecto_activo_id')).toBe('cm1');
    expect(localStorage.getItem('cm_proyecto_activo_nombre')).toBe('M1');
    expect(navigate).toHaveBeenCalledWith('/civilmanagerareatrabajo');
    expect(abrirProyectoCf).not.toHaveBeenCalled();
    expect(span(cont, 'cmOpening')).toBe('');
  });
});

describe('useProfileLogout', () => {
  it('confirmar limpia la marca "no recordar" y el workspace, firma la salida y navega a /', async () => {
    localStorage.setItem('civilflow_no_recordar', '1');
    h.supabase.auth.signOut.mockResolvedValue({} as never);
    const navigate = vi.fn();
    function LogoutProbe({ navigate }: { navigate: (to: string) => void }) {
      const { confirmLogout, setConfirmLogout, confirmarLogout } = useProfileLogout(navigate);
      return (
        <div>
          <span data-test="confirm">{String(confirmLogout)}</span>
          <button type="button" aria-label="pedir" onClick={() => setConfirmLogout(true)}>
            pedir
          </button>
          <button type="button" aria-label="confirmar" onClick={() => void confirmarLogout()}>
            confirmar
          </button>
        </div>
      );
    }
    const cont = await renderYVer(<LogoutProbe navigate={navigate} />);
    await click(cont, 'pedir');
    expect(span(cont, 'confirm')).toBe('true');
    await click(cont, 'confirmar');
    expect(localStorage.getItem('civilflow_no_recordar')).toBeNull();
    expect(clearLocalWorkspace).toHaveBeenCalledTimes(1);
    expect(h.supabase.auth.signOut).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/');
    expect(span(cont, 'confirm')).toBe('false');
  });
});

// Referencias mantenidas por el mock de storage (la aserción real va en el test de borrado).
void setActiveProyectoId;
