import { segmentIntersectionPoint } from './drawingAngles.ts';
import type { PlanoRamal } from './PlanoState.ts';

/** Un contacto del último segmento dibujado contra un ramal candidato: qué ramal tocó,
 *  en cuál de sus tramos y en qué punto del plano (px). Ej: el trazo vertical cruza el
 *  ramal horizontal RAF1 en [50, 0] → contacto con indiceSegmento 0 de RAF1. */
export interface ContactoCruceUltimoSegmento {
  ramal: PlanoRamal;
  indiceSegmento: number;
  punto: [number, number];
}

/** Motivo de detección del barrido: 'cruce' si toca otro ramal de la misma red y piso (Ej: hay contactos).
 *  Es solo detección: exenciones (caja, tee, punta rci (Red Contra Incendio)) y aviso quedan en handleLineDown. */
export type MotivoRechazoCruce = 'cruce';

/** Entrada del barrido del último segmento: el segmento nuevo ya ajustado (px de plano),
 *  su red (net) y piso, y las geometrías candidatas a cruzar. Ej: segStart [50, 50] y
 *  segEnd [50, -50] en red af (Agua Fria) piso '1' contra todos los ramales del plano. */
export interface BarridoCrucesEntrada {
  segStart: number[];
  segEnd: number[];
  net: string;
  piso: string;
  /** Id del ramal en curso: nunca se cruza a sí mismo. Sin id (trazo nuevo) no se excluye nada. */
  idRamalActivo?: string;
  ramales: readonly PlanoRamal[];
}

/** Resultado del barrido: contactos en el orden de barrido (orden de candidatos × tramo)
 *  más el motivo de detección. Ej: segmento [50,150]→[50,-50] → contactos [50,0] y [50,100]
 *  en ese orden, con motivoRechazo 'cruce'. */
export interface BarridoCrucesResultado {
  contactos: ContactoCruceUltimoSegmento[];
  motivoRechazo: MotivoRechazoCruce | null;
}

/** Barre el último segmento contra los candidatos y devuelve contactos en orden de barrido.
 *  No decide exenciones ni avisos: handleLineDown los aplica en ese mismo orden.
 *  Ej: [50,50]→[50,-50] contra RAF1 [[0,0],[100,0]] → un contacto en [50,0], motivo 'cruce'. */
export function barrerCrucesUltimoSegmento(entrada: BarridoCrucesEntrada): BarridoCrucesResultado {
  const contactos: ContactoCruceUltimoSegmento[] = [];
  for (const r of entrada.ramales) {
    if (r.net !== entrada.net) continue;
    if (r.piso && entrada.piso && r.piso !== entrada.piso) continue;
    if (r.id === entrada.idRamalActivo) continue;
    if (!r.pts || r.pts.length < 2) continue;
    for (let si = 0; si < r.pts.length - 1; si++) {
      const hit = segmentIntersectionPoint(
        entrada.segStart,
        entrada.segEnd,
        r.pts[si],
        r.pts[si + 1],
      );
      if (hit) contactos.push({ ramal: r, indiceSegmento: si, punto: hit });
    }
  }
  return { contactos, motivoRechazo: contactos.length > 0 ? 'cruce' : null };
}
