/** Tipos del motor de demanda: suministro (agua) y sanitario (desagüe) viven separados — nunca se convierte UC (Unidades de Consumo) en UD (Unidades de Desague) ni viceversa. Ej: un inodoro aporta UC y UD por separado según su catálogo. */

/** Carga de UN aparato (o grupo homogéneo) tal como la entrega el catálogo/proyecto. Todos los campos son opcionales: el método que no los necesita los ignora. */
export interface AparatoCarga {
  cantidad?: number;
  ucAf?: number;
  ucAc?: number;
  ucCombinada?: number;
  ud?: number;
  gastoInstaladoLmin?: number;
  caudalIndividualLps?: number;
  caudalContinuoLps?: number;
  tipoDescarga?: 'tanque' | 'valvula';
}

/** Carga total de suministro acumulada ANTES de aplicar simultaneidad (el método decide cómo convertirla en Q). */
export interface CargaSuministro {
  ucAf: number;
  ucAc: number;
  ucCombinada: number;
  gastoInstaladoLmin: number;
  caudalInstaladoLps: number;
  caudalContinuoLps: number;
  cantidadAparatos: number;
  cantidadTanques: number;
  cantidadValvulas: number;
}

/** Carga total sanitaria acumulada, independiente de la de suministro. */
export interface CargaSanitaria {
  ud: number;
  cantidadAparatos: number;
}

/** Resultado de acumular una lista de aparatos (loadAggregation.sumarCargas). */
export interface CargasAcumuladas {
  suministro: CargaSuministro;
  sanitaria: CargaSanitaria;
}

/** Métodos de suministro soportados por país. 'legado' = curva histórica de CivilFlow (compatibilidad). */
export type MetodoSuministro = 'legado' | 'tabulado' | 'gasto-instalado' | 'simultaneidad';

/** Fila de una tabla Hunter (unidades -> Q en L/s). */
export interface FilaTablaHunter {
  uc: number;
  qLps: number;
}

/** Perfil de demanda de un país: método + referencia + estado de validación. Sin coeficientes inventados: las tablas/coeficientes llegan solo con fuente verificada. */
export interface PerfilDemandaPais {
  pais: string;
  nombre: string;
  metodo: MetodoSuministro;
  referencia: string;
  estado: 'verificado' | 'referencial' | 'pendiente';
  nota: string;
  /** Columnas por descarga. La mezcla requiere un criterio verificado aparte. */
  tablas?: { tanque?: FilaTablaHunter[]; valvula?: FilaTablaHunter[] };
}

/** Resultado del cálculo de demanda de suministro. qLps null = el método no puede calcular (falta tabla/coeficiente o fuera de dominio): el llamador decide el fallback explícito, nunca se inventa un número. */
export interface ResultadoDemanda {
  qLps: number | null;
  metodo: MetodoSuministro;
  aviso?: string;
}
