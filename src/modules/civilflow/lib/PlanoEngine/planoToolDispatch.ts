// Dispatch de la escalera de herramientas del mousedown (extraído de PlanoEngine
// _onDownHandler): la escalera if/else de 13 herramientas era el último bloque largo del
// método. La tabla hace el mismo dispatch (las herramientas son exclusivas, no hay solape).
// El caso 'sel' queda en el método (label-drag con retorno temprano propio).
import type { IPlanoEngineCore } from './PlanoState.ts';
import {
  handleLineDown,
  handleDimDown,
  handleGuideDown,
  handleTextDown,
  handleBajanteDown,
  handleMontanteDown,
  handleRedPublicaDown,
  handleContadorDown,
  handleCalentadorDown,
  handleCanalDown,
  handleCajaDown,
  handleGabineteDown,
  handleEraseDown,
  handleAreaDown,
} from './PlanoEngineDrawing.ts';

/** Handler por herramienta; (px, py) = punto en unidades de plano; (x, y) = canvas. */
type ToolDown = (eng: IPlanoEngineCore, px: number, py: number, x: number, y: number) => void;

/** Dispatch de herramienta → handler de mousedown (el `sel` se maneja en el método). */
export const TOOL_DOWN: Record<string, ToolDown> = {
  line: handleLineDown,
  dim: handleDimDown,
  guide: handleGuideDown,
  // MURO (red rci): misma mecánica de guía (vértices + doble clic/Esc) — commitOpenGuide lo
  // marca esMuro nativo según el tool activo; el render rojo y el chequeo de finishRamal leen
  // esMuro. Ej: tool 'muro' en rci dibuja la pared para la verificación de distancia.
  muro: handleGuideDown,
  text: handleTextDown,
  baj: handleBajanteDown,
  mon: handleMontanteDown,
  red_pub: handleRedPublicaDown,
  cont: handleContadorDown,
  calent: handleCalentadorDown,
  canal: handleCanalDown,
  caja: handleCajaDown,
  gab: handleGabineteDown,
  area: handleAreaDown,
  erase: (e, _px, _py, x, y) => handleEraseDown(e, x, y),
};
