import { describe, expect, it } from 'vitest';
import {
  EXCLUIDAS_KEY,
  alternarRed,
  alternarTabla,
  construirRedesTablas,
  leerExclusiones,
  persistirExclusiones,
  redesSinTablas,
  seleccionarTodo,
} from '../reportExclusions.ts';

const storageDe = (raw: string | null) => ({
  getItem: (k: string) => (k === EXCLUIDAS_KEY ? raw : null),
});

describe('persistencia de exclusiones', () => {
  it('lee la selección nueva y migra el formato viejo de array de redes', () => {
    expect(leerExclusiones(storageDe(null))).toEqual({ redes: [], tablas: [] });
    expect(leerExclusiones(storageDe(JSON.stringify(['san', 'af'])))).toEqual({
      redes: ['san', 'af'],
      tablas: [],
    });
    expect(
      leerExclusiones(storageDe(JSON.stringify({ redes: ['san'], tablas: ['san|Redes'] }))),
    ).toEqual({ redes: ['san'], tablas: ['san|Redes'] });
  });

  it('datos corruptos o parciales no rompen: caen a listas vacías', () => {
    expect(leerExclusiones(storageDe('{roto'))).toEqual({ redes: [], tablas: [] });
    expect(leerExclusiones(storageDe(JSON.stringify({ redes: 'san', tablas: null })))).toEqual({
      redes: [],
      tablas: [],
    });
  });

  it('persiste el JSON y traga errores de almacenamiento', () => {
    let escrito: [string, string] | null = null;
    persistirExclusiones(
      { redes: ['af'], tablas: ['af|Red'] },
      {
        setItem: (k, v) => {
          escrito = [k, v];
        },
      },
    );
    expect(escrito).toEqual([EXCLUIDAS_KEY, JSON.stringify({ redes: ['af'], tablas: ['af|Red'] })]);
    expect(() =>
      persistirExclusiones(
        { redes: [], tablas: [] },
        {
          setItem: () => {
            throw new Error('bloqueado');
          },
        },
      ),
    ).not.toThrow();
  });
});

describe('selección por red/tabla', () => {
  it('excluir una red excluye todas sus tablas y volver a incluirla las limpia', () => {
    const out = alternarRed({
      red: 'san',
      incluir: false,
      redesExcluidas: new Set(),
      tablasExcluidas: new Set(),
      tablasDeRed: [{ id: 'san|A' }, { id: 'san|B' }],
    });
    expect(out).toEqual({ redes: ['san'], tablas: ['san|A', 'san|B'] });
    const back = alternarRed({
      red: 'san',
      incluir: true,
      redesExcluidas: new Set(out.redes),
      tablasExcluidas: new Set(out.tablas),
      tablasDeRed: [{ id: 'san|A' }, { id: 'san|B' }],
    });
    expect(back).toEqual({ redes: [], tablas: [] });
  });

  it('volver a marcar una tabla reactiva su red', () => {
    expect(
      alternarTabla({
        id: 'san|Redes sanitarias',
        incluir: true,
        redesExcluidas: new Set(['san']),
        tablasExcluidas: new Set(['san|Redes sanitarias']),
      }),
    ).toEqual({ redes: [], tablas: [] });
    expect(
      alternarTabla({
        id: 'san|Redes sanitarias',
        incluir: false,
        redesExcluidas: new Set(),
        tablasExcluidas: new Set(),
      }),
    ).toEqual({ redes: [], tablas: ['san|Redes sanitarias'] });
  });

  it('seleccionar todo arma o limpia redes y tablas', () => {
    const redesTablas = [
      { red: 'san', tablas: [{ id: 'san|A', titulo: 'A' }] },
      { red: 'af', tablas: [{ id: 'af|B', titulo: 'B' }] },
    ];
    expect(seleccionarTodo({ incluir: false, redesOpciones: ['san', 'af'], redesTablas })).toEqual({
      redes: ['san', 'af'],
      tablas: ['san|A', 'af|B'],
    });
    expect(seleccionarTodo({ incluir: true, redesOpciones: ['san', 'af'], redesTablas })).toEqual({
      redes: [],
      tablas: [],
    });
  });
});

describe('inventario de tablas por red', () => {
  const memoria = [
    { red: 'san', title: 'Redes' },
    { red: 'san', title: 'Bajantes' },
    { red: 'rci', title: 'Resumen RCI' },
    { title: 'Normativa' },
    { red: 'af', title: 'Diseño' },
  ];

  it('agrupa por red, arma id red|título y omite rci y tablas sin red', () => {
    expect(construirRedesTablas(memoria)).toEqual([
      {
        red: 'san',
        tablas: [
          { id: 'san|Redes', titulo: 'Redes' },
          { id: 'san|Bajantes', titulo: 'Bajantes' },
        ],
      },
      { red: 'af', tablas: [{ id: 'af|Diseño', titulo: 'Diseño' }] },
    ]);
  });

  it('una red con todas sus tablas excluidas queda sin tablas para exportar', () => {
    const redesTablas = construirRedesTablas(memoria);
    expect(redesSinTablas(redesTablas, new Set(['san|Redes']))).toEqual(new Set());
    expect(
      redesSinTablas(redesTablas, new Set(['san|Redes', 'san|Bajantes', 'af|Diseño'])),
    ).toEqual(new Set(['san', 'af']));
  });
});
