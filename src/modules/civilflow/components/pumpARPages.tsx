/** Ensamblador de las páginas de tabla de Diseño de Grupo de Presión (Bomba AR): define el
 *  PumpPageCtx compartido y reexporta las páginas en su orden (entrada, pérdidas, bomba,
 *  cámara) desde pumpInputPages y pumpOutputPages. Los formateadores/columnas viven en
 *  pumpPageShared.tsx. Ej: pageEntrada(ctx) devuelve el JSX de "1. Datos de entrada". */
import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { equiposBombaDesdeTrazos } from '../utils/pumpAssociation';
import { calcsDe, type BombaInputs } from './pumpARCalcs';

export { pageEntrada, pagePerdidas } from './pumpInputPages.tsx';
export { pageBomba, pageCamara } from './pumpOutputPages.tsx';

/** Fila de vista de una bomba: los datos de equiposBombaDesdeTrazos + inputs y cálculo. */
type PumpRow = ReturnType<typeof equiposBombaDesdeTrazos>[number] & {
  inp: BombaInputs;
  c: ReturnType<typeof calcsDe>;
};

/** Todo lo que las 4 páginas leen del componente padre: la bomba elegida (sel/c/selCode),
 *  el modo edición y sus celdas, y el filtro/nota del header. */
export interface PumpPageCtx {
  filtroBombas: ReactNode;
  sinBombas: boolean;
  sel: PumpRow | undefined;
  c: ReturnType<typeof calcsDe> | undefined;
  selCode: string;
  edit: boolean;
  setEdit: Dispatch<SetStateAction<boolean>>;
  cellInp: (code: string, k: keyof BombaInputs, aria: string, w?: number) => ReactNode;
  cellSel: (code: string, aria: string, w?: number) => ReactNode;
  sinBombasNote: ReactNode;
}
