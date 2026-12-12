import type { Tramo } from '../context/TramosContext.tsx';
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

/** Suma el valor parcial de cada tramo con el acumulado de sus dependencias `recibeDe` (tramos de los
 *  que recibe carga), en pasadas hasta resolverlas todas. Ej: sin dependencias vale su parcial; una
 *  dependencia nunca resuelta (ciclo) deja el tramo en su parcial. */
function calcAcumulado(tramos: Tramo[], calcParcial: (t: Tramo) => number): Record<string, number> {
  const resueltos: Record<string, number> = {};
  const maxIter = tramos.length * 2;
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    for (const t of tramos) {
      if (resueltos[t.id] !== undefined) continue;
      const parcial = calcParcial(t);
      if ((t.recibeDe || []).length === 0) {
        resueltos[t.id] = parcial;
        changed = true;
      } else {
        const deps = t.recibeDe || [];
        if (deps.every((d) => resueltos[d] !== undefined)) {
          const otros = deps.reduce((s, d) => s + (resueltos[d] || 0), 0);
          resueltos[t.id] = parcial + otros;
          changed = true;
        }
      }
    }
    if (!changed) break;
  }
  for (const t of tramos) {
    if (resueltos[t.id] === undefined) resueltos[t.id] = calcParcial(t);
  }
  return resueltos;
}

/**
 * Computa valores UC acumulados a través de un grafo de dependencias de tramos (enlaces
 * recibeDe). Resuelve en orden topológico; los tramos no resolubles caen a su valor parcial.
 * Ej: RS2 con 3 lavamanos (ud 2 c/u) que recibe de RS1 (2 UD) → acumulado RS2 = 8 UD.
 * @param tramos - Array de tramos con listas de dependencia recibeDe.
 * @param baseArr - Array de definiciones de base UC.
 * @param field - Nombre de campo en cada entrada base a multiplicar.
 * @returns Mapa de id de tramo → valor UC acumulado.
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
