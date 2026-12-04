// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadFromStorage,
  loadPausedFlowDraft,
  saveTrazosLocales,
  saveTrazosToDB,
  setActiveProyectoId,
} from '../storageService.ts';
import { resetConcurrenciaParaTest } from '../storage/strokesDb.ts';
import { TRAZOS_PREFIX } from '../../constants/storage-keys.ts';
import { EVENTO_ERROR_GUARDADO } from '../../../../utils/saveEvents.ts';
import {
  getWorkspaceSaveStatus,
  setWorkspaceWriteAccess,
} from '../../../../lib/subscriptions/writeAccess.ts';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../../../lib/supabase', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) }, rpc },
}));

const PROYECTO = '11111111-1111-4111-8111-111111111111';
const PLANO = '5001';
const draft = { ramales: [{ id: 'r1', net: 'san' }], bajantes: [], areas: [] };
const permiso = { modulo: 'flow', proyectoId: PROYECTO, userId: 'u1' } as const;

describe('saveTrazosToDB cuando la nube rechaza (mismo proyecto)', () => {
  const vistos: { evento: string; detalle: unknown }[] = [];
  const anotar = (e: Event) => vistos.push({ evento: e.type, detalle: (e as CustomEvent).detail });

  beforeEach(() => {
    localStorage.clear();
    resetConcurrenciaParaTest();
    rpc.mockReset();
    setActiveProyectoId(PROYECTO);
    setWorkspaceWriteAccess(permiso, 'allowed');
    window.addEventListener(EVENTO_ERROR_GUARDADO, anotar);
    window.addEventListener('civilflow_bd_save_ok', anotar);
  });

  afterEach(() => {
    window.removeEventListener(EVENTO_ERROR_GUARDADO, anotar);
    window.removeEventListener('civilflow_bd_save_ok', anotar);
    vistos.length = 0;
  });

  it('rpc rechaza: avisa al canal de errores, NO confirma la nube y el borrador local queda intacto', async () => {
    saveTrazosLocales(PLANO, { ...draft, ts: 111 }); // la caché que escribió el engine
    rpc.mockResolvedValue({ data: null, error: { message: 'sin conexión' } });
    // La promesa resuelve igual: un fallo de red no debe reventar la cola de autosave.
    await expect(saveTrazosToDB(PLANO, draft)).resolves.toBe(false);

    // El fallo SÍ se reporta al canal global (la franja roja del visor lo muestra).
    const errores = vistos.filter((e) => e.evento === EVENTO_ERROR_GUARDADO);
    expect(errores).toHaveLength(1);
    expect(errores[0].detalle).toMatchObject({ reason: 'rpc', message: 'sin conexión' });
    // Sin confirmación falsa: bd_save_ok SOLO va cuando Supabase aceptó.
    expect(vistos.some((e) => e.evento === 'civilflow_bd_save_ok')).toBe(false);
    // El borrador local (único respaldo del piso) sobrevive intacto al push fallido.
    expect(loadFromStorage<unknown>(TRAZOS_PREFIX + PLANO, null)).toEqual({ ...draft, ts: 111 });
    // El proyecto NO cambió: crear un borrador de rescate aquí sería reportar un rescate falso.
    expect(localStorage.getItem(`civilflow_plano_borrador_rescate_u1:${PLANO}`)).toBeNull();
  });

  it('vuelta la conexión, el reintento del MISMO plano confirma en la nube sin ensuciar el local', async () => {
    saveTrazosLocales(PLANO, { ...draft, ts: 222 });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'sin conexión' } });
    await saveTrazosToDB(PLANO, draft);
    rpc.mockResolvedValue({ data: null, error: null });
    await saveTrazosToDB(PLANO, draft);

    const pushes = rpc.mock.calls.filter(([fn]) => fn === 'save_plano_data');
    expect(pushes).toHaveLength(2); // el fallido + el reintento llegaron a intentarse
    expect(vistos.filter((e) => e.evento === EVENTO_ERROR_GUARDADO)).toHaveLength(1);
    expect(vistos.filter((e) => e.evento === 'civilflow_bd_save_ok')).toHaveLength(1);
    // El local conservó SU doc (el push exitoso no borra la caché del piso).
    expect(loadFromStorage<unknown>(TRAZOS_PREFIX + PLANO, null)).toEqual({ ...draft, ts: 222 });
  });

  it('el vencimiento durante un envío conserva el siguiente doc en cola y permite recuperarlo', async () => {
    let confirmar!: (respuesta: { data: null; error: null }) => void;
    rpc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          confirmar = resolve;
        }),
    );
    const enVuelo = saveTrazosToDB(PLANO, { ...draft, ts: 300 });
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));

    const nuevo = { ...draft, ts: 301 };
    const enCola = saveTrazosToDB(PLANO, nuevo);
    setWorkspaceWriteAccess(permiso, 'denied');
    confirmar({ data: null, error: null });

    await expect(enVuelo).resolves.toBe(true);
    await expect(enCola).resolves.toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(getWorkspaceSaveStatus(permiso)).toBe('draft');
    expect(await loadPausedFlowDraft(PROYECTO, PLANO)).toBeNull();

    setWorkspaceWriteAccess(permiso, 'allowed');
    expect(await loadPausedFlowDraft(PROYECTO, PLANO)).toEqual(nuevo);
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(saveTrazosToDB(PLANO, nuevo)).resolves.toBe(true);
    expect(getWorkspaceSaveStatus(permiso)).toBe('saved');
    expect(await loadPausedFlowDraft(PROYECTO, PLANO)).toBeNull();
  });
});
