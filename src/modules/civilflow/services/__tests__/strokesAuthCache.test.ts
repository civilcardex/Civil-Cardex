// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveTrazosToDB, setActiveProyectoId } from '../storageService.ts';
import { resetConcurrenciaParaTest } from '../storage/strokesDb.ts';
import { setWorkspaceWriteAccess } from '../../../../lib/subscriptions/writeAccess.ts';

// Regresión 2026-12-16: getUser() resuelve (no rechaza) con { data: { user: null }, error }
// ante un fallo transitorio de auth. La caché tragaba ese null para siempre y todos los
// guardados caían en sin-sesion hasta recargar. La caché de ÉXITOS se mantiene.
const { rpc, getUser } = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn() }));
vi.mock('../../../../lib/supabase', () => ({
  supabase: { auth: { getUser }, rpc },
}));

const PROYECTO = '11111111-1111-4111-8111-111111111111';
const PLANO = '5010';
const draft = { ramales: [{ id: 'r1', net: 'san' }], bajantes: [], areas: [] };
const permiso = { modulo: 'flow', proyectoId: PROYECTO, userId: 'u1' } as const;

describe('cachedSupabaseUser: error resuelto no envenena la caché', () => {
  beforeEach(() => {
    localStorage.clear();
    resetConcurrenciaParaTest();
    rpc.mockReset();
    getUser.mockReset();
    setActiveProyectoId(PROYECTO);
    setWorkspaceWriteAccess(permiso, 'allowed');
    rpc.mockResolvedValue({ data: null, error: null });
  });

  it('fallo (user null + error) -> éxito: el reintento sube y el éxito sí queda cacheado', async () => {
    getUser
      .mockResolvedValueOnce({ data: { user: null }, error: { message: 'red caída' } })
      .mockResolvedValue({ data: { user: { id: 'u1' } } });

    // 1º intento: sin sesión, el push ni siquiera llega al RPC.
    await expect(saveTrazosToDB(PLANO, draft)).resolves.toBe(false);
    expect(rpc).not.toHaveBeenCalled();

    // 2º intento: la caché se limpió, re-llama a getUser y sube.
    await expect(saveTrazosToDB(PLANO, draft)).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);

    // 3º intento: el éxito sí quedó cacheado — getUser no se re-invoca.
    await expect(saveTrazosToDB(PLANO, draft)).resolves.toBe(true);
    expect(getUser).toHaveBeenCalledTimes(2);
  });
});
