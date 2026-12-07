import { useMemo } from 'react';
import type { Tramo } from '../../context/tramosReducer';
import { calcUCparcial } from '../../utils/componentHelpers.tsx';
import { leerLibrosPresion } from '../../utils/propagation';

interface UseTramoLoadsParams {
  tramos: Tramo[];
  /** Aparatos de la red con su UC (Unidades de Consumo): [{ id: 'lvm', uc: 2 }, …]. */
  AP: Array<{ id: string; uc: number }>;
  /** Tick de propagación: al cambiar, re-lee los libros de herencia del disco. */
  propTick: number;
}

/** Carga propia por tramo en UD (Unidades de Desague) y total de la red: lee los libros de
 *  propagación (heredado/plegado) UNA sola vez por render y resta la carga heredada de la
 *  propia. Ej: tramo con 4 UC donde el libro hereda 1 → propia = 3. */
export function useTramoLoads({ tramos, AP, propTick }: UseTramoLoadsParams) {
  // Libros de propagación (heredados/fold) leídos con UNA sola parseada por store: antes
  // eran N (una por tramo). Depende de propTick porque la propagación escribe desde el
  // efecto de arriba — sin esto, el primer render tras reingresar queda con el libro viejo
  // (el montante suma un aparato de más y cada tramo muestra el del vecino) hasta que una
  // selección cambia la identidad de `tramos` y el memo se recalcula por casualidad.
  const librosProp = useMemo(() => {
    const { her } = leerLibrosPresion();
    const hm: Record<string, Record<string, number>> = {};
    for (const t of tramos) {
      if (!t._aparatosKey) continue;
      const k = t._aparatosKey;
      const own = t._key || t.id;
      hm[own] = her[k] || {};
    }
    return { hm };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tramos, propTick]);

  // UD propia = carga − heredada del libro: lo nacido en el tramo más lo plegado por
  // sus tributarios (orig. usuario: lo propagado por tributarios cuenta en propia).
  // El plegado vive DENTRO de la carga, así que no se resta aparte.
  const propiaMap = useMemo(() => {
    const m: Record<string, number> = {};
    for (const t of tramos) {
      const key = t._key || t.id;
      const hered = librosProp.hm[key] || {};
      let hUc = 0;
      for (const d of AP) hUc += (hered[d.id] || 0) * (Number(d.uc) || 0);
      m[key] = Math.max(0, calcUCparcial(t, AP, 'uc') - hUc);
    }
    return m;
  }, [tramos, AP, librosProp]);

  // Solo filas no-tributarias: el tributario no tiene fila y su carga ya vive plegada
  // en la propia del padre (sumarlo duplicaría).
  const ucTotal = useMemo(() => {
    let s = 0;
    for (const t of tramos) {
      if (t.tipo === 'tributario') continue;
      const key = t._key || t.id;
      s += propiaMap[key] || 0;
    }
    return s;
  }, [tramos, propiaMap]);

  return { propiaMap, ucTotal };
}
