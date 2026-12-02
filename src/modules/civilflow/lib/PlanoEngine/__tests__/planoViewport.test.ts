import { describe, expect, it, vi } from 'vitest';
import { fitPage } from '../viewport.ts';
import { serializeWork } from '../PlanoPersistence.ts';

/** fitPage es solo cámara: con un stub del viewport se comprueba la secuencia de escrituras y
 *  que la serialización del trabajo no cambia (saveWork delega en serializeWork). */
describe('fitPage: encuadre de la hoja', () => {
  const camara = (pageW = 2000, pageH = 1600) => ({
    pageW,
    pageH,
    cw: { clientWidth: 1000, clientHeight: 800 },
    zoom: 1,
    offX: 0,
    offY: 0,
    render: vi.fn(),
  });

  it('centra la hoja en el viewport con el margen del motor (20 x 36 px)', () => {
    const c = camara();
    fitPage(c);
    const s = Math.min((1000 - 20) / 2000, (800 - 36) / 1600);
    expect(c.zoom).toBeCloseTo(s, 9);
    expect(c.offX).toBeCloseTo((1000 - 2000 * s) / 2, 9);
    expect(c.offY).toBeCloseTo((800 - 1600 * s) / 2, 9);
    expect(c.render).toHaveBeenCalledTimes(1);
  });

  it('lámina sin medir: no escribe cámara ni renderiza', () => {
    const c = camara(0, 0);
    fitPage(c);
    expect(c).toMatchObject({ zoom: 1, offX: 0, offY: 0 });
    expect(c.render).not.toHaveBeenCalled();
  });

  it('canvas fuera del DOM: basta con medir el contenedor, sin ResizeObserver', () => {
    const c = camara(842, 595);
    c.cw = { clientWidth: 400, clientHeight: 300 };
    fitPage(c);
    expect(c.zoom).toBeGreaterThan(0);
    expect(c.render).toHaveBeenCalledTimes(1);
  });

  it('saveWork conserva el mismo contenido antes y después de encuadrar', () => {
    const c = camara();
    const trabajo = {
      scaleM: 0.5,
      definedScaleM: 0,
      activeNet: 'af',
      lineWidthScale: 1,
      ramales: [{ id: 'R1', pts: [[1, 2]] }],
      dims: [],
      textAnnots: [],
      bajantes: [],
      areas: [],
      nptLevels: [],
      crossFloorGhosts: [],
      guideLines: [],
    };
    const antes = JSON.stringify(serializeWork({ ...trabajo, pageW: c.pageW, pageH: c.pageH }));
    fitPage(c);
    const despues = JSON.stringify(serializeWork({ ...trabajo, pageW: c.pageW, pageH: c.pageH }));
    expect(despues).toBe(antes);
  });
});
