import { describe, it, expect, beforeAll } from 'vitest';
import { installCanvasGlobals } from './canvasFixture.ts';
import {
  isGuideRelativeAngleValid,
  snapGuideArrivalToHost,
} from '../../../components/pdfViewer/drawingElementContextMenu/guideOps.ts';

// Una guía RCI LARGA que continúa en línea recta el trazo anfitrión (0° relativo) no
// debe doblarse sola: antes el 0° se rechazaba y el snap giraba la llegada a 45°.

beforeAll(installCanvasGlobals);

describe('guía rci larga en línea recta', () => {
  it('0° relativo al host es válido en rci', () => {
    // host horizontal; la guía llega horizontal desde la izquierda = 0° relativo.
    expect(isGuideRelativeAngleValid([100, 100], [900, 100], 0, 'rci', 'ramal', true)).toBe(true);
    // Las demás redes conservan su regla (af/ac/gas exige 90°).
    expect(isGuideRelativeAngleValid([100, 100], [900, 100], 0, 'af', 'ramal', true)).toBe(false);
  });

  it('el snap no gira la llegada recta (no dobla el último tramo)', () => {
    const pts: [number, number][] = [
      [-1000, 100],
      [-500, 100],
      [0, 100],
    ];
    const snapped = snapGuideArrivalToHost(pts, 0, 'rci', 'ramal');
    expect(snapped).not.toBeNull();
    // Penúltimo punto intacto: la guía sigue recta, sin quiebre de 90°/45°.
    expect(snapped![1]).toEqual([-500, 100]);
    expect(snapped![2]).toEqual([0, 100]);
  });
});
