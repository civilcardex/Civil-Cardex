import { legacyHunter } from './legacyHunter.ts';
import { calcularDemandaSuministro } from './demandCalculation.ts';
import { perfilDemandaDe } from './demandProfiles.ts';
import type {
  CargaSuministro,
  MetodoSuministro,
  PerfilDemandaPais,
  ResultadoDemanda,
} from './types.ts';

/** Respaldo histórico: se conserva numéricamente idéntico para proyectos existentes. */
export const METODO_PROYECTO = 'Hunter histórico v1';
export const AVISO_PROYECTO = 'Perfil nacional sin aplicar.';

export function redondearQLps(q: number): number {
  return Math.round(q * 1000) / 1000;
}

/** Qué le falta al perfil nacional para calcular (tabla, gasto instalado o k): motivo del respaldo. */
function avisoRespaldo(perfil: PerfilDemandaPais): string {
  if (perfil.metodo === 'tabulado' && !perfil.tablas) {
    return 'Tabla nacional pendiente de validación: se usa Hunter histórico v1.';
  }
  if (perfil.metodo === 'gasto-instalado') {
    return 'Falta el gasto instalado por aparato: se usa Hunter histórico v1.';
  }
  if (perfil.metodo === 'simultaneidad') {
    return 'Falta el coeficiente de simultaneidad: se usa Hunter histórico v1.';
  }
  return 'Respaldo Hunter histórico v1 si no se identifica la descarga o se supera la tabla.';
}

/** Identificación del método de demanda para memorias: el perfil del país o el legado si no hay perfil. */
export function metodoProyecto(pais?: string): {
  metodo: MetodoSuministro;
  referencia: string;
  aviso?: string;
} {
  const perfil = perfilDemandaDe(pais);
  if (perfil.metodo === 'legado') {
    return {
      metodo: 'legado',
      referencia: METODO_PROYECTO,
      aviso: pais?.trim() ? AVISO_PROYECTO : undefined,
    };
  }
  return { metodo: perfil.metodo, referencia: perfil.referencia, aviso: avisoRespaldo(perfil) };
}

export function descripcionDemanda(pais?: string): string {
  // Decisión 2026-12-21 (usuario): el documento cita la referencia nacional del país y no
  // muestra el aviso; el respaldo a Hunter histórico v1 queda interno.
  return metodoProyecto(pais).referencia;
}

/** Datos por aparato que la tabla Hunter necesita además de la UC (descarga, gasto instalado o k). */
export interface ContextoDemanda {
  tanques?: number;
  valvulas?: number;
  gastoInstaladoLmin?: number;
  caudalInstaladoLps?: number;
  kSimultaneidad?: number;
}

/** Resultado vivo: qLps siempre numérico (nunca null: el fallback legado es explícito en aviso). */
export interface DemandaViva {
  qLps: number;
  metodo: MetodoSuministro;
  referencia: string;
  aviso?: string;
}

/** Carga sintética de la red pedida: la UC va a su campo y el resto de datos viene del contexto. */
function cargaDeRed(
  uc: number,
  red: 'af' | 'ac' | 'combinada',
  ctx?: ContextoDemanda,
): CargaSuministro {
  return {
    ucAf: red === 'af' ? uc : 0,
    ucAc: red === 'ac' ? uc : 0,
    ucCombinada: red === 'combinada' ? uc : 0,
    gastoInstaladoLmin: ctx?.gastoInstaladoLmin ?? 0,
    caudalInstaladoLps: ctx?.caudalInstaladoLps ?? 0,
    caudalContinuoLps: 0,
    cantidadAparatos: 0,
    cantidadTanques: ctx?.tanques ?? 0,
    cantidadValvulas: ctx?.valvulas ?? 0,
  };
}

/** Q (Caudal) de suministro vivo: perfil nacional del país si puede calcular; si no, Hunter histórico v1 con aviso (nunca inventa). Ej: PE con inodoro de tanque usa la tabla del RNE; CO sin tabla cae al legado. */
export function demandaSuministroViva(
  pais: string | undefined,
  uc: number,
  red: 'af' | 'ac' | 'combinada',
  ctx?: ContextoDemanda,
): DemandaViva {
  const perfil = perfilDemandaDe(pais);
  // Proyecto sin país (o país sin perfil): comportamiento histórico exacto, sin tocar números.
  if (perfil.metodo === 'legado') {
    return { ...metodoProyecto(pais), qLps: legacyHunter(uc) };
  }
  const sinDatosInstalados =
    perfil.metodo === 'gasto-instalado' &&
    !((ctx?.gastoInstaladoLmin ?? 0) > 0 || (ctx?.caudalInstaladoLps ?? 0) > 0);
  const resultado: ResultadoDemanda = sinDatosInstalados
    ? { qLps: null, metodo: perfil.metodo, aviso: avisoRespaldo(perfil) }
    : calcularDemandaSuministro(
        perfil,
        cargaDeRed(uc, red, ctx),
        ctx?.kSimultaneidad !== undefined ? { kSimultaneidad: ctx.kSimultaneidad } : undefined,
      );
  if (resultado.qLps !== null) {
    return {
      qLps: resultado.qLps,
      metodo: resultado.metodo,
      referencia: perfil.referencia,
      aviso: resultado.aviso,
    };
  }
  return {
    qLps: legacyHunter(uc),
    metodo: 'legado',
    referencia: METODO_PROYECTO,
    aviso: `Método nacional sin calcular (${resultado.aviso || 'datos insuficientes'}); se usa Hunter histórico v1.`,
  };
}
