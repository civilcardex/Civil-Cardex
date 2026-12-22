import type { Tramo } from '../context/TramosContext.tsx';
import { APARATOS_DEF, APS_DEFAULT } from '../constants';
import type { ApsItem } from '../context/ApparatusContext.tsx';
import { tramoKeyOf } from './keys.ts';
// Chip base + overrides: S1 (verde/ok) y S2 (rojo/error) comparten todo menos color/borde.
const CHIP_BASE = {
  padding: '1px 5px',
  borderRadius: '3px',
  fontWeight: 600,
  fontSize: '9px',
  fontFamily: 'var(--mono)',
  display: 'inline-block',
} as const;
const componentHelpers_S1: React.CSSProperties = {
  ...CHIP_BASE,
  color: 'var(--ok)',
  background: 'rgba(47, 248, 1, 0.08)',
  border: '1px solid rgba(47, 248, 1, 0.15)',
};
const componentHelpers_S2: React.CSSProperties = {
  ...CHIP_BASE,
  color: 'var(--err)',
  background: 'rgba(255, 180, 171, 0.08)',
  border: '1px solid rgba(255, 180, 171, 0.15)',
  whiteSpace: 'nowrap',
};

/** Entrada base para el cálculo de Unidad de Descarga (UD): id de aparato → valor unitario. */
export interface UDBase {
  id: string;
  ud: number;
}

interface UCBase {
  id: string;
  [key: string]: unknown;
}

/**
 * Calcula el UD parcial de un tramo sumando (conteo de aparato × valor unitario) sobre todas
 * las entradas de base UD. Ej: tramo con 3 lavamanos (ud 2 c/u) → 6 UD.
 * @param tramo - Tramo con mapa de aparatos.
 * @param udB - Array de definiciones de base UD.
 * @returns Total de UD parcial.
 */
export function calcUDparcial(tramo: Tramo, udB: UDBase[]): number {
  return udB.reduce((s, d) => s + (tramo.fixtures[d.id] || 0) * d.ud, 0);
}

/**
 * Calcula el valor UC parcial de un tramo para un campo dado sumando (conteo de aparato × valor
 * del campo) sobre las entradas base. Ej: con base APARATOS_DEF y field 'uc_af' (Unidades de
 * Consumo de Agua Fría), 2 lavamanos (uc_af 0.5 c/u) → 1 UC.
 * @param tramo - Tramo con mapa de aparatos.
 * @param baseArr - Array de definiciones de base UC.
 * @param field - Nombre de campo en cada entrada base a multiplicar.
 * @returns Total de UC parcial.
 */
export function calcUCparcial(tramo: Tramo, baseArr: UCBase[], field: string): number {
  return baseArr.reduce((s, d) => s + (tramo.fixtures[d.id] || 0) * (Number(d[field]) || 0), 0);
}

/**
 * Catálogo de UC (Unidades de Consumo) resuelto: definiciones de fábrica con los overrides del
 * proyecto (aps) encima. Un 0 guardado es válido: no vuelve al valor de fábrica.
 * Ej: lavamanos editado de 0.5 a 1 UC → { uc_af: 1 }.
 * @param ucIds - ids de aparato que cuentan en la red.
 * @param aps - overrides del proyecto (Aparatos del Proyecto).
 * @returns las definiciones con uc_af/uc_ac efectivos.
 */
export function resolverUcBase(ucIds: readonly string[], aps: ApsItem[]) {
  const porId = new Map(aps.map((a) => [a.id, a]));
  return ucIds
    .map((id) => APARATOS_DEF.find((a) => a.id === id))
    .filter((a): a is (typeof APARATOS_DEF)[number] => a != null)
    .map((a) => {
      const cur = porId.get(a.id);
      return cur ? { ...a, uc_af: cur.ucaf ?? a.uc_af, uc_ac: cur.ucac ?? a.uc_ac } : a;
    });
}

/**
 * Descarga de un aparato según su ctrl de catálogo: 'Tanque' → tanque; válvula SOLO si el texto
 * acredita descarga ('Válvula de descarga', 'flush'); una mezcladora o llave no es descarga de
 * inodoro y queda sin dato. Usa el ctrl del proyecto y, si no está, el default del catálogo.
 * Ej: ctrl 'Válvula de descarga' → 'valvula'; 'Válvula de mezclado' → undefined.
 * @param id - id del aparato.
 * @param aps - catálogo del proyecto (puede no traer el aparato).
 * @returns el tipo de descarga o undefined si no se puede decidir.
 */
export function descargaDeAparato(id: string, aps: ApsItem[]): 'tanque' | 'valvula' | undefined {
  const ctrl = (
    aps.find((a) => a.id === id)?.ctrl ||
    APS_DEFAULT.find((a) => a.id === id)?.ctrl ||
    ''
  )
    .trim()
    .toLowerCase();
  if (ctrl.startsWith('tanque')) return 'tanque';
  if (/v[aá]lvula/.test(ctrl) && /descarga|flush/.test(ctrl)) return 'valvula';
  return undefined;
}

/** Suma el valor parcial de cada tramo con el acumulado de sus dependencias `recibeDe` (tramos de los
 *  que recibe carga), en pasadas hasta resolverlas todas. Ej: sin dependencias vale su parcial; una
 *  dependencia nunca resuelta (ciclo) deja el tramo en su parcial.
 *  shortcut: O(n²) con cadenas largas de recibeDe; la propagación ya trae los conteos en fixtures,
 *  pero recibeDe puede venir de datos legados y no hay paridad demostrada sin él. */
function calcAcumulado(tramos: Tramo[], calcParcial: (t: Tramo) => number): Record<string, number> {
  const resueltos: Record<string, number> = {};
  // El id se repite entre pisos (RAF1 en p1 y p2): la clave del tramo distingue las filas.
  const claveDe: Record<string, string> = {};
  for (const t of tramos) {
    const k = tramoKeyOf(t);
    if (claveDe[t.id] === undefined) claveDe[t.id] = k;
    claveDe[k] = k;
  }
  // recibeDe legado guarda ids: se resuelve el id a su primera clave, como antes.
  const depVal = (d: string): number | undefined =>
    resueltos[d] !== undefined
      ? resueltos[d]
      : claveDe[d] !== undefined
        ? resueltos[claveDe[d]]
        : undefined;
  const maxIter = tramos.length * 2;
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    for (const t of tramos) {
      const key = tramoKeyOf(t);
      if (resueltos[key] !== undefined) continue;
      const parcial = calcParcial(t);
      const deps = t.recibeDe || [];
      if (deps.length === 0) {
        resueltos[key] = parcial;
        changed = true;
      } else if (deps.every((d) => depVal(d) !== undefined)) {
        resueltos[key] = parcial + deps.reduce((s, d) => s + (depVal(d) || 0), 0);
        changed = true;
      }
    }
    if (!changed) break;
  }
  for (const t of tramos) {
    const key = tramoKeyOf(t);
    if (resueltos[key] === undefined) resueltos[key] = calcParcial(t);
  }
  return resueltos;
}

/**
 * Computa valores UC acumulados a través de un grafo de dependencias de tramos (enlaces
 * recibeDe). Resuelve en orden topológico; los tramos no resolubles caen a su valor parcial.
 * Ej: RS2 con 3 lavamanos (2 UC c/u) que recibe de RS1 (2 UC) → acumulado RS2 = 8 UC.
 * @param tramos - Array de tramos con listas de dependencia recibeDe.
 * @param baseArr - Array de definiciones de base UC.
 * @param field - Nombre de campo en cada entrada base a multiplicar.
 * @returns Mapa de clave de tramo (tramoKeyOf) → valor UC acumulado.
 */
export function calcUCacumulado(
  tramos: Tramo[],
  baseArr: UCBase[],
  field: string,
): Record<string, number> {
  return calcAcumulado(tramos, (t) => calcUCparcial(t, baseArr, field));
}

/**
 * Número de ramal para orden (RS10 → 10, T1RS1 → 1): primer entero del id.
 * @param id - Identificador del ramal.
 * @returns Primer entero del id, o 0 si no tiene.
 */
export function ramalNumero(id: string | undefined): number {
  const m = (id || '').match(/\d+/);
  return m ? parseInt(m[0], 10) : 0;
}

/**
 * Orden de tablas de diseño: piso descendente, numeración de ramal ascendente.
 * @param a - Tramo o fila con piso e id.
 * @param b - Tramo o fila con piso e id.
 * @returns Comparador para sort/toSorted.
 */
export function compareTramosPisoDesc(
  a: { piso?: number; id?: string },
  b: { piso?: number; id?: string },
): number {
  if ((b.piso || 0) !== (a.piso || 0)) return (b.piso || 0) - (a.piso || 0);
  const na = ramalNumero(a.id);
  const nb = ramalNumero(b.id);
  if (na !== nb) return na - nb;
  return (a.id || '').localeCompare(b.id || '', 'es');
}

/**
 * Renderiza una insignia de estado de cumplimiento: verde para "O.K.", roja para "NO CUMPLE",
 * neutra de lo contrario.
 * @param val - String de estado a renderizar.
 * @returns Elemento JSX span con el estilo apropiado.
 */
export function renderStatus(val: string) {
  const ok = val === 'O.K.' || val === 'Ok' || val === 'OK';
  const fail = val === 'NO CUMPLE' || val === 'No cumple' || val === 'NO';
  if (ok) {
    return <span style={componentHelpers_S1}>{val}</span>;
  }
  if (fail) {
    return <span style={componentHelpers_S2}>{val}</span>;
  }
  return <span style={{ color: 'var(--txt3)' }}>{val}</span>;
}
