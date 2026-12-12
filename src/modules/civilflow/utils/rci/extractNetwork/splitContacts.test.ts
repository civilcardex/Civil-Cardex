/**
 * A-PIPE-1: recopilación de contactos de split del extractor RCI (Red Contra Incendio),
 * puro. Geometría base: anfitrión de (0,0) a (40,0) con L=40 m (1 px = 1 m a estos
 * efectos: tolContactoDe = 0,5), tips verticales cortos cuyas puntas caen sobre su
 * cuerpo en posiciones de arco (frac) conocidas.
 */
import { describe, expect, it } from 'vitest';
import { recopilarContactosSplit } from './splitContacts.ts';
import type { TrazoDib } from './types.ts';
import type { RawElement } from '../../drawingSyncTypes.ts';

/** Trazo sintético desde pts en px; el largo L se calcula de la misma polilínea (m). */
function trazoFake(
  id: string,
  pts: number[][],
  over: Partial<TrazoDib> = {},
  elExtra: Partial<RawElement> = {},
): TrazoDib {
  let L = 0;
  for (let i = 0; i < pts.length - 1; i++)
    L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return {
    id: `p1|${id}`,
    el: { id, net: 'rci', tipo: 'ramal', pts, totalL: L, ...elExtra },
    a: { x: pts[0][0], y: pts[0][1] },
    b: { x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] },
    L,
    roci: 1,
    rociTot: 1,
    acc: [],
    mat: '',
    dn: '',
    orden: 0,
    ...over,
  };
}

/** Resolvedor mínimo: el nombre digitado tal cual (las fixtures ya lo traen en mayúsculas). */
const nombrePropioDe = (el: RawElement, esIni: boolean): string =>
  String((esIni ? el.ini : el.fin) || '');

/** Anfitrión horizontal x∈[0,40] ya conectado (su extremo de conexión lo fija cada test en el mapa). */
function hostConectado(): TrazoDib {
  return trazoFake(
    'host',
    [
      [0, 0],
      [40, 0],
    ],
    { roci: 2, orden: 1 },
  );
}

describe('recopilarContactosSplit', () => {
  it('devuelve los contactos en orden de recorrido (tip, punta ini→fin, anfitrión), sin reordenar por frac', () => {
    const host = hostConectado();
    const v1 = trazoFake(
      'v1',
      [
        [10, 0],
        [30, 0],
      ],
      { orden: 2 },
      { ini: 'N1', fin: 'N1F' },
    );
    const v2 = trazoFake(
      'v2',
      [
        [20, 0],
        [20, -10],
      ],
      { orden: 3 },
      { ini: 'N2' },
    );
    const conexiones = new Map([[1, { pos: 40, punto: { x: 40, y: 0 } }]]);
    const hits = recopilarContactosSplit({ trazos: [host, v1, v2], conexiones, nombrePropioDe });
    expect(hits.map((h) => [h.tip.id, h.esIni, h.nombre])).toEqual([
      ['p1|v1', true, 'N1'],
      ['p1|v1', false, 'N1F'],
      ['p1|v2', true, 'N2'],
    ]);
    expect(hits.map((h) => h.frac)).toEqual([0.25, 0.75, 0.5]);
    expect(hits.every((h) => h.host === host)).toBe(true);
    expect(hits[0].punto).toEqual({ x: 10, y: 0 });
    expect(hits[1].punto).toEqual({ x: 30, y: 0 });
  });

  it('excluye punta sin nombre, anfitrión sin rociadores, anfitrión no conectado y punta lejana', () => {
    const host = hostConectado();
    const hostSinRoci = trazoFake(
      'hostSinRoci',
      [
        [0, 100],
        [40, 100],
      ],
      { roci: 0, orden: 2 },
    );
    const hostSuelto = trazoFake(
      'hostSuelto',
      [
        [0, 200],
        [40, 200],
      ],
      { roci: 2, orden: 3 },
    );
    const sinNombre = trazoFake(
      'sinNombre',
      [
        [10, 0],
        [10, -10],
      ],
      { orden: 4 },
    );
    const alSinRoci = trazoFake(
      'alSinRoci',
      [
        [10, 100],
        [10, 90],
      ],
      { orden: 5 },
      { ini: 'X1' },
    );
    const alSuelto = trazoFake(
      'alSuelto',
      [
        [10, 200],
        [10, 190],
      ],
      { orden: 6 },
      { ini: 'X2' },
    );
    const lejano = trazoFake(
      'lejano',
      [
        [10, 5],
        [10, -10],
      ],
      { orden: 7 },
      { ini: 'X3' },
    );
    const conexiones = new Map<number, { pos: number; punto: { x: number; y: number } }>([
      [1, { pos: 40, punto: { x: 40, y: 0 } }],
      [2, { pos: 40, punto: { x: 40, y: 100 } }],
    ]);
    const hits = recopilarContactosSplit({
      trazos: [host, hostSinRoci, hostSuelto, sinNombre, alSinRoci, alSuelto, lejano],
      conexiones,
      nombrePropioDe,
    });
    expect(hits).toEqual([]);
  });

  it('el apoyo en el extremo de CONEXIÓN del anfitrión no parte (ya es su nudo); el del extremo remoto sí define contacto', () => {
    const tipRemoto = (orden: number) =>
      trazoFake(
        'tipExtremo',
        [
          [0, 0],
          [0, -10],
        ],
        { orden },
        { ini: 'EXT' },
      );
    const tipConexion = (orden: number) =>
      trazoFake(
        'tipConexion',
        [
          [40, 0],
          [40, -10],
        ],
        { orden },
        { ini: 'CON' },
      );

    /* Conexión del anfitrión en b (40,0): apoyarse en b no parte; apoyarse en a (remoto) sí. */
    const hostB = hostConectado();
    const conB = new Map([[1, { pos: 40, punto: { x: 40, y: 0 } }]]);
    const hitsB = recopilarContactosSplit({
      trazos: [hostB, tipRemoto(2), tipConexion(3)],
      conexiones: conB,
      nombrePropioDe,
    });
    expect(hitsB.map((h) => [h.nombre, h.frac])).toEqual([['EXT', 0]]);

    /* Conexión del anfitrión en a (0,0): al revés — b es el remoto y sí define contacto. */
    const hostA = hostConectado();
    const conA = new Map([[1, { pos: 0, punto: { x: 0, y: 0 } }]]);
    const hitsA = recopilarContactosSplit({
      trazos: [hostA, tipRemoto(2), tipConexion(3)],
      conexiones: conA,
      nombrePropioDe,
    });
    expect(hitsA.map((h) => [h.nombre, h.frac])).toEqual([['CON', 1]]);
  });

  it('no genera claves ni muta conexiones o trazos, y es determinista en dos llamadas', () => {
    const host = hostConectado();
    const v1 = trazoFake(
      'v1',
      [
        [10, 0],
        [10, -10],
      ],
      { orden: 2 },
      { ini: 'N1' },
    );
    const trazos = [host, v1];
    const conexiones = new Map([[1, { pos: 40, punto: { x: 40, y: 0 } }]]);
    const conexionesAntes = JSON.stringify([...conexiones.entries()]);
    const trazosAntes = JSON.stringify(trazos.map((t) => [t.id, t.roci, t.L]));
    const args = { trazos, conexiones, nombrePropioDe };
    const hits1 = recopilarContactosSplit(args);
    const hits2 = recopilarContactosSplit(args);
    expect(hits1).toHaveLength(1);
    expect(Object.keys(hits1[0]).sort()).toEqual([
      'esIni',
      'frac',
      'host',
      'nombre',
      'punto',
      'tip',
    ]);
    expect(hits2.map((h) => [h.nombre, h.frac])).toEqual(hits1.map((h) => [h.nombre, h.frac]));
    expect(JSON.stringify([...conexiones.entries()])).toBe(conexionesAntes);
    expect(JSON.stringify(trazos.map((t) => [t.id, t.roci, t.L]))).toBe(trazosAntes);
  });
});
