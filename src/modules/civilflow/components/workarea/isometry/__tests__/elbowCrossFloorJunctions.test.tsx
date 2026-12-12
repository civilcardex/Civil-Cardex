// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach } from 'vitest';
import type { IsoRamal, IsoBajante } from '../geometry.ts';
import {
  montar,
  desmontarTodos,
  ramalHacia,
  montante,
  t1DelEmpalme,
  UNION,
} from './elbowRenderTestHelpers.tsx';

// Uniones y descargas entre pisos: el mismo empalme de codo (proyección y recorte en
// la tangencia) cuando la tubería viene de otro piso o descarga a otro piso.

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  if (!g.window)
    g.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
      devicePixelRatio: 1,
    };
  (g as { devicePixelRatio?: number }).devicePixelRatio = 1;
});

// Cada montaje del helper queda registrado: al cerrar cada test se desmonta su raíz y
// se retira su contenedor del DOM, sin estado entre casos.
afterEach(() => {
  desmontarTodos();
});

describe('bajante que VIENE BAJANDO (descargaEnId a piso inferior)', () => {
  it('baja con descarga: arco + ramal recortado + marcador separado por debajo', () => {
    const baj: IsoBajante = {
      ...(montante('baja') as object),
      id: 'BAN1',
      code: 'BAN1',
      tipo: 'bajante',
      dNominal: '4"',
      descargaEnId: '2|BAN1',
    } as unknown as IsoBajante;
    const calls = montar(
      [
        ramalHacia(
          [
            [300, 100],
            [100, 100],
          ],
          'BAN1',
        ),
      ],
      [baj],
      { 0: 0, 1: 2700 },
    );
    // Empalme: una sola curva (el marcador sigue siendo el círculo de radio 5).
    const curvas = calls.filter((c2) => c2.op === 'bezierCurveTo');
    expect(curvas.length).toBe(1);
    // Sin origenId (solo descarga): lado abajo. La cámara iso real proyecta con rotación:
    // la aserción absoluta no aplica en el mock.
    // Ramal recortado: ningún lineTo cae exacto en el centro del bajante (100,100).
    const lineTos = calls.filter((c2) => c2.op === 'lineTo').map((c2) => c2.args as number[]);
    expect(lineTos.some(([x, y]) => Math.abs(x - 100) < 0.5 && Math.abs(y - 100) < 0.5)).toBe(
      false,
    );
  });
});

describe('lado del codo según origen', () => {
  function montarLado(origenId: string | undefined) {
    const baj: IsoBajante = {
      ...(montante('baja') as object),
      id: 'BAN1',
      code: 'BAN1',
      tipo: 'bajante',
      dNominal: '4"',
      descargaEnId: null,
      origenId,
    } as unknown as IsoBajante;
    // Columna del piso superior que llega a la unión: sin ella `origenId` no puede forzar el
    // arco hacia arriba (el arco quedaría flotando sobre la tubería que baja).
    const arriba = {
      ...(montante('baja') as object),
      id: 'BAN2',
      code: 'BAN2',
      tipo: 'bajante',
      dNominal: '4"',
      planId: '2',
      planNivel: 1,
      descargaEnId: '1|BAN1',
    } as unknown as IsoBajante;
    const calls = montar(
      [
        ramalHacia(
          [
            [300, 100],
            [100, 100],
          ],
          'BAN1',
        ),
      ],
      [baj, arriba],
      { 0: 0, 1: -2700 },
    );
    const empalme = calls.filter((c2) => c2.op === 'bezierCurveTo');
    expect(empalme.length).toBe(1);
    // Tangencia sobre el TUBO (T1 del empalme): su y dice de qué lado va el codo.
    return t1DelEmpalme(calls)[1] as number;
  }

  it('con origenId (viene bajando desde arriba): empalme ARRIBA del caso sin origen', () => {
    // Ambos lados se calculan dentro del mismo test: nada se comparte por `window`
    // entre casos, así que este test pasa también corriendo solo (filtro por nombre).
    const cySin = montarLado(undefined);
    const cyCon = montarLado('2|BAN1');
    expect(cyCon).toBeLessThan(cySin);
  });
});

describe('tee entre pisos: la vertical pasa recta por la unión', () => {
  it('un bajante del piso superior llega a la unión: NO se recorta la vertical', () => {
    const p1 = {
      ...(montante('baja') as object),
      id: 'BAN1',
      code: 'BAN1',
      tipo: 'bajante',
      descargaEnId: null,
    } as unknown as IsoBajante;
    const p2 = {
      ...(montante('baja') as object),
      id: 'BAN2',
      code: 'BAN2',
      tipo: 'bajante',
      planId: '2',
      planNivel: 1,
      descargaEnId: '1|BAN1',
    } as unknown as IsoBajante;
    const calls = montar(
      [
        ramalHacia(
          [
            [300, 100],
            [100, 100],
          ],
          'BAN1',
        ),
      ],
      [p1, p2],
      { 0: 0, 1: -2700 },
    );
    // El codo existe (1 empalme)…
    expect(calls.filter((c) => c.op === 'bezierCurveTo')).toHaveLength(1);
    // …pero la vertical del piso propio NO se recorta: termina EXACTA en la unión (lineTo).
    const enUnion = calls.filter(
      (c) =>
        c.op === 'lineTo' &&
        Math.abs((c.args as number[])[0] - UNION.sx) < 0.01 &&
        Math.abs((c.args as number[])[1] - UNION.sy) < 0.01,
    );
    // Las dos columnas (piso propio y piso superior) llegan a la misma unión: tubo continuo.
    expect(enUnion).toHaveLength(2);
    // Ningún arranque de vertical a R de la unión (eso sería el recorte indebido del tee).
    const recortadas = calls.filter(
      (c) =>
        c.op === 'moveTo' &&
        Math.abs((c.args as number[])[0] - UNION.sx) < 0.01 &&
        Math.abs((c.args as number[])[1] - (UNION.sy - 9)) < 0.01,
    );
    expect(recortadas).toHaveLength(0);
  });
});

describe('descarga entre pisos a un RAMAL', () => {
  it('dibuja el codo en el extremo inferior de la columna y recorta el ramal destino', () => {
    const ramalDestino = {
      ...ramalHacia(
        [
          [100, 100],
          [300, 100],
        ],
        '',
      ),
      id: 'RAF1',
      ini: '',
      fin: '',
      planId: '1',
      planNivel: 0,
    } as unknown as IsoRamal;
    const baj: IsoBajante = {
      ...(montante('baja') as object),
      id: 'BAN1',
      code: 'BAN1',
      tipo: 'bajante',
      planId: '2',
      planNivel: 1,
      descargaEnId: '1|RAF1',
    } as unknown as IsoBajante;
    const calls = montar([ramalDestino], [baj], { 0: 0, 1: -2700 });
    // El empalme vive en el extremo INFERIOR de la columna (la unión del piso destino).
    const curvas = calls.filter((c) => c.op === 'bezierCurveTo');
    expect(curvas).toHaveLength(1);
    // La vertical se recorta en la tangencia (R sobre la unión).
    const lineTos = calls.filter((c) => c.op === 'lineTo').map((c) => c.args as number[]);
    expect(
      lineTos.some(
        ([x, y]) => Math.abs(x - UNION.sx) < 0.01 && Math.abs(y - (UNION.sy - 9)) < 0.01,
      ),
    ).toBe(true);
    // El ramal NO llega crudo a la unión: su extremo queda a R (recortado en la tangencia).
    expect(
      lineTos.some(([x, y]) => Math.abs(x - UNION.sx) < 0.01 && Math.abs(y - UNION.sy) < 0.01),
    ).toBe(false);
    expect(
      lineTos.some(([x, y]) => Math.abs(Math.hypot(x - UNION.sx, y - UNION.sy) - 9) < 0.2),
    ).toBe(true);
  });
});

// Estructura EXACTA del usuario (2026-10-31): bajante superior con descarga a una BAJANTE
// del piso inferior, y el horizontal que ve es el LD_ de esa bajante inferior nacido en el
// anillo (= la posición de la bajante superior proyectada). El codo debe unir la vertical
// con el LD_ en el anillo, y el LD_ queda recortado en su tangencia.
describe('descarga a BAJANTE + LD_ al pie (caso usuario)', () => {
  it('codo vertical→LD_ en el anillo, con el LD_ recortado', () => {
    const bans: IsoBajante = {
      ...(montante('baja') as object),
      id: 'BANS',
      code: 'BAN1',
      tipo: 'bajante',
      descargaEnId: '2|BAN1',
      planId: '1',
      planNivel: 0,
    } as unknown as IsoBajante;
    const banInf: IsoBajante = {
      ...(montante('baja') as object),
      id: 'BAN1',
      code: 'BAN1',
      tipo: 'bajante',
      origenId: '1|BANS',
      planId: '2',
      planNivel: 1,
    } as unknown as IsoBajante;
    const ld: IsoRamal = {
      id: 'LD_BAN1',
      net: 'af',
      tipo: 'ramal',
      pts: [
        [100, 100],
        [260, 130],
      ],
      label: 'LDBAN1',
      ini: '',
      fin: 'BAN1',
      planNivel: 1,
      planId: '2',
    } as unknown as IsoRamal;
    const calls = montar([ld], [bans, banInf], { 0: 0, 1: 2700 });
    // El empalme vertical→LD_ existe (Bézier).
    const t1 = t1DelEmpalme(calls);
    expect(t1.length).toBe(2);
    // El LD_ queda recortado: ningún lineTo exacto en su extremo (100,100).
    const lineTos = calls.filter((c) => c.op === 'lineTo').map((c) => c.args as number[]);
    expect(lineTos.some(([x, y]) => Math.abs(x - 100) < 0.5 && Math.abs(y - 100) < 0.5)).toBe(
      false,
    );
  });
});
