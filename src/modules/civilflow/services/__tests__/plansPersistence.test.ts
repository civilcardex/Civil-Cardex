// PERSISTENCIA DE PLANOS (principal — integración): guardado, borrado y recarga encadenados.
//
// Este archivo conserva UN caso de integración: el cambio de piso seguido de recarga
// (describe F) ejercita en cadena el guardado/borrado (save) y la restauración (restore).
// El resto vive en plansPersistenceRestore.test.ts (restauración por piso) y
// plansPersistenceSave.test.ts (guardado y snapshot vacío), cada uno con su propio
// simulador de BD y reset por caso (mismo preámbulo que el monolito original).
//
// Causa raíz que fija el caso: la lápida {} en aparatos_by_tramo impide que el merge
// de la BD resucite conteos quitados al cambiar de piso; con la clave borrada sí vuelven.

import { describe, it, expect, beforeEach, vi } from 'vitest';

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }));

vi.mock('../../../../lib/supabase', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    rpc: mockRpc,
  },
}));

import { saveTrazosToDB, loadTrazosFromDB } from '../storageService.ts';
import { resetConcurrenciaParaTest } from '../storage/strokesDb.ts';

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
const delLS = (k: string) =>
  (globalThis as unknown as { localStorage: Storage }).localStorage.removeItem(k);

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

describe('F) quitar aparatos y cambiar de piso NO resucita los conteos', () => {
  it('la lápida {} bloquea el merge de fixtures de la BD; la clave borrada sí se resucita', async () => {
    // 1) Piso 5 con RS2 y sus aparatos en el disco local → saveTrazosToDB los lleva a la BD
    //    (el RPC adjunta fixtures desde aparatos_by_tramo_v2 antes de subir).
    setLS('civilflow_trazos_5', {
      v: 6,
      scaleM: 0.5,
      ramales: [
        {
          id: 'RS2',
          net: 'san',
          tipo: 'ramal',
          padre: null,
          pts: [
            [0, 0],
            [100, 0],
          ],
          totalL: 3,
          label: 'RS2',
          ini: '',
          fin: 'BAN1',
          piso: 'P2',
        },
      ],
      bajantes: [],
      areas: [],
      dims: [],
      textAnnots: [],
      guideLines: [],
      crossFloorGhosts: [],
    });
    setLS('civilflow_aparatos_by_tramo_v2', { san_RS2_5: { lavamanos: 1, inodoro: 1, ducha: 1 } });
    await saveTrazosToDB('5', JSON.parse(getLS('civilflow_trazos_5') || '{}'));
    const fila = db['5'].ramales.find((r) => r.client_id === 'RS2') as Row | undefined;
    expect((fila?.fixtures as Row) ?? null).toEqual({ lavamanos: 1, inodoro: 1, ducha: 1 });

    // 2) El usuario los QUITA: mutarDec deja la clave como {} (lápida — el estado nuevo).
    setLS('civilflow_aparatos_by_tramo_v2', { san_RS2_5: {} });

    // 3) Cambio de piso = loadTrazosFromDB: el merge NO debe re-agregar los quitados.
    await loadTrazosFromDB('5');
    let disk = JSON.parse(getLS('civilflow_aparatos_by_tramo_v2') || '{}');
    expect(disk.san_RS2_5).toEqual({});

    // 4) Contraste (el bug original, documentado): con la clave BORRADA el merge sí
    //    resucita el snapshot viejo de la BD — por eso la lápida es necesaria.
    delLS('civilflow_aparatos_by_tramo_v2');
    await loadTrazosFromDB('5');
    disk = JSON.parse(getLS('civilflow_aparatos_by_tramo_v2') || '{}');
    expect(disk.san_RS2_5).toEqual({ lavamanos: 1, inodoro: 1, ducha: 1 });
  });
});
