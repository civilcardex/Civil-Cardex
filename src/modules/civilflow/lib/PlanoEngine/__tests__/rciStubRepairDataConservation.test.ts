import { describe, it, expect, beforeAll } from 'vitest';
import { installCanvasGlobals } from './canvasFixture.ts';

import { loadWorkCommand } from '../commands/loadWork.ts';
import { makeRealEngine as makeEngine, rciRamal as ramal } from './engineTestKit.ts';

beforeAll(installCanvasGlobals);

describe('reabsorción de muñones rci: conservación de datos por orientación', () => {
  /* Las cuatro orientaciones (entrante recibe por fin/inicio × muñón entrega por
   * inicio/fin): los datos del extremo lejano deben llegar al lado correcto del
   * entrante. Antes solo fin→fin transfería y las demás perdían el accesorio. */
  const DATOS_FIN = {
    accesorio: 'codo90rc',
    diametro: '1"',
    aparato: 'APARATO-FIN',
    sifon: [11, 12],
    conn: 'EXT-FIN',
    etiqueta: [21, 22],
  };
  const DATOS_INI = {
    accesorio: 'teeIni',
    diametro: '3/4"',
    aparato: 'APARATO-INI',
    sifon: [31, 32],
    conn: 'EXT-INI',
    etiqueta: [41, 42],
  };
  const munOver = (ladoFar: 'fin' | 'ini', extra: Record<string, unknown> = {}) => ({
    totalL: 0.013,
    bloqueado: true,
    mergesFrom: ['ENT', 'OTRO'],
    ...(ladoFar === 'fin'
      ? {
          accesorioFin: DATOS_FIN.accesorio,
          diametroFin: DATOS_FIN.diametro,
          aparatoFin: DATOS_FIN.aparato,
          sifonLabelFin: DATOS_FIN.sifon,
          fin: DATOS_FIN.conn,
          extremosEtiquetas: { fin: DATOS_FIN.etiqueta },
          diametroInicio: '9"',
          ini: 'LADO-UNION',
        }
      : {
          accesorioInicio: DATOS_INI.accesorio,
          diametroInicio: DATOS_INI.diametro,
          aparatoInicio: DATOS_INI.aparato,
          sifonLabelIni: DATOS_INI.sifon,
          ini: DATOS_INI.conn,
          extremosEtiquetas: { ini: DATOS_INI.etiqueta },
          diametroFin: '9"',
          fin: 'LADO-UNION',
        }),
    ...extra,
  });
  const cargarCaso = (
    entPts: number[][],
    munPts: number[][],
    entOver: Record<string, unknown>,
    munO: Record<string, unknown>,
  ) => {
    const eng = makeEngine();
    loadWorkCommand(eng, {
      scaleM: 0.5,
      ramales: [ramal('ENT', entPts, entOver), ramal('MUN1', munPts, munO)],
      bajantes: [],
      dims: [],
      textAnnots: [],
      areas: [],
      nptLevels: [],
      crossFloorGhosts: [],
      guideLines: [],
    });
    return { eng, ent: eng.ramales.find((r) => r.id === 'ENT')! };
  };
  const esperarDatos = (ent: unknown, lado: 'fin' | 'ini', d: typeof DATOS_FIN) => {
    const e = ent as Record<string, unknown>;
    const suf = lado === 'fin' ? 'Fin' : 'Inicio';
    expect(e[`accesorio${suf}`]).toBe(d.accesorio);
    expect(e[`diametro${suf}`]).toBe(d.diametro);
    expect(e[`aparato${suf}`]).toBe(d.aparato);
    expect(e[lado === 'fin' ? 'sifonLabelFin' : 'sifonLabelIni']).toEqual(d.sifon);
    expect(e[lado]).toBe(d.conn);
    expect((e.extremosEtiquetas as Record<string, unknown>)?.[lado]).toEqual(d.etiqueta);
  };

  it('orientación fin→fin: el accesorio lejano del muñón pasa al fin del entrante', () => {
    const { eng, ent } = cargarCaso(
      [
        [0, 0],
        [100, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { fin: 'MUN1', accesorioInicio: 'propioIni' },
      munOver('fin'),
    );
    expect(eng.ramales).toHaveLength(1);
    expect(ent.pts).toEqual([
      [0, 0],
      [100.5, 0],
    ]);
    esperarDatos(ent, 'fin', DATOS_FIN);
    expect(ent.accesorioInicio).toBe('propioIni'); // el otro extremo no se toca
  });

  it('orientación fin→inicio del muñón: datos del inicio del muñón al fin del entrante', () => {
    const { eng, ent } = cargarCaso(
      [
        [0, 0],
        [100.5, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { fin: 'MUN1', accesorioInicio: 'propioIni' },
      munOver('ini'),
    );
    expect(eng.ramales).toHaveLength(1);
    expect(ent.pts).toEqual([
      [0, 0],
      [100, 0],
    ]);
    esperarDatos(ent, 'fin', DATOS_INI);
    expect(ent.accesorioInicio).toBe('propioIni');
  });

  it('orientación inicio→fin del muñón: datos del fin del muñón al inicio del entrante', () => {
    const { eng, ent } = cargarCaso(
      [
        [100, 0],
        [200, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { ini: 'MUN1', accesorioFin: 'propioFin' },
      munOver('fin'),
    );
    expect(eng.ramales).toHaveLength(1);
    expect(ent.pts).toEqual([
      [100.5, 0],
      [200, 0],
    ]);
    esperarDatos(ent, 'ini', DATOS_FIN);
    expect(ent.accesorioFin).toBe('propioFin');
  });

  it('orientación inicio→inicio: datos del inicio del muñón al inicio del entrante', () => {
    const { eng, ent } = cargarCaso(
      [
        [100.5, 0],
        [200, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { ini: 'MUN1', accesorioFin: 'propioFin' },
      munOver('ini'),
    );
    expect(eng.ramales).toHaveLength(1);
    expect(ent.pts).toEqual([
      [100, 0],
      [200, 0],
    ]);
    esperarDatos(ent, 'ini', DATOS_INI);
    expect(ent.accesorioFin).toBe('propioFin');
  });

  it('accesorio lejano guardado en accMed del muñón viaja al extremo del entrante', () => {
    const { eng, ent } = cargarCaso(
      [
        [0, 0],
        [100, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { fin: 'MUN1' },
      munOver('fin', { accesorioFin: '', accMed: { accMed1: 'rociador' } }),
    );
    expect(eng.ramales).toHaveLength(1);
    expect(ent.accesorioFin).toBe('rociador');
  });

  it('conflicto: el extremo de unión ya trae accesorio y el lejano también → se omite la reparación', () => {
    const { eng, ent } = cargarCaso(
      [
        [0, 0],
        [100, 0],
      ],
      [
        [100, 0],
        [100.5, 0],
      ],
      { fin: 'MUN1', accesorioFin: 'choque' },
      munOver('fin'),
    );
    // Nada se pierde: ambos ramales quedan como estaban.
    expect(eng.ramales).toHaveLength(2);
    expect(ent.pts).toEqual([
      [0, 0],
      [100, 0],
    ]);
    expect(ent.accesorioFin).toBe('choque');
  });
});
