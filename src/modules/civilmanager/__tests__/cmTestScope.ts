import type { FilasPendientes } from '../storage/confirmedBase.ts';
import { vi } from 'vitest';
import type { CivilManagerState } from '../types.ts';
import type { CmStorageScope } from '../storage/session.ts';
import { setWorkspaceWriteAccess } from '../../../lib/subscriptions/writeAccess.ts';

/** Alcance fijo (cuenta+proyecto) compartido por las suites de borradores de CM (CivilManager): un solo par evita que un typo mezcle casos. Ej: cuenta `u1`, proyecto `1111…`. */
export const cmTestScope: CmStorageScope = {
  userId: 'u1',
  proyectoId: '11111111-1111-4111-8111-111111111111',
};

export const cmTestPermiso = { modulo: 'manage', ...cmTestScope } as const;

export interface CmTestDraft {
  state: CivilManagerState;
  version: string | null;
  pending: boolean;
  scope: string[] | null;
  filas?: FilasPendientes;
  presupuestos?: { editados: string[]; eliminados: string[] };
}

/** RPC (llamada remota a Supabase) y borradores en memoria ÚNICOS por suite: el mock y los asserts deben ver la misma instancia. */
export const cmTestMocks = { rpc: vi.fn(), drafts: new Map<string, CmTestDraft>() };

/** Clave del borrador según su alcance: cuenta y proyecto separados por `:`. Ej: `'u1:1111…'`. */
export const cmTestScopeKey = (value: CmStorageScope): string =>
  `${value.userId}:${value.proyectoId}`;

export async function cmSupabaseMock() {
  return { supabase: { rpc: cmTestMocks.rpc } };
}

export function cmSessionMock() {
  return {
    cmScopeKey: cmTestScopeKey,
    captureCmScope: async () => cmTestScope,
  };
}

export function cmIdbMock() {
  const { drafts } = cmTestMocks;
  return {
    loadFromIdb: async (value: CmStorageScope) => drafts.get(cmTestScopeKey(value)) ?? null,
    saveToIdb: async (
      value: CmStorageScope,
      state: CivilManagerState,
      version: string | null,
      pending: boolean,
      scope: string[] | null = null,
      presupuestos?: { editados: string[]; eliminados: string[] },
      filas?: FilasPendientes,
    ) => drafts.set(cmTestScopeKey(value), { state, version, pending, scope, presupuestos, filas }),
    hayRespaldoLegado: async () => false,
  };
}

/** Reinicia ambos mocks y siembra la base remota vacía del `2026-01-02`: cada test parte del mismo proyecto ya cargado y con permiso. Ej: `beforeEach(() => resetCmTestScope(civilManagerLoad))`. */
export async function resetCmTestScope(
  load: (scope: CmStorageScope) => Promise<unknown>,
): Promise<void> {
  const { rpc, drafts } = cmTestMocks;
  drafts.clear();
  rpc.mockReset();
  setWorkspaceWriteAccess(cmTestPermiso, 'allowed');
  rpc.mockResolvedValueOnce({
    data: {
      proyectos: [{ id: cmTestScope.proyectoId, updated_at: '2026-01-02T10:00:00Z' }],
      config: {},
    },
    error: null,
  });
  await load(cmTestScope);
}
