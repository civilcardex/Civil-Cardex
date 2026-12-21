import { legacyHunter } from './legacyHunter.ts';
import { tabulatedHunter } from './tabulatedHunter.ts';
import { gastoMaximoProbableLps } from './installedFlow.ts';
import { caudalSimultaneidadLps } from './simultaneousFlow.ts';
import type { Tramo } from '../../context/tramosReducer.ts';
import { sumarCargas } from './loadAggregation.ts';
import type {
  AparatoCarga,
  CargaSuministro,
  FilaTablaHunter,
  PerfilDemandaPais,
  ResultadoDemanda,
} from './types.ts';

/** Calcula el Q (Caudal) de suministro (L/s) según el perfil del país. Nunca inventa: si falta tabla/coeficiente o la carga supera la tabla, devuelve qLps null + aviso. La carga continua (L/s) siempre se suma al final. */
export function calcularDemandaSuministro(
  perfil: PerfilDemandaPais,
  carga: CargaSuministro,
  opts?: { tabla?: FilaTablaHunter[]; kSimultaneidad?: number },
): ResultadoDemanda {
  const continuo = carga.caudalContinuoLps || 0;
  switch (perfil.metodo) {
    case 'legado': {
      const uc = carga.ucCombinada > 0 ? carga.ucCombinada : carga.ucAf + carga.ucAc;
      return { qLps: legacyHunter(uc) + continuo, metodo: 'legado' };
    }
    case 'tabulado': {
      const { cantidadTanques, cantidadValvulas } = carga;
      if (perfil.tablas && !opts?.tabla && cantidadTanques > 0 === cantidadValvulas > 0) {
        return {
          metodo: 'tabulado',
          qLps: null,
          aviso:
            cantidadTanques > 0
              ? 'Descarga mixta sin criterio validado para elegir columna.'
              : 'Falta identificar la descarga del tramo.',
        };
      }
      const tabla =
        opts?.tabla ?? (cantidadValvulas > 0 ? perfil.tablas?.valvula : perfil.tablas?.tanque);
      if (!tabla) {
        return {
          qLps: null,
          metodo: 'tabulado',
          aviso: `${perfil.referencia}: tabla pendiente de validación — usar método legado explícitamente si se requiere un número.`,
        };
      }
      const uc = carga.ucCombinada > 0 ? carga.ucCombinada : carga.ucAf + carga.ucAc;
      const q = tabulatedHunter(tabla, uc);
      if (q === null) {
        return {
          qLps: null,
          metodo: 'tabulado',
          aviso: 'Carga por encima del máximo tabulado: sin extrapolación.',
        };
      }
      return { qLps: q + continuo, metodo: 'tabulado' };
    }
    case 'gasto-instalado': {
      return {
        qLps: gastoMaximoProbableLps(carga.gastoInstaladoLmin) + continuo,
        metodo: 'gasto-instalado',
      };
    }
    case 'simultaneidad': {
      if (opts?.kSimultaneidad === undefined) {
        return {
          qLps: null,
          metodo: 'simultaneidad',
          aviso: `${perfil.referencia}: falta el coeficiente de simultaneidad de la jurisdicción.`,
        };
      }
      const q = caudalSimultaneidadLps([carga.caudalInstaladoLps], opts.kSimultaneidad);
      return { qLps: q + continuo, metodo: 'simultaneidad' };
    }
  }
}

/** Evalúa una tabla con los aparatos del tramo, separados por red. No cambia el método del proyecto. */
export function evaluarTramoTabulado(
  perfil: PerfilDemandaPais,
  tramo: Pick<Tramo, 'fixtures'>,
  catalogo: Readonly<Record<string, Omit<AparatoCarga, 'cantidad'>>>,
  red: 'af' | 'ac' | 'combinada',
): ResultadoDemanda {
  const campo = { af: 'ucAf', ac: 'ucAc', combinada: 'ucCombinada' } as const;
  const clave = campo[red];
  const aparatos: AparatoCarga[] = [];
  for (const [id, cantidad] of Object.entries(tramo.fixtures)) {
    if (cantidad === 0) continue;
    const aparato = catalogo[id];
    const unidades = aparato?.[clave];
    if (
      unidades === undefined ||
      !Number.isSafeInteger(cantidad) ||
      cantidad < 0 ||
      !Number.isFinite(unidades) ||
      unidades < 0 ||
      (unidades > 0 && !aparato.tipoDescarga)
    ) {
      return {
        metodo: 'tabulado',
        qLps: null,
        aviso: 'Revisar cantidad, carga y descarga de ' + id,
      };
    }
    aparatos.push({
      cantidad,
      [clave]: unidades,
      caudalContinuoLps: aparato.caudalContinuoLps,
      tipoDescarga: unidades > 0 ? aparato.tipoDescarga : undefined,
    });
  }
  if (perfil.metodo !== 'tabulado' || !perfil.tablas) {
    return { metodo: 'tabulado', qLps: null, aviso: 'Falta una tabla para este perfil.' };
  }
  return calcularDemandaSuministro(perfil, sumarCargas(aparatos).suministro);
}
