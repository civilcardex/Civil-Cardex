// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Ronda RCI 2026-12-05 (bloque B): la cola por plano es de 1 (una RPC en vuelo + el ÚLTIMO
// doc pendiente) y persistTrazosSnapshot lee el doc previo UNA vez por edición.
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../../../../lib/supabase', () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) }, rpc },
}));

import { saveTrazosToDB, setActiveProyectoId } from '../storageService.ts';
import { resetConcurrenciaParaTest } from '../storage/strokesDb.ts';
import { persistTrazosSnapshot } from '../../components/pdfViewer/persistStrokes.ts';
import { setWorkspaceWriteAccess } from '../../../../lib/subscriptions/writeAccess.ts';

type Resp = { data: null; error: { message: string } | null };
const PROYECTO = '11111111-1111-4111-8111-111111111111';
const PLANO = '5002';
const permiso = { modulo: 'flow', proyectoId: PROYECTO, userId: 'u1' } as const;
const doc = (ts: number) => ({ ramales: [{ id: 'R1', net: 'san' }], bajantes: [], ts });

let respuestas: Array<(r: Resp) => void>;

/** RPC diferida: cada llamada queda en vuelo hasta que el test la confirma. */
function rpcDiferido(): void {
  rpc.mockImplementation(() => new Promise<Resp>((res) => respuestas.push(res)));
}

beforeEach(() => {
  localStorage.clear();
  resetConcurrenciaParaTest();
  rpc.mockReset();
  respuestas = [];
  setActiveProyectoId(PROYECTO);
  setWorkspaceWriteAccess(permiso, 'allowed');
});

describe('cola de guardado por plano (una en vuelo + el último pendiente)', () => {
  it('N ediciones rápidas del MISMO plano → 1–2 RPC y la BD recibe el ÚLTIMO estado', async () => {
    rpcDiferido();
    const promesas = [1000, 2000, 3000, 4000, 5000].map((ts) => saveTrazosToDB(PLANO, doc(ts)));

    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    // Los estados intermedios se pisaron: no viajaron.
    expect(rpc).toHaveBeenCalledTimes(1);

    respuestas[0]({ data: null, error: null });
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    const segundo = rpc.mock.calls[1][1] as { p_data: { header: { ts: string } } };
    expect(segundo.p_data.header.ts).toBe(new Date(5000).toISOString());

    respuestas[1]({ data: null, error: null });
    await expect(Promise.all(promesas)).resolves.toEqual([true, true, true, true, true]);
  });

  it('si el push en vuelo falla, el último pendiente se envía igual', async () => {
    rpcDiferido();
    const primero = saveTrazosToDB(PLANO, doc(1000));
    const ultimo = saveTrazosToDB(PLANO, doc(2000));

    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    respuestas[0]({ data: null, error: { message: 'sin conexión' } });
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    const segundo = rpc.mock.calls[1][1] as { p_data: { header: { ts: string } } };
    expect(segundo.p_data.header.ts).toBe(new Date(2000).toISOString());

    respuestas[1]({ data: null, error: null });
    await expect(primero).resolves.toBe(false);
    await expect(ultimo).resolves.toBe(true);
  });

  it('planos distintos siguen en paralelo (una cola por plano)', async () => {
    rpcDiferido();
    const a = saveTrazosToDB('5003', doc(1));
    const b = saveTrazosToDB('5004', doc(2));

    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    for (const resolver of respuestas.splice(0)) resolver({ data: null, error: null });
    await expect(a).resolves.toBe(true);
    await expect(b).resolves.toBe(true);
  });
});

describe('persistTrazosSnapshot — una lectura del doc previo por edición', () => {
  it('no re-lee el doc previo y escribe la caché local en CADA edición', async () => {
    rpcDiferido();
    const clave = 'civilflow_trazos_777';
    localStorage.setItem(
      clave,
      JSON.stringify({ ramales: [{ id: 'VIEJO', net: 'san' }], bajantes: [] }),
    );
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const eng = (label: string, scaleM: number) => ({
      saveWork: () => ({
        v: 6,
        scaleM,
        ramales: [{ id: 'R1', net: 'san', label }],
        bajantes: [],
        areas: [],
        dims: [],
        textAnnots: [],
        guideLines: [],
        crossFloorGhosts: [],
      }),
    });

    persistTrazosSnapshot(eng('uno', 0.1) as never, '777');
    // Antes: persist leía el previo y saveTrazosLocales lo volvía a leer.
    expect(getItem.mock.calls.filter(([k]) => k === clave)).toHaveLength(1);

    persistTrazosSnapshot(eng('dos', 0.2) as never, '777');
    persistTrazosSnapshot(eng('tres', 0.3) as never, '777');

    // El guardado local sigue en cada edición (sincrónico) con el último estado.
    const local = JSON.parse(localStorage.getItem(clave) || '{}') as {
      ramales: Array<{ label: string }>;
    };
    expect(local.ramales[0].label).toBe('tres');

    // La BD recibe solo el último estado pendiente.
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    respuestas[0]({ data: null, error: null });
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    const segundo = rpc.mock.calls[1][1] as { p_data: { header: { scaleM: number } } };
    expect(segundo.p_data.header.scaleM).toBe(0.3);

    respuestas[1]({ data: null, error: null });
    getItem.mockRestore();
  });
});
