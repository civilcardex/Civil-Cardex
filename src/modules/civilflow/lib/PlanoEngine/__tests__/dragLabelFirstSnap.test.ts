import { describe, expect, it } from 'vitest';
import { dragLabel } from '../drags/dragAnnotations.ts';
import { resetLabel, rotateLabelSnap } from '../PlanoEngineSelectionEdit.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

/** Ramal san horizontal con etiqueta NUNCA movida: ancla en el punto medio (100,0),
 *  caja pintada DESPLAZADA por el des-tapado (declutter) a (150,−60). Canvas ≡ plano. */
function ramalConCajaDesplazada(labelMoved = false): PlanoRamal {
  return {
    id: 'RS1',
    net: 'san',
    tipo: 'ramal',
    pts: [
      [0, 0],
      [200, 0],
    ],
    labelX: 100,
    labelY: 0,
    labelMoved,
    _labelBox: {
      cx: 150,
      cy: -60,
      w: 80,
      h: 30,
      angle: 0,
      minX: 110,
      minY: -75,
      maxX: 190,
      maxY: -45,
      corners: [],
    },
  } as unknown as PlanoRamal;
}

function motor(ramal: PlanoRamal, offX: number, offY: number) {
  // Canvas ≡ plano (zoom 1, sin cámara): toCvs/toPlane son identidad. mm2cvs ≈ 3 px/mm.
  return {
    ramales: [ramal],
    bajantes: [],
    areas: [],
    dims: [],
    lblDrag: { id: 'RS1', offX, offY },
    zoom: 1,
    mm2cvs: (mm: number) => mm * 3,
    toCvs: (x: number, y: number) => ({ x, y }),
    toPlane: (x: number, y: number) => ({ x, y }),
    scheduleRender: () => {},
  } as unknown as IPlanoEngineCore;
}

/** El usuario AGARRA la caja pintada en (155,−65): off original = grab − ancla = (55,−65).
 *  Gap con h=30, zoom=1: labelClear = max(18, 10.5, 16) = 18 → gap = (0, −33).
 *  Re-anclaje: ancla nueva = caja − gap = (150, −27); dAncla = (50, −27) → off = (5, −38).
 *  Move del cursor +40,+10 → (195,−55): p = (190, −17) → caja nueva = (190, −50)
 *  = cajaVieja + delta del cursor EXACTO — la caja siguió al cursor sin teleport. */
describe('dragLabel · primer agarre de etiqueta des-tapada', () => {
  it('re-ancla al centro agarrado: la caja sigue al cursor sin salto', () => {
    const r = ramalConCajaDesplazada();
    const eng = motor(r, 55, -65); // off = grab(155,−65) − ancla(100,0)
    dragLabel(eng, 195, -55); // grab + (40,10)
    expect(r.labelMoved).toBe(true);
    expect(r.labelX).toBeCloseTo(190, 0);
    const cajaNuevaCy = r.labelY! - 33; // la caja se pinta a ancla − 33 en y (angle 0)
    expect(cajaNuevaCy).toBeCloseTo(-50, 0); // cajaVieja.cy (−60) + delta (10)
  });

  it('etiqueta YA movida: sin re-anclaje (comportamiento previo intacto)', () => {
    const r = ramalConCajaDesplazada(true);
    const eng = motor(r, 55, -65);
    dragLabel(eng, 195, -55);
    expect(eng.lblDrag!.offX).toBe(55);
    expect(eng.lblDrag!.offY).toBe(-65);
    // p = cursor − off, sin corrección: (140, 10)
    expect(r.labelX).toBe(140);
    expect(r.labelY).toBe(10);
  });

  /** Bajante con labelMoved falsy y caja propia: su geometría de etiqueta NO usa el gap de
   *  ramal — el re-anclaje NO debe tocarlo (el padre escribiría su ancla con desfase). */
  it('BAJANTE nunca movida: sin re-anclaje (ancla y offset intactos)', () => {
    const baj = {
      id: 'BAN1',
      net: 'san',
      x: 50,
      y: 30,
      labelX: 50,
      labelY: 55,
      labelMoved: false,
      _labelBox: { cx: 150, cy: -60, w: 80, h: 30, angle: 0, corners: [] },
    };
    const eng = {
      ramales: [],
      bajantes: [baj],
      areas: [],
      dims: [],
      lblDrag: { id: 'BAN1', offX: 55, offY: -65 },
      zoom: 1,
      mm2cvs: (mm: number) => mm * 3,
      toCvs: (x: number, y: number) => ({ x, y }),
      toPlane: (x: number, y: number) => ({ x, y }),
      scheduleRender: () => {},
    } as unknown as IPlanoEngineCore;
    dragLabel(eng, 195, -55);
    // sin tipo 'ramal' → sin re-anclaje: off intacto y ancla escrita por la ruta del padre
    expect(eng.lblDrag!.offX).toBe(55);
    expect(eng.lblDrag!.offY).toBe(-65);
    expect(baj.labelX).toBe(140); // p = cursor − off
    expect(baj.labelY).toBe(10);
    expect(baj.labelMoved).toBe(true);
  });

  /** RAMAL con slot de sifón: el drag escribe sifonLabelIni/Fin, no labelX — el re-anclaje
   *  no debe correr (corrompería el ancla del ramal sin que el usuario la tocara). */
  it('ramal con slot de sifón: sin re-anclaje, escribe sifonLabelIni', () => {
    const r = ramalConCajaDesplazada();
    const eng = motor(r, 55, -65);
    eng.lblDrag!.slot = 'ini';
    dragLabel(eng, 195, -55);
    expect(eng.lblDrag!.offX).toBe(55);
    expect(eng.lblDrag!.offY).toBe(-65);
    expect(r.labelX).toBe(100); // ancla original intacta
    expect(r.labelY).toBe(0);
    expect(r.sifonLabelIni).toEqual([140, 10]);
    expect(r.labelMoved).toBe(false); // el slot no enciende labelMoved (sigue en false del fixture)
  });

  /** Etiqueta de extremo (Inicio/Final) del rci (Red Contra Incendio): arrastrar el texto no
   *  debe mover el ancla de la etiqueta principal ni la geometría del ramal. */
  it('etiqueta de extremo: escribe extremosEtiquetas, no labelX ni los puntos', () => {
    const r = ramalConCajaDesplazada();
    const eng = motor(r, 55, -65);
    eng.lblDrag!.slot = 'fin';
    eng.lblDrag!.extremo = true;
    dragLabel(eng, 195, -55);
    expect(r.extremosEtiquetas).toEqual({ fin: [140, 10] });
    expect(r.labelX).toBe(100);
    expect(r.labelY).toBe(0);
    expect(r.pts).toEqual([
      [0, 0],
      [200, 0],
    ]);
    expect(r.sifonLabelFin).toBeUndefined();
  });

  /** La etiqueta de extremo es del NUDO: arrastrarla copia la posición absoluta a todo
   *  extremo de la misma red en el mismo punto (orig. usuario: no debe cambiar al
   *  seleccionar otro ramal ni perderse al borrar el portador). */
  it('etiqueta de extremo en nudo compartido: el arrastre se propaga a todo el punto', () => {
    const r = ramalConCajaDesplazada();
    r.net = 'rci';
    const vecino = {
      ...ramalConCajaDesplazada(),
      id: 'RS2',
      net: 'rci',
      pts: [
        [200, 0],
        [200, 100],
      ],
    } as unknown as PlanoRamal;
    const lejos = {
      ...ramalConCajaDesplazada(),
      id: 'RS3',
      net: 'rci',
      pts: [
        [500, 500],
        [600, 500],
      ],
    } as unknown as PlanoRamal;
    const eng = motor(r, 55, -65);
    (eng as unknown as { ramales: PlanoRamal[] }).ramales = [r, vecino, lejos];
    eng.lblDrag!.slot = 'fin';
    eng.lblDrag!.extremo = true;
    dragLabel(eng, 195, -55);
    expect(r.extremosEtiquetas).toEqual({ fin: [140, 10] });
    expect(vecino.extremosEtiquetas).toEqual({ ini: [140, 10] });
    expect(lejos.extremosEtiquetas).toBeUndefined();
  });

  /** Etiqueta ROTADA a mano (↻ deja labelMoved): arrastrarla para desplazarla persiste la
   *  posición NUEVA sin borrar el ángulo — antes el drag sobrescribía labelAngle con el
   *  del segmento en cada mousemove y la caja saltaba (orig. usuario). */
  it('etiqueta rotada: el arrastre conserva el ángulo y persiste la posición', () => {
    const r = ramalConCajaDesplazada(true);
    r.labelAngle = 45;
    const eng = motor(r, 55, -65);
    dragLabel(eng, 195, -55);
    expect(r.labelAngle).toBe(45);
    expect(r.labelX).toBe(140);
    expect(r.labelY).toBe(10);
    dragLabel(eng, 215, -45);
    expect(r.labelAngle).toBe(45);
    expect(r.labelX).toBe(160);
    expect(r.labelY).toBe(20);
  });
});

/** Rotar con ↻ es colocación manual: marca labelMoved (el JSDoc ya lo prometía) para que
 *  des-tapado, re-anclaje y auto-ángulos no la recolocen; Restablecer devuelve lo automático. */
describe('rotateLabelSnap/resetLabel · marca manual de la etiqueta', () => {
  function motorSel(r: PlanoRamal) {
    return {
      selId: r.id,
      ramales: [r],
      bajantes: [],
      textAnnots: [],
      areas: [],
      dims: [],
      guideLines: [],
      _emitSelect: () => {},
      render: () => {},
      _markDirty: () => {},
    } as unknown as IPlanoEngineCore;
  }

  it('rotar deja labelMoved=true y el siguiente ángulo de regla', () => {
    const r = ramalConCajaDesplazada();
    r.labelAngle = 0;
    rotateLabelSnap(motorSel(r));
    expect(r.labelAngle).toBe(45);
    expect(r.labelMoved).toBe(true);
  });

  it('restablecer quita la marca y recentra en el punto medio', () => {
    const r = ramalConCajaDesplazada(true);
    r.labelAngle = 90;
    r.labelX = 140;
    r.labelY = 10;
    resetLabel(motorSel(r));
    expect(r.labelAngle).toBe(0);
    expect(r.labelMoved).toBe(false);
    expect(r.labelX).toBe(100);
    expect(r.labelY).toBe(0);
  });
});
