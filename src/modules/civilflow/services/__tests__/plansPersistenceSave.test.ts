// PERSISTENCIA DE PLANOS — guardado y borrado: snapshot, ts fresco y vaciado seguro.
//
// Separado de plansPersistence.test.ts (T-PLANS): D) el cambio de piso sube el doc
// con ts fresco; E) el guardado se completa antes de dar por persistido; G) un
// snapshot vacío ajeno no pisa el contenido (y el vaciado legítimo sí se guarda).
// Preámbulo duplicado a propósito: BD simulada y storage propios, reset por caso.

import { describe, it, expect, beforeEach, vi } from 'vitest';

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }));

vi.mock('../../../../lib/supabase', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    rpc: mockRpc,
  },
}));

import { saveTrazosToDB } from '../storageService.ts';
import { resetConcurrenciaParaTest } from '../storage/strokesDb.ts';
import { persistTrazosSnapshot } from '../../components/pdfViewer/persistStrokes.ts';
import { markPlanContentLoaded } from '../../utils/drawingSync.ts';
import { aplicarEnDocDePlan } from '../../utils/writePlanDoc.ts';

type Row = Record<string, unknown>;

/** BD simulada: guarda el payload de cada plano y lo sirve como lo haría el RPC real. */
const db: Record<string, { bajantes: Row[]; ramales: Row[]; header: Row; fantasmas: Row[] }> = {};

function resetStorage() {
  const m = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, String(v));
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
  (globalThis as unknown as { window: unknown }).window = {
    ...globalThis,
    dispatchEvent: () => true,
  };
}

const setLS = (k: string, v: unknown) =>
  (globalThis as unknown as { localStorage: Storage }).localStorage.setItem(k, JSON.stringify(v));
const getLS = (k: string) =>
  (globalThis as unknown as { localStorage: Storage }).localStorage.getItem(k);

/** El RPC real devuelve la fila de la tabla (to_jsonb) → la fila es el payload sin las
 *  columnas de servidor. */
function filaDeBajante(b: Row): Row {
  const f = { ...b };
  delete f.plano_id;
  delete f.user_id;
  return f;
}

beforeEach(() => {
  resetStorage();
  resetConcurrenciaParaTest();
  for (const id of [5, 501, 502, 601, 602, 701, 702, 801, 901, 902, 903]) {
    setLS(`civilflow_plano_version_u1:${id}`, '2026-01-01T00:00:00Z');
  }
  for (const k of Object.keys(db)) delete db[k];
  mockRpc.mockReset();
  mockRpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === 'save_plano_data') {
      const payload = args.p_data as {
        header: Row;
        bajantes: Row[];
        ramales: Row[];
      };
      db[String(args.p_plano_id)] = {
        header: payload.header,
        bajantes: (payload.bajantes ?? []).map(filaDeBajante),
        ramales: (payload.ramales ?? []).map(filaDeBajante),
        fantasmas: ((payload as Row).fantasmas_entrepisos ?? []) as Row[],
      };
      return { data: '2026-02-01T00:00:00Z', error: null };
    }
    if (name === 'get_plano_data') {
      const planId = String(args.p_plano_id);
      const stored = db[planId];
      if (!stored) return { data: null, error: null };
      // Réplica del RPC: `cf_bajante_conexiones` sólo enlaza BAJANTE→BAJANTE del mismo plano
      // (el join contra el mapa de bajantes descarta los ids de RAMAL).
      const bajIds = new Set(stored.bajantes.map((b) => b.client_id as string));
      const conexiones: Row[] = [];
      for (const b of stored.bajantes) {
        for (const dest of (b.recibe_de_ids as string[]) ?? []) {
          if (bajIds.has(dest))
            conexiones.push({
              origen_client_id: b.client_id,
              destino_client_id: dest,
              tipo: 'recibe',
            });
        }
        for (const dest of (b.alimenta_ids as string[]) ?? []) {
          if (bajIds.has(dest))
            conexiones.push({
              origen_client_id: b.client_id,
              destino_client_id: dest,
              tipo: 'alimenta',
            });
        }
      }
      return {
        data: {
          plano: { version: 6, ts: stored.header.ts, scale_m: stored.header.scaleM },
          bajantes: stored.bajantes,
          ramales: stored.ramales,
          bajante_conexiones: conexiones,
          areas: [],
          dimensiones: [],
          anotaciones_texto: [],
          lineas_guia: [],
          fantasmas_entrepisos: stored.fantasmas,
        },
        error: null,
      };
    }
    return { data: null, error: null };
  });
  // Proyecto activo (uuid) — sin esto el push a BD aborta con 'sin-proyecto'. OJO: crudo
  // (sin JSON.stringify): getActiveProyectoId valida el UUID tal cual.
  (globalThis as unknown as { localStorage: Storage }).localStorage.setItem(
    'civilflow_active_proyecto_id',
    '11111111-1111-4111-8111-111111111111',
  );
});

describe('D) el cambio de piso deja el doc con ts fresco y lo sube a BD', () => {
  it('persistTrazosSnapshot escribe local (ts fresco) y empuja a BD', async () => {
    const eng = {
      saveWork: () => ({
        v: 6,
        scaleM: 0.5,
        ramales: [{ id: 'RAF1', net: 'af', tipo: 'ramal', pts: [[0, 0]], label: 'RAF1' }],
        bajantes: [],
        areas: [],
        dims: [],
        textAnnots: [],
        guideLines: [],
        crossFloorGhosts: [],
      }),
    };
    const antes = Date.now();
    persistTrazosSnapshot(eng as never, '801');
    const local = JSON.parse(getLS('civilflow_trazos_801') || '{}') as { ts?: number };
    expect(typeof local.ts).toBe('number');
    expect(local.ts!).toBeGreaterThanOrEqual(antes);
    // Y el push a BD se pidió (el RPC corre en microtask → se espera un turno).
    await new Promise((r) => setTimeout(r, 0));
    expect(mockRpc).toHaveBeenCalledWith(
      'save_plano_data',
      expect.objectContaining({ p_plano_id: 801 }),
    );
  });
});

describe('E) el guardado se completa antes de dar por persistido', () => {
  it('la caché local se escribe de inmediato y la BD confirma al resolver', async () => {
    const eng = {
      saveWork: () => ({
        v: 6,
        scaleM: 0.5,
        ramales: [{ id: 'RAF1', net: 'af', tipo: 'ramal', pts: [[0, 0]], label: 'RAF1' }],
        bajantes: [],
        areas: [],
        dims: [],
        textAnnots: [],
        guideLines: [],
        crossFloorGhosts: [],
      }),
    };
    persistTrazosSnapshot(eng as never, '901');
    // Local escrito de forma SINCRONA (no espera a la red).
    expect(getLS('civilflow_trazos_901')).toBeTruthy();
    const promesa = saveTrazosToDB('901', { ramales: [{ id: 'RAF2' }], ts: Date.now() });
    await promesa;
    expect(mockRpc).toHaveBeenCalled();
  });

  it('aplicar una asociación deja el doc local con ts fresco (el más nuevo)', () => {
    setLS('civilflow_trazos_1001', { v: 6, ts: 1, ramales: [], bajantes: [{ id: 'MAC1' }] });
    const eng = {
      _loadedPlanId: '1001',
      bajantes: [{ id: 'MAC1' }],
      ramales: [],
      saveWork: () => ({
        v: 6,
        scaleM: 0.5,
        ramales: [],
        bajantes: [{ id: 'MAC1', recibeDeIds: ['RAF1'], asocManual: ['RAF1'] }],
        areas: [],
        dims: [],
        textAnnots: [],
        guideLines: [],
        crossFloorGhosts: [],
      }),
    };
    aplicarEnDocDePlan(eng as never, '1001', (doc) => {
      const b = doc.bajantes?.[0] as { recibeDeIds?: string[]; asocManual?: string[] };
      b.recibeDeIds = ['RAF1'];
      b.asocManual = ['RAF1'];
    });
    const local = JSON.parse(getLS('civilflow_trazos_1001') || '{}') as { ts?: number };
    expect(local.ts).toBeGreaterThan(1);
  });
});

describe('G) un snapshot VACÍO de otro piso no pisa el doc con contenido', () => {
  it('persistTrazosSnapshot bloquea el vaciado cuando el engine está en OTRO piso', async () => {
    // 1) El piso tiene contenido en local (25 ramales como cubierta real).
    const lleno = {
      v: 6,
      scaleM: 0.5,
      ramales: [
        { id: 'RALL1', net: 'll', tipo: 'ramal', pts: [[0, 0]], label: 'RALL1', piso: 'C' },
      ],
      bajantes: [],
      areas: [],
      dims: [],
      textAnnots: [],
      guideLines: [],
      crossFloorGhosts: [],
    };
    setLS('civilflow_trazos_901', lleno);

    // 2) Un autosave con engine a medio hidratar (_loadedPlanId de OTRO piso) produce un
    //    snapshot vacío: NO debe tocar local ni BD.
    const eng = {
      _loadedPlanId: '999',
      saveWork: () => ({ v: 6, ramales: [], bajantes: [], areas: [], dims: [] }),
    };
    persistTrazosSnapshot(eng as never, '901');

    const disk = JSON.parse(getLS('civilflow_trazos_901') || '{}');
    expect((disk.ramales ?? []).map((r: Row) => r.id)).toEqual(['RALL1']);
    expect(db['901']).toBeUndefined(); // BD sin tocar (ni siquiera el ts cambió en local)
    expect(JSON.parse(getLS('civilflow_trazos_901') || '{}').ts).toBeUndefined();
  });

  it('con el engine EN el piso, el vaciado legítimo (borrar todo) sí se guarda', async () => {
    const lleno = {
      v: 6,
      ts: 1,
      scaleM: 0.5,
      ramales: [
        { id: 'RALL1', net: 'll', tipo: 'ramal', pts: [[0, 0]], label: 'RALL1', piso: 'C' },
      ],
      bajantes: [],
      areas: [],
      dims: [],
      textAnnots: [],
      guideLines: [],
      crossFloorGhosts: [],
    };
    setLS('civilflow_trazos_902', lleno);
    // El contenido del piso CARGÓ en esta sesión (marca del loader): el vaciado legítimo
    // (borrar todo) queda habilitado.
    markPlanContentLoaded('902');
    const eng = {
      _loadedPlanId: '902',
      saveWork: () => ({ v: 6, ramales: [], bajantes: [], areas: [], dims: [] }),
    };
    persistTrazosSnapshot(eng as never, '902');
    const disk = JSON.parse(getLS('civilflow_trazos_902') || '{}');
    expect(disk.ramales).toEqual([]); // vaciado legítimo persistido, con ts fresco
    expect(disk.ts ?? 0).toBeGreaterThan(1);
  });

  it('snapshot VACÍO de un piso cuyo contenido NUNCA cargó en la sesión: bloqueado (caso cubierta)', async () => {
    // La apertura limpia la caché local, la carga de BD del piso no llega y un _dirty
    // espurio dispara el autosave con el motor vacío — el 0/0 jamás debe pisar la BD.
    setLS('civilflow_trazos_903', {
      v: 6,
      scaleM: 0.5,
      ramales: [{ id: 'R1', net: 'll', tipo: 'ramal', pts: [[0, 0]], label: 'R1', piso: 'C' }],
      bajantes: [],
      areas: [],
      dims: [],
      textAnnots: [],
      guideLines: [],
      crossFloorGhosts: [],
    });
    // SIN markPlanContentLoaded('903'): la carga nunca confirmó contenido.
    const eng = {
      _loadedPlanId: '903',
      saveWork: () => ({ v: 6, ramales: [], bajantes: [], areas: [], dims: [] }),
    };
    persistTrazosSnapshot(eng as never, '903');
    const disk = JSON.parse(getLS('civilflow_trazos_903') || '{}');
    expect((disk.ramales ?? []).map((r: Row) => r.id)).toEqual(['R1']);
    expect(disk.ts).toBeUndefined();
    expect(db['903']).toBeUndefined();
  });
});
