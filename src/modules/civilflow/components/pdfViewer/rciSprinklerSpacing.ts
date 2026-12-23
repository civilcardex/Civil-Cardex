/**
 * Tolerancias y separación mínima entre rociadores RCI (Red Contra Incendio) del cierre de piso:
 * margen del 10 % para comparaciones de máximo (S, L y DMR), tolerancia de 0,02 m para mínimos y
 * búsqueda de la peor pareja de centros. Ej: supera(2.1, 2) → false; supera(2.3, 2) → true.
 */

/** Tolerancia de las comparaciones de MÍNIMO (m): absorbe la imprecisión del dibujo en pantalla
 *  (coordenadas a mano alzada, arrastres de subpíxeles). 0,02 m por pedido del usuario. */
export const TOL_M = 0.02;

/** Margen de error de las verificaciones de MÁXIMO (S, L y DMR): la medida puede exceder el
 *  límite hasta un 10 % sin reportarse (ped. usuario). Ej: S=2,0 m acepta hasta 2,20 m. */
export const MARGEN_MAX = 0.1;

/** ¿La medida SUPERA el límite con margen? Compara el valor MEDIDO: solo reporta si excede
 *  el límite en más del 10 %. Ej: supera(2,1, 2) = false; supera(2,3, 2) = true. */
export function supera(medida: number, limite: number): boolean {
  return medida > limite * (1 + MARGEN_MAX) + 1e-9;
}

/** ¿La medida queda POR DEBAJO del mínimo? Mismo criterio estricto con tolerancia numérica.
 *  Ej: bajoMinimo(1.799, 1.8) = true (antes se aceptaba por mostrarse «1,80»). */
export function bajoMinimo(medida: number, limite: number): boolean {
  return medida < limite - TOL_M;
}

/** Peor pareja de centros por par de ramales a menos de `minPx` (px) con grilla espacial del tamaño del mínimo: mismo resultado que el doble bucle sin costar O(n²), descontando `tolPx`.
 *  Deduplica centros a <0,5 px (mismo rociador compartido ramal/tributario); ej: 2 centros a 1,7 m con minPx de 1,8 m → una pareja de 1,7 m. */
export function peoresParejasBajoMinimo(
  centros: Array<{ pt: number[]; ramal: string; lbl: string }>,
  minPx: number,
  tolPx = 0,
): Array<{ d: number; a: string; b: string }> {
  if (!(minPx > 0)) return [];
  const celdas = new Map<string, number[]>();
  const claveCelda = (cx: number, cy: number): string => `${cx},${cy}`;
  const nom = (x: { ramal: string; lbl: string }): string =>
    x.ramal ? `${x.ramal} ${x.lbl}` : x.lbl;
  // `orden` = primer par (i,j) que creó la entrada: reproduce el orden de inserción del doble
  // bucle (i ascendente, j ascendente), para que la salida sea idéntica, no solo equivalente.
  const peor = new Map<string, { d: number; a: string; b: string; orden: number }>();
  for (let i = 0; i < centros.length; i++) {
    const a = centros[i];
    const cx = Math.floor(a.pt[0] / minPx);
    const cy = Math.floor(a.pt[1] / minPx);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const lista = celdas.get(claveCelda(cx + dx, cy + dy));
        if (!lista) continue;
        for (const j of lista) {
          const b = centros[j];
          const d = Math.hypot(a.pt[0] - b.pt[0], a.pt[1] - b.pt[1]);
          if (d < 0.5) continue; // mismo centro compartido
          if (d >= minPx - tolPx) continue;
          const clave = [a.ramal, b.ramal].sort().join('|') || `${i}|${j}`;
          const prev = peor.get(clave);
          if (!prev)
            // Etiquetas en el MISMO orden que el doble bucle (índice menor primero), aunque
            // aquí se itere con j < i.
            peor.set(clave, { d, a: nom(b), b: nom(a), orden: j * centros.length + i });
          else {
            // El orden del doble bucle es el MÍNIMO par (i,j) que califica, no el primero que
            // descubre la grilla: se guarda el mínimo.
            prev.orden = Math.min(prev.orden, j * centros.length + i);
            if (d < prev.d) {
              // Como el doble bucle: la peor pareja reemplaza también las etiquetas.
              prev.d = d;
              prev.a = nom(b);
              prev.b = nom(a);
            }
          }
        }
      }
    }
    const propia = celdas.get(claveCelda(cx, cy));
    if (propia) propia.push(i);
    else celdas.set(claveCelda(cx, cy), [i]);
  }
  return [...peor.values()].sort((x, y) => x.orden - y.orden).map(({ orden: _o, ...v }) => v);
}
