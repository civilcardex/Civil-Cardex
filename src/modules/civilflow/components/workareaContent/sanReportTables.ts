/** Datos de la red san (Sanitaria) que useInfTablas dejaba inline: entradas por tramo
 *  para el candado normativo y la fila SANITARIA del resumen. Ej: un tramo con pendiente
 *  cero entra con valor null pero conserva su identificación (tKey). */
import type { EntradaRegla } from '../../lib/normative/evaluate.ts';
import type { SanRow } from '../../utils/sanitaryRows.ts';

/** Prepara las filas sanitarias de la memoria para comparar resultados por tramo: arma las
 *  entradas PE-SAN-PEND (con diámetro) y BO-SAN-PEND desde las filas ya calculadas.
 *  Ej: fila con sVal = 0 y tKey 'T1' → valor null y tramo 'T1' en ambas entradas
 *  (PE-SAN-PEND además lleva dn). */
export function entradasSanPendiente(
  sanRowsCalc: SanRow[] | null,
): Record<'PE-SAN-PEND' | 'BO-SAN-PEND', EntradaRegla[]> {
  return {
    'PE-SAN-PEND': (sanRowsCalc ?? []).map((r) => ({
      valor: r.sVal > 0 ? r.sVal : null,
      dn: r.DdisPulg || null,
      tramo: r.tKey || r.id,
    })),
    'BO-SAN-PEND': (sanRowsCalc ?? []).map((r) => ({
      valor: r.sVal > 0 ? r.sVal : null,
      tramo: r.tKey || r.id,
    })),
  };
}

/** Fila SANITARIA del resumen: '✗ Revisar' si hay chips de fallo, '✓ OK' si hay filas con
 *  dato hidráulico y '◌ Sin calcular' si la red aún no calculó nada.
 *  Ej: sin datos ni fallos → ['SANITARIA', '◌ Sin calcular', []]. */
export function filaResumenSan(args: {
  fallosSanLabs: string[];
  hayConDatos: boolean;
}): [string, string, string[]] {
  const { fallosSanLabs, hayConDatos } = args;
  const estado = fallosSanLabs.length ? '✗ Revisar' : hayConDatos ? '✓ OK' : '◌ Sin calcular';
  return ['SANITARIA', estado, fallosSanLabs];
}
