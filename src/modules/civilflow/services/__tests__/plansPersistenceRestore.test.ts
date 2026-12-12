// PERSISTENCIA DE PLANOS — restauración: cierre/reapertura, pisos y roundtrip.
//
// Separado de plansPersistence.test.ts (T-PLANS): A) la asociación montante↔ramal
// sobrevive al cierre; B) cada piso recupera lo suyo; C) modificar un piso no toca
// el vecino; F-cubierta) canal + fantasma entrepisos sobreviven el viaje a BD.
// Preámbulo duplicado a propósito: BD simulada y storage propios, reset por caso.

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

/** Montante con un ramal asociado a mano (checkbox "Ramales asociados"). */
function docConMontanteAsociado() {
  return {
    v: 6,
    scaleM: 0.5,
    ramales: [
      {
        id: 'RAF1',
        net: 'af',
        tipo: 'ramal',
        padre: null,
        pts: [
          [0, 0],
          [100, 0],
        ],
        totalL: 3,
        label: 'RAF1',
        ini: '',
        fin: 'MAC1',
        piso: 'P1',
        fixtures: { lavamanos: 1 },
      },
    ],
    bajantes: [
      {
        id: 'MAC1_af',
        net: 'af',
        tipo: 'montante',
        code: 'MAC1',
        x: 100,
        y: 0,
        pisoBase: 'P1',
        pisoCima: 'P1',
        nptBase: 0,
        nptCima: 0,
        hVert: 0,
        dNominal: '1"',
        // LA ASOCIACIÓN: el ramal RAF1 queda en la lista de "recibe" y en la manual.
        recibeDeIds: ['RAF1'],
        alimentaIds: [],
        asocManual: ['RAF1'],
        descargaEnId: null,
        ucAcum: 0,
        ucExtra: 0,
        area_m2: 0,
        desplazamientos: {},
        lblOffX: 0,
        lblOffY: 0,
        labelAngle: 0,
        labelX: 100,
        labelY: 20,
        bajR: 0.29,
      },
    ],
    areas: [],
    dims: [],
    textAnnots: [],
    guideLines: [],
    crossFloorGhosts: [],
  };
}

describe('A) la asociación montante↔ramal sobrevive al cierre y la reapertura', () => {
  it('el payload manda la asociación completa (asoc_links) — la columna que la guarda', async () => {
    await saveTrazosToDB('501', { ...docConMontanteAsociado(), ts: Date.now() });
    const payload = (mockRpc.mock.calls[0][1] as { p_data: { bajantes: Row[] } }).p_data;
    const baj = payload.bajantes[0] as Row;
    expect(baj.asoc_links).toMatchObject({
      recibe: ['RAF1'],
      alimenta: [],
      manual: ['RAF1'],
    });
  });

  it('reabrir en otra pestaña (caché local vacía) devuelve la asociación', async () => {
    await saveTrazosToDB('501', { ...docConMontanteAsociado(), ts: Date.now() });
    // "Cerrar la sesión": la caché local del piso desaparece (otra pestaña / otro equipo).
    delLS('civilflow_trazos_501');

    const work = await loadTrazosFromDB('501');
    const baj = work?.bajantes?.find((b) => (b as { id?: string }).id === 'MAC1_af') as
      { asocManual?: string[]; recibeDeIds?: string[] } | undefined;
    expect(baj).toBeDefined();
    expect(baj!.asocManual).toEqual(['RAF1']);
    expect(baj!.recibeDeIds).toContain('RAF1');
    // El ramal vuelve con su geometría y su vínculo al montante por `fin`.
    const ramal = work?.ramales?.find((r) => (r as { id?: string }).id === 'RAF1') as
      { fin?: string } | undefined;
    expect(ramal).toBeDefined();
    expect(ramal!.fin).toBe('MAC1');
  });

  it('sin la columna asoc_links la asociación se pierde (por eso la columna es necesaria)', async () => {
    // Se simula una fila guardada por la versión vieja (sin asoc_links): el RPC solo resuelve
    // enlaces bajante→bajante, así que el id de RAMAL se cae.
    db['502'] = {
      header: { ts: new Date().toISOString(), scaleM: 0.5 },
      bajantes: [
        {
          client_id: 'MAC1_af',
          net: 'af',
          tipo: 'montante',
          code: 'MAC1',
          recibe_de_ids: ['RAF1'],
          alimenta_ids: [],
        },
      ],
      ramales: [],
      fantasmas: [],
    };
    const work = await loadTrazosFromDB('502');
    const baj = work?.bajantes?.find((b) => (b as { id?: string }).id === 'MAC1_af') as
      { recibeDeIds?: string[]; asocManual?: string[] } | undefined;
    expect(baj!.recibeDeIds ?? []).not.toContain('RAF1');
    expect(baj!.asocManual ?? []).toEqual([]);
  });
});

describe('B) los elementos de cada piso se recuperan en SU piso', () => {
  const docPiso = (idRamal: string, x: number) => ({
    v: 6,
    scaleM: 0.5,
    ramales: [
      {
        id: idRamal,
        net: 'af',
        tipo: 'ramal',
        padre: null,
        pts: [
          [x, 0],
          [x + 50, 0],
        ],
        totalL: 2,
        label: idRamal,
        ini: '',
        fin: '',
        piso: 'P1',
      },
    ],
    bajantes: [],
    areas: [],
    dims: [],
    textAnnots: [],
    guideLines: [],
    crossFloorGhosts: [],
  });

  it('dos pisos → cada uno recupera lo suyo y nada del vecino', async () => {
    await saveTrazosToDB('601', { ...docPiso('RAF1', 0), ts: Date.now() });
    await saveTrazosToDB('602', { ...docPiso('RAF2', 500), ts: Date.now() });
    delLS('civilflow_trazos_601');
    delLS('civilflow_trazos_602');

    const p1 = await loadTrazosFromDB('601');
    const p2 = await loadTrazosFromDB('602');
    expect(p1?.ramales?.map((r) => (r as { id?: string }).id)).toEqual(['RAF1']);
    expect(p2?.ramales?.map((r) => (r as { id?: string }).id)).toEqual(['RAF2']);
    // La geometría viaja intacta (posición y longitud).
    expect((p1?.ramales?.[0] as { pts: number[][] }).pts).toEqual([
      [0, 0],
      [50, 0],
    ]);
  });
});

describe('C) modificar en un piso no toca el otro', () => {
  it('el push de un piso no altera el doc guardado del vecino', async () => {
    const base = {
      v: 6,
      scaleM: 0.5,
      ramales: [{ id: 'RAF1', net: 'af', tipo: 'ramal', pts: [[0, 0]], label: 'RAF1', piso: 'P1' }],
      bajantes: [],
      areas: [],
      dims: [],
      textAnnots: [],
      guideLines: [],
      crossFloorGhosts: [],
    };
    await saveTrazosToDB('701', { ...base, ts: Date.now() });
    await saveTrazosToDB('702', { ...base, ts: Date.now() });

    // Se modifica SOLO el piso 701 (diámetro nuevo) y se vuelve a guardar.
    const doc701 = {
      ...base,
      ramales: [{ ...base.ramales[0], diametro: '2"' }],
      ts: Date.now(),
    };
    await saveTrazosToDB('701', doc701);

    const p1 = await loadTrazosFromDB('701');
    const p2 = await loadTrazosFromDB('702');
    expect((p1?.ramales?.[0] as { diametro?: string }).diametro).toBe('2"');
    // El vecino NO se toca: su diámetro sigue vacío (el push del 701 no lo pisó).
    expect((p2?.ramales?.[0] as { diametro?: string }).diametro).not.toBe('2"');
  });
});

describe('F) piso CUBIERTA (ll): canal + es_canal_id + fantasma sobreviven el roundtrip', () => {
  it('canal con angulo/canal_flow_dir, ramal de canal y XFG se guardan y vuelven', async () => {
    const docCubierta = {
      v: 6,
      scaleM: 0.5,
      ramales: [
        {
          id: 'RALL1',
          net: 'll',
          tipo: 'ramal',
          padre: null,
          pts: [
            [0, 0],
            [80, 0],
          ],
          totalL: 3,
          label: 'RALL1',
          ini: 'CNL1',
          fin: 'BALL1',
          piso: 'C',
          // Marca ramal-de-canal (20260930000000): sin ella el ramal pierde su origen.
          esCanalId: 'CNL1_af',
        },
      ],
      bajantes: [
        {
          id: 'CNL1_af',
          net: 'll',
          tipo: 'canal',
          code: 'CNL1',
          x: 40,
          y: 0,
          pisoBase: 'C',
          pisoCima: 'C',
          nptBase: 0,
          nptCima: 0,
          hVert: 0,
          dNominal: '4"',
          recibeDeIds: [],
          alimentaIds: [],
          descargaEnId: null,
          ucAcum: 0,
          ucExtra: 0,
          area_m2: 0,
          desplazamientos: {},
          lblOffX: 0,
          lblOffY: 0,
          labelAngle: 0,
          labelX: 40,
          labelY: 20,
          bajR: 0.29,
          // Forma del canal: diagonal + sentido dibujado (el engine lleva _canalFlowDir).
          angulo: 30,
          _canalFlowDir: 'derecha',
        },
        {
          id: 'BALL1',
          net: 'll',
          tipo: 'bajante',
          code: 'BALL1',
          x: 80,
          y: 0,
          pisoBase: 'C',
          pisoCima: 'C',
          nptBase: 0,
          nptCima: 0,
          hVert: 0,
          dNominal: '3"',
          recibeDeIds: ['RALL1'],
          alimentaIds: [],
          descargaEnId: null,
          ucAcum: 0,
          ucExtra: 0,
          area_m2: 0,
          desplazamientos: {},
          lblOffX: 0,
          lblOffY: 0,
          labelAngle: 0,
          labelX: 80,
          labelY: 20,
          bajR: 0.29,
        },
      ],
      areas: [],
      dims: [],
      textAnnots: [],
      guideLines: [],
      crossFloorGhosts: [
        {
          id: 'XFG_BALL1',
          net: 'll',
          code: 'BALL1',
          x: 80,
          y: 0,
          dNominal: '3"',
          direccion: 'baja',
          piso: 'P1',
          sourcePlanId: '999',
          sourceBajanteId: 'BALL1',
          aparatos: {},
          ucAcum: 0,
        },
      ],
    };
    await saveTrazosToDB('801', { ...docCubierta, ts: Date.now() });
    // Sondeo: ¿el payload a BD incluyó el canal?
    expect(db['801'].bajantes.map((b) => b.client_id)).toEqual(['CNL1_af', 'BALL1']);
    delLS('civilflow_trazos_801');

    const doc = await loadTrazosFromDB('801');
    const ramales = (doc?.ramales ?? []) as Row[];
    const bajantes = (doc?.bajantes ?? []) as Row[];
    const ghosts = (doc?.crossFloorGhosts ?? []) as Row[];

    // El canal volvió, con su forma (objetos del motor: id/angulo/_canalFlowDir).
    const canal = bajantes.find((b) => b.id === 'CNL1_af');
    expect(canal).toBeTruthy();
    expect(Number(canal?.angulo)).toBeCloseTo(30, 5);
    expect(canal?._canalFlowDir).toBe('derecha');

    // El ramal de canal conserva su marca.
    const rall = ramales.find((r) => r.id === 'RALL1');
    expect(rall?.esCanalId).toBe('CNL1_af');

    // El bajante ll y su asociación con el ramal (BAJANTE→BAJANTE no aplica; RALL1 es ramal
    // → la conexión no viaja por bajante_conexiones, vive en fin del ramal).
    const ball = bajantes.find((b) => b.id === 'BALL1');
    expect(ball).toBeTruthy();
    expect(rall?.fin).toBe('BALL1');

    // El fantasma entrepisos volvió.
    expect(ghosts.map((g) => g.id)).toContain('XFG_BALL1');
  });
});
