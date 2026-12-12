import { describe, it, expect } from 'vitest';
import { arbitrarCarga, arbitrarCargaDetalle, trazosDocHasContent } from './strokesArbitration.ts';

// Caracterización del arbitraje extraído de strokesDb (A-STROKES): la decisión detallada debe
// coincidir siempre con `arbitrarCarga` y traducirla a efectos (qué prevalece, si la caché local
// queda pisada por el doc BD, qué se re-sube a la BD) sin cambiar la regla. `pisaCacheLocal` no
// significa descartar la copia local leída (el loader puede fusionar asociaciones desde ella).

const conDatos = (id: string, ts: number) => ({ ramales: [{ id }], bajantes: [], ts });
const vacio = (ts: number) => ({ ramales: [], bajantes: [], ts });

describe('arbitrarCargaDetalle: qué copia prevalece y qué se escribe', () => {
  it('copia local atrasada NO resucita sobre la nube más nueva: gana la BD y la caché local queda pisada', () => {
    const local = conDatos('LOCAL-VIEJA', 1000);
    const bd = conDatos('BD-NUEVA', 2000);
    const d = arbitrarCargaDetalle(local, bd, 1000, 2000);
    expect(d.decision).toBe('bd');
    expect(d.gana).toBe('bd');
    expect(d.documentoGanador).toBe(bd);
    expect(d.escribirCacheLocal).toBe('bd');
    expect(d.subirCacheLocalABd).toBe(false);
    expect(d.pisaCacheLocal).toBe(true);
  });

  it('local vacía con ts fresco vs BD con datos: gana la BD con datos (espejo anti-vacío)', () => {
    const local = vacio(9999);
    const bd = conDatos('BD1', 1);
    const d = arbitrarCargaDetalle(local, bd, 9999, 1);
    expect(d.decision).toBe('bd');
    expect(d.gana).toBe('bd');
    expect(d.documentoGanador).toBe(bd);
    expect(d.escribirCacheLocal).toBe('bd');
    expect(d.pisaCacheLocal).toBe(true);
  });

  it('local con datos vs BD vacía con ts fresco: gana la local y se re-sube a la BD', () => {
    const local = conDatos('R1', 100);
    const bd = vacio(9999);
    const d = arbitrarCargaDetalle(local, bd, 100, 9999);
    expect(d.decision).toBe('local-contenido');
    expect(d.gana).toBe('local');
    expect(d.documentoGanador).toBe(local);
    expect(d.escribirCacheLocal).toBeNull();
    expect(d.subirCacheLocalABd).toBe(true);
    expect(d.pisaCacheLocal).toBe(false);
  });

  it('ambos con datos y local con ts mayor: gana la local por ts y se re-sube', () => {
    const local = conDatos('LOCAL', 2000);
    const bd = conDatos('BD', 500);
    const d = arbitrarCargaDetalle(local, bd, 2000, 500);
    expect(d.decision).toBe('local-ts');
    expect(d.gana).toBe('local');
    expect(d.documentoGanador).toBe(local);
    expect(d.subirCacheLocalABd).toBe(true);
    expect(d.escribirCacheLocal).toBeNull();
    expect(d.pisaCacheLocal).toBe(false);
  });

  it('empate de ts con datos en ambos lados: nada prevalece ni se escribe', () => {
    const d = arbitrarCargaDetalle(conDatos('L', 1000), conDatos('B', 1000), 1000, 1000);
    expect(d.decision).toBe('nada');
    expect(d.gana).toBeNull();
    expect(d.documentoGanador).toBeNull();
    expect(d.escribirCacheLocal).toBeNull();
    expect(d.subirCacheLocalABd).toBe(false);
    expect(d.pisaCacheLocal).toBe(false);
  });

  it('sin copia local: gana la BD, se escribe la caché y no hay nada local que pisar', () => {
    const bd = conDatos('BD1', 2000);
    const d = arbitrarCargaDetalle(null, bd, null, 2000);
    expect(d.decision).toBe('bd');
    expect(d.documentoGanador).toBe(bd);
    expect(d.escribirCacheLocal).toBe('bd');
    expect(d.pisaCacheLocal).toBe(false);
  });

  it('ambos vacíos con empate: nada (sin escrituras)', () => {
    const d = arbitrarCargaDetalle(vacio(0), vacio(0), 0, 0);
    expect(d.decision).toBe('nada');
    expect(d.gana).toBeNull();
    expect(d.documentoGanador).toBeNull();
  });

  it('caracterización: ambos vacíos pero local con ts mayor sigue siendo local-ts (la tumba anti-vacío del guardado decide después)', () => {
    const local = vacio(2000);
    const d = arbitrarCargaDetalle(local, vacio(1000), 2000, 1000);
    expect(d.decision).toBe('local-ts');
    expect(d.documentoGanador).toBe(local);
    expect(d.subirCacheLocalABd).toBe(true);
  });
});

describe('arbitrarCargaDetalle: paridad total con arbitrarCarga (una sola regla)', () => {
  const casos: Array<[unknown, unknown, number | null | undefined, number | null | undefined]> = [
    [conDatos('L', 1000), conDatos('B', 2000), 1000, 2000],
    [conDatos('L', 2000), conDatos('B', 500), 2000, 500],
    [conDatos('L', 100), vacio(9999), 100, 9999],
    [vacio(9999), conDatos('B', 1), 9999, 1],
    [null, conDatos('B', 2000), null, 2000],
    [conDatos('L', 1000), null, 1000, null],
    [vacio(0), vacio(0), 0, 0],
    [vacio(2000), vacio(1000), 2000, 1000],
    [conDatos('L', 1000), conDatos('B', 1000), 1000, 1000],
    [null, null, null, null],
    [undefined, vacio(5), undefined, 5],
    ['doc legacy', conDatos('B', 10), null, 10],
  ];

  it('la etiqueta detallada es siempre la de arbitrarCarga y los efectos derivan de ella', () => {
    for (const [local, bd, localTs, dbTs] of casos) {
      const expected = arbitrarCarga(local, bd, localTs, dbTs);
      const d = arbitrarCargaDetalle(local, bd, localTs, dbTs);
      expect(d.decision).toBe(expected);
      if (expected === 'bd') {
        expect(d.gana).toBe('bd');
        expect(d.documentoGanador).toBe(bd);
        expect(d.escribirCacheLocal).toBe('bd');
        expect(d.subirCacheLocalABd).toBe(false);
        expect(d.pisaCacheLocal).toBe(local != null);
      } else if (expected === 'nada') {
        expect(d.gana).toBeNull();
        expect(d.documentoGanador).toBeNull();
        expect(d.escribirCacheLocal).toBeNull();
        expect(d.subirCacheLocalABd).toBe(false);
        expect(d.pisaCacheLocal).toBe(false);
      } else {
        expect(d.gana).toBe('local');
        expect(d.documentoGanador).toBe(local);
        expect(d.escribirCacheLocal).toBeNull();
        expect(d.subirCacheLocalABd).toBe(true);
        expect(d.pisaCacheLocal).toBe(false);
      }
    }
  });
});

describe('trazosDocHasContent (movido, misma regla)', () => {
  it('detecta contenido en cualquiera de las 7 colecciones y vacío en el resto', () => {
    expect(trazosDocHasContent({ areas: [{ id: 'A1' }] })).toBe(true);
    expect(trazosDocHasContent({ dims: [{ id: 'D1' }] })).toBe(true);
    expect(trazosDocHasContent({ textAnnots: [{ id: 'T1' }] })).toBe(true);
    expect(trazosDocHasContent({ ramales: [], bajantes: [] })).toBe(false);
    expect(trazosDocHasContent(null)).toBe(false);
    expect(trazosDocHasContent({ ramales: 'no-es-arreglo' })).toBe(false);
  });
});
