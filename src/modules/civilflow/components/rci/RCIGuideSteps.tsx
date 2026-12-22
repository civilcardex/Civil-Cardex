/** Contenido de los 11 pasos de la Guía de diseño RCI (Red Contra Incendio): textos, tablas,
 *  franjas de estado y esquemas SVG del paso activo (el shell vive en RciGuiaModal). Ej:
 *  <PasoGuia paso={0} ctx={ctx} irGo={(go) => irGo(go)} /> pinta «Clasifique el riesgo». */
import type { RciCtx } from './RCIUI.tsx';
import type { PrefijoChk } from './guideSteps/shared.ts';
import { PasoRiesgo } from './guideSteps/stepRisk.tsx';
import { PasoRociadores, PasoRamales } from './guideSteps/stepTracing.tsx';
import { PasoAreaDiseno, PasoRutaCritica } from './guideSteps/stepDesignArea.tsx';
import { PasoTipologias } from './guideSteps/stepTypologies.tsx';
import { PasoSoportes, PasoRiostras } from './guideSteps/stepSupports.tsx';
import { PasoListo } from './guideSteps/stepReady.tsx';
import { PasoDibujo, PasoRevision } from './guideSteps/stepDrawing.tsx';

export type { PrefijoChk };

/** El paso activo de la guía: textos del HTML con los datos vivos del proyecto. */
export function PasoGuia({
  paso,
  ctx,
  irGo,
}: {
  paso: number;
  ctx: RciCtx;
  irGo: (go: string[]) => void;
}) {
  switch (paso) {
    /* 1 · Clasifique el riesgo */
    case 0:
      return <PasoRiesgo ctx={ctx} irGo={irGo} />;
    /* 2 · Distribuye los rociadores */
    case 1:
      return <PasoRociadores ctx={ctx} irGo={irGo} />;
    /* 3 · Organice ramales y tramos */
    case 2:
      return <PasoRamales ctx={ctx} irGo={irGo} />;
    /* 4 · Ubique el área de diseño */
    case 3:
      return <PasoAreaDiseno ctx={ctx} irGo={irGo} />;
    /* 5 · Numera la ruta crítica */
    case 4:
      return <PasoRutaCritica ctx={ctx} irGo={irGo} />;
    /* 6 · Clasifique los pisos */
    case 5:
      return <PasoTipologias ctx={ctx} irGo={irGo} />;
    /* 7 · Colgantes y soportes */
    case 6:
      return <PasoSoportes ctx={ctx} irGo={irGo} />;
    /* 8 · Riostras sísmicas */
    case 7:
      return <PasoRiostras ctx={ctx} irGo={irGo} />;
    /* 9 · ¿Listo para dibujar? */
    case 8:
      return <PasoListo ctx={ctx} irGo={irGo} />;
    /* 10 · Captura la red en el plano */
    case 9:
      return <PasoDibujo ctx={ctx} irGo={irGo} />;
    /* 11 · Revisa el cálculo y las verificaciones */
    default:
      return <PasoRevision ctx={ctx} irGo={irGo} />;
  }
}
