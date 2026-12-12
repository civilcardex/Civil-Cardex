import { planStorageFixture, getLS, setLS, delLS, type Row } from './planStorageFixture.ts';
// PERSISTENCIA DE PLANOS (principal — integración): guardado, borrado y recarga encadenados.
//
// Este archivo conserva UN caso de integración: el cambio de piso seguido de recarga
// (describe F) ejercita en cadena el guardado/borrado (save) y la restauración (restore).
// El resto vive en plansPersistenceRestore.test.ts (restauración por piso) y
// plansPersistenceSave.test.ts (guardado y snapshot vacío), cada uno con su propio
// simulador de BD y reset por caso.
//
// Causa raíz que fija el caso: la lápida {} en aparatos_by_tramo impide que el merge
// de la BD resucite conteos quitados al cambiar de piso; con la clave borrada sí vuelven.

import { describe, it, expect, vi } from 'vitest';

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }));

vi.mock('../../../../lib/supabase', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    rpc: mockRpc,
  },
}));

import { saveTrazosToDB, loadTrazosFromDB } from '../storageService.ts';

const db = planStorageFixture(mockRpc);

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
