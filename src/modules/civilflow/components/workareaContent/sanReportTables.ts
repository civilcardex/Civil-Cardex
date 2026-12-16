/** Datos de la red san (Sanitaria) que useInfTablas dejaba inline: entradas por tramo
 *  para el candado normativo y la fila SANITARIA del resumen. Ej: un tramo con pendiente
 *  cero entra con valor null pero conserva su identificación (tKey). */
import type { EntradaRegla } from '../../lib/normative/evaluate.ts';
import type { SanRow } from '../../utils/sanitaryRows.ts';

/** Reglas de pendiente/límite sanitarias del inventario normativo, por país. */
const REGLAS_SAN = [
  'PE-SAN-PEND',
  'BO-SAN-PEND',
  'CO-SAN-PEND',
  'EC-SAN-PEND',
  'CL-SAN-LIM',
] as const;

/** Prepara las filas sanitarias de la memoria para comparar resultados por tramo: arma la
 *  entrada de CADA regla sanitaria del inventario desde las filas ya calculadas (diámetro y
 *  pendiente; el país del proyecto decide cuál se evalúa). Ej: fila con sVal = 0 y tKey 'T1'
 *  → valor null y tramo 'T1' en todas las reglas. */
export function entradasSanPendiente(sanRowsCalc: SanRow[] | null): Record<string, EntradaRegla[]> {
  return Object.fromEntries(
    REGLAS_SAN.map((id) => [
      id,
      (sanRowsCalc ?? []).map((r) => ({
        valor: r.sVal > 0 ? r.sVal : null,
        dn: r.DdisPulg || null,
        tramo: r.tKey || r.id,
      })),
    ]),
  );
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
