import { loadSanLlTramos } from '../buildTramos.ts';
import { buildSanConnectivity } from '../sanConnectivity';
import { computeSanRows } from '../sanRows.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';

/** Guarda un valor JSON bajo la clave civilflow_<key> del localStorage. Ej: setLocalStorage('trazos_1', { v: 3, ramales }). */
export function setLocalStorage(key: string, val: unknown) {
  (globalThis as unknown as { localStorage: Storage }).localStorage.setItem(
    'civilflow_' + key,
    JSON.stringify(val),
  );
}

const plans = [{ id: 1, name: 'P1', nivel: 1, status: 'confirmed' as const }];
const base = [{ id: 'lv', nombre: 'Lavamanos', ud: 2 }];

/** Siembra ramales + aparatos en el storage y devuelve las filas san calculadas con su conectividad. Ej: const { rows } = setup([ramalRS1], { san_RS1_1: { lv: 1 } }); */
export function setup(ramales: unknown[], aparatosByTramo: Record<string, Record<string, number>>) {
  setLocalStorage('dibujo_sanitario_v1', {
    planes: { '1': { planoId: 1, ramales, bajantes: [] } },
    aparatosByTramo,
    updatedAt: 1,
  });
  setLocalStorage('trazos_1', { v: 3, ts: 1, ramales, bajantes: [] });
  const { sanIncoming } = loadSanLlTramos();
  const conn = buildSanConnectivity(sanIncoming, plans as unknown as PlanItem[], base);
  const display = sanIncoming.filter((t) => t.tipo === 'ramal' && !t.esBajante);
  const rows = computeSanRows(
    display,
    conn.componentTotalMap,
    base,
    sanIncoming,
    conn.fullChildrenMap,
  );
  return { rows, conn };
}
