import { describe, it, expect } from 'vitest';
import {
  cursorCss,
  decidirMouseDown,
  factorDesdeMedicion,
  offsetTrasArrastrar,
  previewPorEje,
  zoomAnclado,
  type MouseDownGestureInput,
} from '../usePlanCalibrationGesture.ts';

// Decisiones puras del gesto de calibración: precedencia del clic, factor por eje,
// bloqueos de la vista previa, arrastre y zoom anclado a la rueda.

const base: MouseDownGestureInput = {
  button: 0,
  shiftKey: false,
  loading: false,
  imgLoaded: true,
  modoOrigen: false,
  modoCalX: false,
  modoCalY: false,
  calStart: null,
  lenX: '2.54',
  lenY: '2.54',
  cursor: { x: 50, y: 60 },
  puntoPlano: { x: 500, y: 600 },
  offset: { x: 10, y: 20 },
};

describe('decidirMouseDown', () => {
  it('cargando o sin imagen cargada ignora el clic', () => {
    expect(decidirMouseDown({ ...base, loading: true })).toEqual({ tipo: 'ignorar' });
    expect(decidirMouseDown({ ...base, imgLoaded: false })).toEqual({ tipo: 'ignorar' });
  });

  it('botón derecho (o cualquier !=0/1) ignora', () => {
    expect(decidirMouseDown({ ...base, button: 2 })).toEqual({ tipo: 'ignorar' });
    expect(decidirMouseDown({ ...base, button: 3 })).toEqual({ tipo: 'ignorar' });
  });

  it('Shift+clic izquierdo y botón central desplazan (pan)', () => {
    const esperado = { tipo: 'pan', inicioArraste: { x: 50, y: 60, ox: 10, oy: 20 } };
    expect(decidirMouseDown({ ...base, shiftKey: true })).toEqual(esperado);
    expect(decidirMouseDown({ ...base, button: 1 })).toEqual(esperado);
    // Central/Shift gana aunque haya modo origen o medición activos.
    expect(decidirMouseDown({ ...base, button: 1, modoOrigen: true, modoCalX: true })).toEqual(
      esperado,
    );
  });

  it('sin modo activo desplaza desde la posición de pantalla', () => {
    expect(decidirMouseDown(base)).toEqual({
      tipo: 'pan',
      inicioArraste: { x: 50, y: 60, ox: 10, oy: 20 },
    });
  });

  it('modo origen fija el punto en coordenadas de plano', () => {
    expect(decidirMouseDown({ ...base, modoOrigen: true })).toEqual({
      tipo: 'fijar-origen',
      origen: { x_px: 500, y_px: 600 },
    });
  });

  it('primer clic de medición inicia; segundo a <5 px cancela', () => {
    expect(decidirMouseDown({ ...base, modoCalX: true })).toEqual({
      tipo: 'iniciar-medicion',
      inicio: { x_px: 500, y_px: 600 },
    });
    const calStart = { x_px: 500, y_px: 600 };
    expect(
      decidirMouseDown({
        ...base,
        modoCalX: true,
        calStart,
        puntoPlano: { x: 503, y: 600 },
      }),
    ).toEqual({ tipo: 'cancelar-medicion' });
    expect(
      decidirMouseDown({
        ...base,
        modoCalY: true,
        calStart,
        puntoPlano: { x: 500, y: 604 },
      }),
    ).toEqual({ tipo: 'cancelar-medicion' });
  });

  it('factor X: longitud real entre los cm medidos en pantalla', () => {
    const decision = decidirMouseDown({
      ...base,
      modoCalX: true,
      calStart: { x_px: 0, y_px: 0 },
      puntoPlano: { x: 96, y: 0 },
      lenX: '2.54',
    });
    expect(decision).toEqual({ tipo: 'factor-x', factor: 1 });
    // Con otra longitud: 1.27 m en 96 px -> 0.5.
    expect(
      decidirMouseDown({
        ...base,
        modoCalX: true,
        calStart: { x_px: 0, y_px: 0 },
        puntoPlano: { x: 96, y: 0 },
        lenX: '1.27',
      }),
    ).toEqual({ tipo: 'factor-x', factor: 0.5 });
  });

  it('factor Y: solo cuenta el desplazamiento vertical', () => {
    const decision = decidirMouseDown({
      ...base,
      modoCalY: true,
      calStart: { x_px: 10, y_px: 0 },
      puntoPlano: { x: 999, y: 96 },
      lenY: '2.54',
    });
    expect(decision).toEqual({ tipo: 'factor-y', factor: 1 });
  });
});

describe('factorDesdeMedicion', () => {
  it('convierte px a cm (96 dpi) y divide la longitud real', () => {
    expect(factorDesdeMedicion('2.54', 96)).toBe(1);
    expect(factorDesdeMedicion(2.54, 96)).toBe(1);
    expect(factorDesdeMedicion('0.9', 90)).toBeCloseTo(0.9 / ((90 / 96) * 2.54));
    expect(factorDesdeMedicion('abc', 96)).toBeNaN();
  });
});

describe('previewPorEje / offsetTrasArrastrar / cursorCss', () => {
  it('la vista previa queda bloqueada al eje en curso', () => {
    const calStart = { x_px: 10, y_px: 20 };
    expect(previewPorEje({ x: 30, y: 99 }, calStart, true, false)).toEqual({ x: 30, y: 20 });
    expect(previewPorEje({ x: 30, y: 99 }, calStart, false, true)).toEqual({ x: 10, y: 99 });
    expect(previewPorEje({ x: 30, y: 99 }, calStart, false, false)).toBeNull();
    expect(previewPorEje({ x: 30, y: 99 }, null, true, false)).toBeNull();
  });

  it('el arrastre suma al offset de partida lo movido por el cursor', () => {
    expect(offsetTrasArrastrar({ x: 5, y: 5, ox: 100, oy: 50 }, { x: 15, y: -5 })).toEqual({
      x: 110,
      y: 40,
    });
  });

  it('cursor: cruz en modos, mano cerrada arrastrando, abierta en reposo', () => {
    const reposo = { modoOrigen: false, modoCalX: false, modoCalY: false, panning: false };
    expect(cursorCss(reposo)).toBe('grab');
    expect(cursorCss({ ...reposo, panning: true })).toBe('grabbing');
    expect(cursorCss({ ...reposo, modoOrigen: true })).toBe('crosshair');
    expect(cursorCss({ ...reposo, modoCalX: true, panning: true })).toBe('crosshair');
    expect(cursorCss({ ...reposo, modoCalY: true })).toBe('crosshair');
  });
});

describe('zoomAnclado', () => {
  it('acota el zoom entre 0.05 y 8', () => {
    expect(zoomAnclado(8, { x: 0, y: 0 }, { x: 100, y: 100 }, -120).zoom).toBe(8);
    expect(zoomAnclado(7.95, { x: 0, y: 0 }, { x: 100, y: 100 }, -120).zoom).toBe(8);
    expect(zoomAnclado(0.05, { x: 0, y: 0 }, { x: 100, y: 100 }, 120).zoom).toBe(0.05);
    expect(zoomAnclado(0.1, { x: 0, y: 0 }, { x: 100, y: 100 }, 120).zoom).toBeCloseTo(0.05);
  });

  it('paso ±0.1 según la rueda y ancla el punto bajo el cursor', () => {
    // Rueda adentro (deltaY<0): zoom 1 -> 1.1; el punto (100,100) queda fijo.
    const dentro = zoomAnclado(1, { x: 0, y: 0 }, { x: 100, y: 100 }, -100);
    expect(dentro.zoom).toBeCloseTo(1.1);
    expect(dentro.offset.x).toBeCloseTo(-10);
    expect(dentro.offset.y).toBeCloseTo(-10);
    // Rueda afuera (deltaY>0): zoom 1 -> 0.9.
    const fuera = zoomAnclado(1, { x: 0, y: 0 }, { x: 100, y: 100 }, 100);
    expect(fuera.zoom).toBeCloseTo(0.9);
    expect(fuera.offset.x).toBeCloseTo(10);
    // Con offset previo el ancla sigue siendo el punto bajo el cursor.
    const conOffset = zoomAnclado(2, { x: 50, y: 50 }, { x: 150, y: 150 }, -100);
    expect(conOffset.zoom).toBeCloseTo(2.1);
    expect(conOffset.offset.x).toBeCloseTo(150 - 100 * (2.1 / 2));
  });
});
