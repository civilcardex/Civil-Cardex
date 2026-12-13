import { describe, it, expect } from 'vitest';
import {
  resolverObjetivoMidAcc,
  resolverPolaridadCuerpoMidAcc,
  prepararCambioMidAcc,
} from '../midAccessoryChange.ts';

const HIT = { segmentIdx: 0, x: 50, y: 0 };

describe('resolverObjetivoMidAcc', () => {
  it('clic exacto en una punta marca clicEnExtremo (<0,5 px)', () => {
    const r = resolverObjetivoMidAcc({
      element: {
        pts: [
          [0, 0],
          [100, 0],
        ],
      },
      hit: { segmentIdx: 0, x: 0, y: 0 },
    });
    expect(r.clicEnExtremo).toBe(true);
    const lejos = resolverObjetivoMidAcc({
      element: {
        pts: [
          [0, 0],
          [100, 0],
        ],
      },
      hit: { segmentIdx: 0, x: 3, y: 0 },
    });
    expect(lejos.clicEnExtremo).toBe(false);
  });

  it('prioridad inicio sobre fin a menos de 12 px de ambas puntas', () => {
    const r = resolverObjetivoMidAcc({
      element: {
        pts: [
          [0, 0],
          [10, 0],
        ],
        accesorioInicio: 'tee',
        accesorioFin: 'yee',
      },
      hit: { segmentIdx: 0, x: 5, y: 0 },
    });
    expect(r.enInicio).toBe(true);
    expect(r.enFin).toBe(false);
    expect(r.campoExtremo).toBe('accesorioInicio');
    expect(r.valExistente).toBe('tee');
  });

  it('fin a menos de 12 px sin vértice accMed cercano resuelve el extremo fin', () => {
    const r = resolverObjetivoMidAcc({
      element: {
        pts: [
          [0, 0],
          [100, 0],
        ],
        accesorioFin: 'rociadorNF#2',
      },
      hit: { segmentIdx: 0, x: 95, y: 0 },
    });
    expect(r.campoExtremo).toBe('accesorioFin');
    expect(r.currentVal).toBe('rociador');
  });

  it('vértice accMed a menos de 12 px manda sobre los extremos y limpia NF y consecutivo', () => {
    const r = resolverObjetivoMidAcc({
      element: {
        pts: [
          [0, 0],
          [50, 0],
          [100, 0],
        ],
        accMed: { accMed1: 'rociadorMontanteNF#5' },
        accesorioInicio: 'tee',
      },
      hit: { segmentIdx: 0, x: 52, y: 0 },
    });
    expect(r.existingKey).toBe('accMed1');
    expect(r.campoExtremo).toBeNull();
    expect(r.valExistente).toBe('rociadorMontanteNF#5');
    expect(r.currentVal).toBe('rociadorMontante');
  });

  it('sin pts no hay extremo ni clicEnExtremo', () => {
    const r = resolverObjetivoMidAcc({ element: {}, hit: HIT });
    expect(r).toMatchObject({
      clicEnExtremo: false,
      existingKey: null,
      campoExtremo: null,
      valExistente: '',
      currentVal: '',
    });
  });
});

describe('prepararCambioMidAcc', () => {
  const base = {
    hit: HIT,
    accId: 'tee',
    accEscrito: 'tee',
    existingKey: null,
    campoExtremo: null,
    currentVal: '',
  } as const;

  it('extremo: escribe solo el campo de la punta resuelta', () => {
    const r = prepararCambioMidAcc({
      ...base,
      fresh: {
        pts: [
          [0, 0],
          [100, 0],
        ],
      },
      campoExtremo: 'accesorioFin',
      accId: 'rociador',
      accEscrito: 'rociadorNF',
      currentVal: '',
    });
    expect(r.kind).toBe('extremo');
    if (r.kind !== 'extremo') throw new Error('debía ser extremo');
    expect(r.updates).toEqual({ accesorioFin: 'rociadorNF' });
    expect(r.teeDelta).toEqual({ cambio: true, restaTeeLado: false, sumaTeeLado: false });
  });

  it('existente: sustituir conserva y quitar ("") borra la clave accMed', () => {
    const fresh = {
      pts: [
        [0, 0],
        [100, 0],
      ],
      accMed: { accMed1: 'tee', accMed0: 'yee' },
    };
    const sub = prepararCambioMidAcc({
      ...base,
      fresh,
      existingKey: 'accMed1',
      accEscrito: 'codo45',
      currentVal: 'tee',
    });
    if (sub.kind !== 'existente') throw new Error('debía ser existente');
    expect(sub.accMed).toEqual({ accMed1: 'codo45', accMed0: 'yee' });

    const del = prepararCambioMidAcc({
      ...base,
      fresh,
      existingKey: 'accMed1',
      accId: '',
      accEscrito: '',
      currentVal: 'tee',
    });
    if (del.kind !== 'existente') throw new Error('debía ser existente');
    expect(del.accMed).toEqual({ accMed0: 'yee' });
    // fresh no se muta
    expect(fresh.accMed).toEqual({ accMed1: 'tee', accMed0: 'yee' });
  });

  it('insertar desplaza los accMed con índice >= newIdx un índice hacia arriba', () => {
    const r = prepararCambioMidAcc({
      ...base,
      hit: { segmentIdx: 1, x: 50, y: 0 },
      fresh: {
        pts: [
          [0, 0],
          [100, 0],
          [200, 0],
        ],
        accMed: { accMed0: 'a', accMed2: 'b', accMed3: 'c', otra: 'ignorada' },
      },
    });
    if (r.kind !== 'insertar') throw new Error('debía ser insertar');
    expect(r.pts).toEqual([
      [0, 0],
      [100, 0],
      [50, 0],
      [200, 0],
    ]);
    expect(r.accMed).toEqual({ accMed0: 'a', accMed3: 'b', accMed4: 'c', accMed2: 'tee' });
  });

  it('sin-cambio cuando no hay extremo, ni vértice, ni accesorio elegido', () => {
    const r = prepararCambioMidAcc({
      ...base,
      fresh: {
        pts: [
          [0, 0],
          [100, 0],
        ],
      },
      accId: '',
      accEscrito: '',
      currentVal: 'teeTapon',
    });
    expect(r.kind).toBe('sin-cambio');
    expect(r.teeDelta).toEqual({ cambio: true, restaTeeLado: true, sumaTeeLado: false });
  });

  it('teeDelta: resta la saliente ligada y suma la entrante ligada, por separado', () => {
    const fresh = {
      pts: [
        [0, 0],
        [100, 0],
      ],
    };
    const a = prepararCambioMidAcc({
      ...base,
      fresh,
      currentVal: 'tee',
      accId: 'teeLlaveTerminal',
      accEscrito: 'teeLlaveTerminal',
    });
    expect(a.teeDelta).toEqual({ cambio: true, restaTeeLado: false, sumaTeeLado: true });
    const b = prepararCambioMidAcc({
      ...base,
      fresh,
      currentVal: 'teeTapon',
      accId: 'teeLlaveTerminal',
      accEscrito: 'teeLlaveTerminal',
    });
    expect(b.teeDelta).toEqual({ cambio: true, restaTeeLado: true, sumaTeeLado: true });
    const c = prepararCambioMidAcc({ ...base, fresh, currentVal: 'tee', accId: 'tee' });
    expect(c.teeDelta).toEqual({ cambio: false, restaTeeLado: false, sumaTeeLado: false });
  });
});

describe('resolverPolaridadCuerpoMidAcc (defensiva)', () => {
  it('sube/baja en el cuerpo sin tee se rechaza; con tee de ventilación pasa', () => {
    expect(
      resolverPolaridadCuerpoMidAcc({ accId: 'codoSube', isVentTee: false, polarityOk: false }),
    ).toMatchObject({ ok: false, titulo: 'Polaridad de codo incorrecta' });
    expect(
      resolverPolaridadCuerpoMidAcc({ accId: 'codoSube', isVentTee: true, polarityOk: false }),
    ).toEqual({ ok: true });
    expect(
      resolverPolaridadCuerpoMidAcc({ accId: 'tee', isVentTee: false, polarityOk: false }),
    ).toEqual({ ok: true });
  });
});
