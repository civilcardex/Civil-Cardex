import { describe, it, expect } from 'vitest';
import { PlanoHistory } from '../PlanoHistory.ts';
import { autoDetectRamalConnections } from '../PlanoEngineNetwork.ts';
import type { IPlanoEngineCore, PlanoRamal, PlanoBajante } from '../PlanoState.ts';

// Regresión H-01 (auditoría 2026-12-04): el marcador de "esto lo escribió la detección" vive
// por identidad de objeto. Deshacer repone clones sin marcador, así que la conexión automática
// quedaba congelada como si el usuario la hubiera digitado: mover la punta ya no la limpiaba
// y el dato falso se guardaba. restoreSnapshot debe re-detectar sobre la geometría restaurada.

function makeRamal(id: string, pts: number[][], fin = '', ini = ''): PlanoRamal {
  return {
    id,
    net: 'san',
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 0,
    label: id,
    ini,
    fin,
    piso: '',
    dz: '',
    uc: 0,
    labelX: 0,
    labelY: 0,
    labelAngle: 0,
    material: '',
    diametro: '',
    pendiente: 0,
    bloqueado: false,
  } as PlanoRamal;
}

function makeBajante(id: string, x: number, y: number): PlanoBajante {
  return {
    id,
    code: id,
    net: 'san',
    tipo: 'bajante',
    x,
    y,
    recibeDeIds: [],
    alimentaIds: [],
  } as unknown as PlanoBajante;
}

function makeEngine(ramales: PlanoRamal[], bajantes: PlanoBajante[]): IPlanoEngineCore {
  const engine: Partial<IPlanoEngineCore> = {
    ramales,
    bajantes,
    areas: [],
    dims: [],
    textAnnots: [],
    guideLines: [],
    crossFloorGhosts: [],
    activeRamal: null,
    activeArea: null,
    selId: null,
    nivelActual: { label: 'P1', n: 1, npt: 0 },
    _netCounts: {},
    _emitSelect: () => {},
    render: () => {},
    _onDirtyCb: null,
  };
  return engine as IPlanoEngineCore;
}

describe('autoAsignado tras deshacer', () => {
  it('deshacer reconstruye la marca: mover la punta limpia la conexión automática', () => {
    const ban = makeBajante('BAN1', 0, 0);
    const r = makeRamal('RS1', [
      [100, 0],
      [0, 0],
    ]);
    const eng = makeEngine([r], [ban]);
    autoDetectRamalConnections(eng);
    expect(r.fin).toBe('BAN1');

    const h = new PlanoHistory(eng);
    h.saveSnapshot();

    // Edición: la punta deja de tocar el bajante y la detección limpia el valor automático.
    r.pts = [
      [100, 0],
      [80, 0],
    ];
    autoDetectRamalConnections(eng);
    expect(r.fin).toBe('');
    h.saveSnapshot();

    // Deshacer repone CLONES con fin='BAN1': la marca debe reconstruirse contra la geometría.
    h.undoLast();
    const restaurado = eng.ramales[0] as PlanoRamal;
    expect(restaurado).not.toBe(r);
    expect(restaurado.fin).toBe('BAN1');

    restaurado.pts = [
      [100, 0],
      [80, 0],
    ];
    autoDetectRamalConnections(eng);
    expect(restaurado.fin).toBe('');
  });

  it('un valor digitado por el usuario sobrevive al deshacer y a mover la punta', () => {
    const ban = makeBajante('BAN1', 0, 0);
    const r = makeRamal('RS1', [
      [100, 0],
      [0, 0],
    ]);
    const eng = makeEngine([r], [ban]);
    autoDetectRamalConnections(eng);

    const h = new PlanoHistory(eng);
    r.fin = 'MI-TEXTO'; // el usuario lo escribe en Datos del tramo
    h.saveSnapshot();
    r.pts = [
      [100, 0],
      [80, 0],
    ];
    autoDetectRamalConnections(eng);
    h.saveSnapshot();

    h.undoLast();
    const restaurado = eng.ramales[0] as PlanoRamal;
    expect(restaurado.fin).toBe('MI-TEXTO');
    restaurado.pts = [
      [100, 0],
      [80, 0],
    ];
    autoDetectRamalConnections(eng);
    expect(restaurado.fin).toBe('MI-TEXTO');
  });
});
