import { describe, it, expect } from 'vitest';
import { autoDetectRamalConnections } from '../PlanoEngineNetwork.ts';
import type { IPlanoEngineCore, PlanoRamal, PlanoBajante } from '../PlanoState.ts';

/**
 * Paridad del índice local de autoDetectRamalConnections con el barrido completo: el más
 * cercano gana y, en empate exacto, el PRIMERO de la lista del motor.
 * Ej: dos bajantes a 0.3 del extremo → se queda el que aparece primero.
 */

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
  return {
    ramales,
    bajantes,
    nivelActual: { label: 'P1', n: 1, npt: 0 },
  } as unknown as IPlanoEngineCore;
}

describe('autoDetectRamalConnections (índice local)', () => {
  it('gana el bajante MÁS cercano aunque venga después en la lista', () => {
    const r = makeRamal('RS1', [
      [100, 0],
      [0, 0],
    ]);
    const lejos = makeBajante('BAN1', 0.4, 0);
    const cerca = makeBajante('BAN2', 0.1, 0);
    autoDetectRamalConnections(makeEngine([r], [lejos, cerca]));
    expect(r.fin).toBe('BAN2');
  });

  it('en empate exacto gana el PRIMERO de la lista de bajantes', () => {
    const r = makeRamal('RS1', [
      [100, 0],
      [0, 0],
    ]);
    const a = makeBajante('BAN1', 0.3, 0);
    const b = makeBajante('BAN2', -0.3, 0);
    autoDetectRamalConnections(makeEngine([r], [a, b]));
    expect(r.fin).toBe('BAN1');
    // Mismo par al revés: el orden del motor manda (paridad con el barrido completo).
    const r2 = makeRamal('RS2', [
      [100, 0],
      [0, 0],
    ]);
    autoDetectRamalConnections(makeEngine([r2], [b, a]));
    expect(r2.fin).toBe('BAN2');
  });

  it('en empate de vértices gana el primer ramal de la lista', () => {
    const r = makeRamal('RS1', [
      [100, 0],
      [0, 0],
    ]);
    const a = makeRamal('RS2', [
      [0, 0],
      [0, 10],
    ]);
    const b = makeRamal('RS3', [
      [0, 0],
      [-10, 0],
    ]);
    autoDetectRamalConnections(makeEngine([r, a, b], []));
    expect(r.fin).toBe('RS2');
    const r2 = makeRamal('RS4', [
      [100, 0],
      [0, 0],
    ]);
    autoDetectRamalConnections(makeEngine([r2, b, a], []));
    expect(r2.fin).toBe('RS3');
  });

  it('nodo ya definido en el punto: el extremo nuevo ADOPTA ese nombre (A y B)', () => {
    /* RRCI7 trae ini='A' (arriba) y fin='B' (abajo) digitados. Los ramales nuevos que
     * terminan en esos mismos puntos deben tomar A/B en sus extremos, no la etiqueta
     * del vecino (orig. usuario: «si A ya estaba definido y se crean los dos ramales
     * de la imagen deben asignarse A y B»). */
    const carrier = makeRamal(
      'RRCI7',
      [
        [100, 0],
        [100, 50],
      ],
      'B',
      'A',
    );
    const arriba = makeRamal('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    const abajo = makeRamal('RRCI8', [
      [100, 50],
      [200, 50],
    ]);
    const otraRed = makeRamal('RAF1', [
      [0, 0],
      [100, 0],
    ]);
    otraRed.net = 'af';
    autoDetectRamalConnections(makeEngine([carrier, arriba, abajo, otraRed], []));
    expect(arriba.fin).toBe('A');
    expect(abajo.ini).toBe('B');
    expect(carrier.ini).toBe('A');
    expect(carrier.fin).toBe('B');
    expect(otraRed.fin).not.toBe('A');
  });

  it('borrar el ramal portador NO borra el nombre de nodo adoptado por los demás', () => {
    /* Orig. usuario: el nombre definido en un punto compartido queda en TODOS los
     * ramales que lo adoptaron; borrar el que lo traía primero no debe perderlo. */
    const carrier = makeRamal(
      'RRCI7',
      [
        [100, 0],
        [100, 50],
      ],
      'B',
      'A',
    );
    const nuevo = makeRamal('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    const eng = makeEngine([carrier, nuevo], []);
    autoDetectRamalConnections(eng);
    expect(nuevo.fin).toBe('A');
    eng.ramales.splice(eng.ramales.indexOf(carrier), 1);
    autoDetectRamalConnections(eng);
    expect(nuevo.fin).toBe('A');
  });

  it('etiqueta automática de vecino NO cuenta como definición: se resuelve por el ramal', () => {
    const carrier = makeRamal('RRCI7', [
      [100, 0],
      [100, 50],
    ]);
    const auto = makeRamal('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    auto.fin = 'RRCI7'; // lo que escribió una detección anterior (etiqueta, no nombre propio)
    const nuevo = makeRamal('RRCI9', [
      [100, 0],
      [200, 0],
    ]);
    autoDetectRamalConnections(makeEngine([carrier, auto, nuevo], []));
    /* Sin nombre propio en el punto, el extremo nuevo cae a la etiqueta del vecino,
     * igual que siempre. */
    expect(nuevo.ini).toBe('RRCI7');
  });

  it('un bajante desplazado entre pisos se detecta en su posición visible', () => {
    const r = makeRamal('RS1', [
      [100, 0],
      [40, 30],
    ]);
    const ban = makeBajante('BAN1', 0, 0);
    ban.desplazamientos = { P1: { dx: 40, dy: 30 } };
    autoDetectRamalConnections(makeEngine([r], [ban]));
    expect(r.fin).toBe('BAN1');
  });
});
