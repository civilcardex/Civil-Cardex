/** Fachada de los esquemas SVG del módulo RCI: re-exporta tema, esquema sísmico, cuarto de
 *  bombas y curvas de canvas para que los importadores no cambien. Ej: import { colorTip,
 *  PumpSvg } from "./RCISvgSchemas.tsx" sigue igual. */
export * from './RCISvgTheme.tsx';
export { SismoSvg } from './RCISvgSeismic.tsx';
export { PumpSvg } from './RCISvgPump.tsx';
export { dibujaCurvaBomba } from './RCISvgCanvas.ts';
