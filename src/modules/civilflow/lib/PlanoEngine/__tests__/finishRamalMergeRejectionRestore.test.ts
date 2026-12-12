import { describe, expect, it } from 'vitest';
import {
  tryMergeExtensionPorExtremo,
  mergeExtensionPorExtremoConFallback,
} from '../finishRamalMergeExtreme';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

/** Ramal mínimo con los pts del caso (net san, Sanitaria, por defecto; los casos rci reasignan net). */
function ramal(id: string, pts: number[][], over: Partial<PlanoRamal> = {}): PlanoRamal {
  return { id, net: 'san', tipo: 'ramal', pts, ...over } as PlanoRamal;
}

/** Motor mínimo con el trazo activo entrante ya cargado; pxToM divide px/100, así una pasada de 12 px vale 0,12 m en los casos de tolerancia. */
function motor(ramales: PlanoRamal[], incoming: number[][]) {
  const eng = {
    ramales,
    bajantes: [],
    activeRamal: { pts: incoming, net: 'san', tipo: 'ramal', padre: null, totalL: 0 },
    _ramalDefaults: { diametro: '' },
    _emitSelect: () => {},
    _emitStatus: () => {},
    _markDirty: () => {},
    triggerAlert: () => {},
    render: () => {},
    pxToM: (n: number) => n / 100,
  };
  return eng as unknown as IPlanoEngineCore;
}

describe('finishRamalMergeExtremo: rechazo con restauración', () => {
  it('extremo sobre un bajante: NO mergea (laterales separados del Y doble)', () => {
    const existente = ramal('RS1', [
      [0, 0],
      [100, 0],
    ]);
    const eng = motor(
      [existente],
      [
        [100, 0],
        [140, 0],
      ],
    );
    (eng as unknown as { bajantes: unknown[] }).bajantes = [
      { id: 'BAN1', code: 'BAN1', x: 100, y: 0 },
    ];
    const ok = tryMergeExtensionPorExtremo(eng);
    expect(ok).toBe(false);
    expect(existente.pts).toEqual([
      [0, 0],
      [100, 0],
    ]);
  });

  it('trazo con id (edición de existente) no entra al merge', () => {
    const existente = ramal('RS1', [
      [0, 0],
      [100, 0],
    ]);
    const eng = motor(
      [existente],
      [
        [100, 0],
        [140, 0],
      ],
    );
    (eng.activeRamal as { id?: string }).id = 'RS9';
    const ok = tryMergeExtensionPorExtremo(eng);
    expect(ok).toBe(false);
  });

  it('excepción dentro del merge cae al fallback (false, sin lanzar)', () => {
    const eng = motor(
      [
        ramal('RS1', [
          [0, 0],
          [100, 0],
        ]),
      ],
      [
        [100, 0],
        [140, 0],
      ],
    );
    // ramales sin pts rompe el camino interno — el catch del wrapper lo absorbe.
    (eng as unknown as { ramales: unknown[] }).ramales = [{}];
    expect(() => mergeExtensionPorExtremoConFallback(eng)).not.toThrow();
  });

  it('san con quiebre inválido: la reversión restaura también los extremos transferidos', () => {
    const host = ramal(
      'RS1',
      [
        [0, 0],
        [100, 0],
      ],
      {
        accesorioFin: 'anfitrionFin',
        diametroFin: '2"',
      },
    );
    const eng = motor(
      [host],
      [
        [100, 0],
        [140, 80],
      ],
    );
    Object.assign(eng.activeRamal as object, {
      accesorioFin: 'rociador',
      diametroFin: '3/4"',
    });
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(false);
    expect(host.pts).toEqual([
      [0, 0],
      [100, 0],
    ]);
    expect(host.accesorioFin).toBe('anfitrionFin');
    expect(host.diametroFin).toBe('2"');
  });

  it('rechazo por ángulo: el estado completo del anfitrión queda idéntico (sin cambios parciales)', () => {
    const host = ramal(
      'RS1',
      [
        [0, 0],
        [100, 0],
      ],
      {
        totalL: 1,
        accMed: { accMed0: 'preAcc' },
        accesorioInicio: 'anfitrionIni',
        accesorioFin: 'anfitrionFin',
        diametroInicio: '1"',
        diametroFin: '2"',
        sifonLabelIni: [1, 2],
        sifonLabelFin: [5, 6],
        extremosEtiquetas: { ini: [3, 4], fin: [7, 8] },
        diametro: '2"',
        labelX: 11,
        labelY: 22,
        labelAngle: 33,
      },
    );
    const antes = { ...host };
    const eng = motor(
      [host],
      [
        [100, 0],
        [140, 80],
      ],
    );
    Object.assign(eng.activeRamal as object, {
      accesorioFin: 'rociador',
      diametroFin: '3/4"',
    });
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(false);
    expect({ ...host }).toEqual(antes);
    expect(eng.ramales).toHaveLength(1);
  });

  it('idempotencia: repetir la fusión por el entrypoint no duplica puntos ni ramales', () => {
    const host = ramal('RS1', [
      [0, 0],
      [100, 0],
    ]);
    const eng = motor(
      [host],
      [
        [100, 0],
        [140, 0],
      ],
    );
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(false);
    expect(eng.ramales).toHaveLength(1);
    expect(host.pts).toEqual([
      [0, 0],
      [100, 0],
      [140, 0],
    ]);
  });
});
