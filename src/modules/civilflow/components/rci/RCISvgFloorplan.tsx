/** Fachada de los esquemas SVG de la red de rociadores del piso (RCI, Red Contra Incendio):
 *  re-exporta el corte de derivación, la planta tipo, la instalación con VRP (Válvula Reductora
 *  de Presión) y los helpers de cota. Ej: import { CorteSvg, PlanSvg } from "./RCISvgFloorplan.tsx". */
/* Geometría portada LITERAL del HTML CIVILFLOW_RCI_v1.7.79 (mismos viewBox/px): corteSVG,
 * planSVG, vrpSVG; las marcas url(#ga) van como flechitas path (Flecha/CotaH/CotaV). */
export { CorteSvg, type CorteDatos } from './RCISvgCorte.tsx';
export { PlanSvg, type PlanOpts } from './RCISvgPlan.tsx';
export { VrpSvg } from './RCISvgVrp.tsx';
export { Flecha, CotaH, CotaV, SVG_CSS } from './RCISvgCotas.tsx';
