/** Pasos «Colgantes y soportes» y «Riostras sísmicas» de la Guía de diseño RCI (Red Contra
 *  Incendio): reutilizan los criterios del diseño con los datos vivos del proyecto.
 *  Ej: sin diseño sísmico, el paso de riostras muestra igual el esquema con su aviso. */
import { colgConteo } from '../../../utils/rci/seismicRows.ts';
import { ColgantesCriterios, RiostrasCriterios } from '../RCISeismic.tsx';
import { type PropsPasoGuia } from './shared.ts';

/** Paso 7 · Colgantes y soportes: exactamente el contenido de la antigua página (tablas de
 *  separación máxima por Ø del proyecto y de dónde van), sin texto añadido. */
export function PasoSoportes({ ctx }: PropsPasoGuia) {
  const CG = colgConteo(ctx.R.edif, ctx.estado.pisos.rows, ctx.estado.sp, ctx.estado.redes);
  return <ColgantesCriterios cg={CG} />;
}

/** Paso 8 · Riostras sísmicas: esquema y reglas por zona (consulta aunque no aplique). */
export function PasoRiostras(props: PropsPasoGuia) {
  return (
    <RiostrasCriterios ctx={props.ctx} onIr={() => props.irGo(['entradas', 'local.reqSismo'])} />
  );
}
