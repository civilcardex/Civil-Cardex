import type { AparatoCarga, CargasAcumuladas } from './types.ts';

/** Lee un número de carga tolerando undefined/null; negativo o no finito = Error (validación en el borde, nunca se corrige en silencio). */
function numeroSeguro(v: number | undefined, campo: string): number {
  if (v === undefined) return 0;
  if (!Number.isFinite(v) || v < 0) {
    throw new Error(`Carga inválida en ${campo}: debe ser finita >= 0`);
  }
  return v;
}

/** Acumula las cargas de una lista de aparatos en CargaSuministro + CargaSanitaria, sin aplicar simultaneidad y SIN convertir UC (Unidades de Consumo) en UD (Unidades de Desague). Ej: 2 lavamanos (1 UC + 1 UD c/u) -> ucAf 2, ud 2. */
export function sumarCargas(aparatos: AparatoCarga[]): CargasAcumuladas {
  const suministro = {
    ucAf: 0,
    ucAc: 0,
    ucCombinada: 0,
    gastoInstaladoLmin: 0,
    caudalInstaladoLps: 0,
    caudalContinuoLps: 0,
    cantidadAparatos: 0,
    cantidadTanques: 0,
    cantidadValvulas: 0,
  };
  const sanitaria = { ud: 0, cantidadAparatos: 0 };
  for (const a of aparatos) {
    const cant = numeroSeguro(a.cantidad, 'cantidad');
    if (!Number.isInteger(cant)) {
      throw new Error('Carga inválida en cantidad: debe ser entero >= 0');
    }
    if (cant === 0) continue;
    suministro.ucAf += cant * numeroSeguro(a.ucAf, 'ucAf');
    suministro.ucAc += cant * numeroSeguro(a.ucAc, 'ucAc');
    suministro.ucCombinada += cant * numeroSeguro(a.ucCombinada, 'ucCombinada');
    suministro.gastoInstaladoLmin +=
      cant * numeroSeguro(a.gastoInstaladoLmin, 'gastoInstaladoLmin');
    suministro.caudalInstaladoLps +=
      cant * numeroSeguro(a.caudalIndividualLps, 'caudalIndividualLps');
    suministro.caudalContinuoLps += cant * numeroSeguro(a.caudalContinuoLps, 'caudalContinuoLps');
    suministro.cantidadAparatos += cant;
    if (a.tipoDescarga === 'tanque') suministro.cantidadTanques += cant;
    if (a.tipoDescarga === 'valvula') suministro.cantidadValvulas += cant;
    sanitaria.ud += cant * numeroSeguro(a.ud, 'ud');
    sanitaria.cantidadAparatos += cant;
  }
  return { suministro, sanitaria };
}
