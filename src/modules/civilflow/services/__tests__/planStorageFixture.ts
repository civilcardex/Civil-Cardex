import { beforeEach, type Mock } from 'vitest';
import { resetStorage } from '../../../../test/browserFixture.ts';
import { resetConcurrenciaParaTest } from '../storage/strokesDb.ts';

export type Row = Record<string, unknown>;
export const setLS = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));
export const getLS = (k: string) => localStorage.getItem(k);
export const delLS = (k: string) => localStorage.removeItem(k);

/** Reproduce la fila que devuelve el servidor. Por ejemplo, el plano ya identifica al dueño y la fila omite user_id. */
function filaDeBajante(b: Row): Row {
  const f = { ...b };
  delete f.plano_id;
  delete f.user_id;
  return f;
}

/** Cada suite recibe una base de planos propia y cada prueba empieza sin filas ni guardados pendientes. */
export function planStorageFixture(mockRpc: Mock) {
  const db: Record<string, { bajantes: Row[]; ramales: Row[]; header: Row; fantasmas: Row[] }> = {};
  beforeEach(() => {
    resetStorage();
    (globalThis as unknown as { window: unknown }).window = {
      ...globalThis,
      dispatchEvent: () => true,
    };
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
  return db;
}
