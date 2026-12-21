// Aislamiento de borradores de CivilManager entre cuentas y proyectos (ronda de
// confiabilidad): un borrador pendiente de una cuenta JAMÁS se carga ni se pisa desde
// otra cuenta, y dos proyectos distintos no comparten borrador. Ej: u1 deja un borrador
// con moneda COP; u2 abre el mismo proyecto y no lo ve; en otro proyecto tampoco; al
// volver u1, el borrador sigue intacto y recuperable.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setWorkspaceWriteAccess } from '../../../lib/subscriptions/writeAccess.ts';
import { civilManagerLoad, cmDraftPendiente, defaultState, saveCmDraft } from '../storage.ts';
import type { CmStorageScope } from '../storage/session.ts';
import {
  cmTestMocks,
  cmTestScope,
  cmTestScopeKey as key,
  resetCmTestScope,
} from './cmTestScope.ts';

// El alcance ACTIVO lo mueve cada caso (cambio de usuario/pestaña entre llamadas).
const { scopeBox } = vi.hoisted(() => ({
  scopeBox: { actual: { userId: 'u1', proyectoId: '11111111-1111-4111-8111-111111111111' } },
}));

const { rpc, drafts } = cmTestMocks;
vi.mock('../../../lib/supabase', async () => (await import('./cmTestScope.ts')).cmSupabaseMock());
vi.mock('../storage/session.ts', async () => {
  const base = (await import('./cmTestScope.ts')).cmSessionMock();
  return { ...base, captureCmScope: async () => scopeBox.actual };
});
vi.mock('../storage/idb.ts', async () => (await import('./cmTestScope.ts')).cmIdbMock());

describe('aislamiento de borradores de CivilManager (cuenta y proyecto)', () => {
  beforeEach(async () => {
    scopeBox.actual = cmTestScope;
    await resetCmTestScope(civilManagerLoad);
  });

  /** Carga un proyecto como el alcance activo, con permiso de escritura y un remoto vacío.
   *  Ej: cargarProyecto(scopeU2, '2026-01-05T10:00:00Z'). */
  async function cargarProyecto(scope: CmStorageScope, updatedAt: string) {
    setWorkspaceWriteAccess({ modulo: 'manage', ...scope } as const, 'allowed');
    rpc.mockResolvedValueOnce({
      data: { proyectos: [{ id: scope.proyectoId, updated_at: updatedAt }], config: {} },
      error: null,
    });
    return civilManagerLoad(scope);
  }

  it('u1/p1 con borrador: u2 en el mismo proyecto no lo ve ni lo pisa, otro proyecto tampoco', async () => {
    const scopeU2: CmStorageScope = { ...cmTestScope, userId: 'u2' };
    const scopeP2: CmStorageScope = {
      ...cmTestScope,
      proyectoId: '22222222-2222-4222-8222-222222222222',
    };
    const est = defaultState();
    est.config.moneda = 'COP';
    await saveCmDraft(cmTestScope, est);
    expect(drafts.get(key(cmTestScope))?.state.config.moneda).toBe('COP');
    const instanciaU1 = JSON.stringify(drafts.get(key(cmTestScope)));

    // u2 abre el MISMO proyecto: no hereda el borrador ajeno...
    scopeBox.actual = scopeU2;
    expect(await cargarProyecto(scopeU2, '2026-01-05T10:00:00Z')).not.toBeNull();
    expect(cmDraftPendiente(scopeU2)?.config.moneda).not.toBe('COP');
    // ...y la carga de u2 no tocó el borrador de u1.
    expect(JSON.stringify(drafts.get(key(cmTestScope)))).toBe(instanciaU1);

    // Otro proyecto de u1: tampoco lo ve.
    scopeBox.actual = scopeP2;
    await cargarProyecto(scopeP2, '2026-01-05T11:00:00Z');
    expect(cmDraftPendiente(scopeP2)?.config.moneda).not.toBe('COP');

    // De vuelta en u1/p1: el borrador sigue intacto y recuperable.
    scopeBox.actual = cmTestScope;
    expect(cmDraftPendiente(cmTestScope)?.config.moneda).toBe('COP');
  });
});
