/**
 * A-PIPE-2: números ROC-N de rociador del extractor RCI (Red Contra Incendio)
 * (extraídos de pipeline.ts). Primero mandan los #N ya dibujados; los sin número
 * reciben el siguiente libre desde 1, en orden de recorrido.
 */
import { describe, expect, it } from 'vitest';
import { asignarNumerosRociador, numerosRociadorEn } from './sprinklerNumbers.ts';
import type { AccDib } from './types.ts';

/** Accesorio dibujado: tipo con su #N opcional e idx de vértice (0-based). */
const acc = (tipo: string, idx: number): AccDib => ({ tipo, idx });
const trazo = (orden: number, accs: AccDib[]): { orden: number; acc: AccDib[] } => ({
  orden,
  acc: accs,
});

describe('numerosRociadorEn', () => {
  it('con #N previo: el rango sale de los números dibujados (incluye variantes numeradas)', () => {
    expect(
      numerosRociadorEn([acc('rociador#3', 0), acc('rociadorMontante#7', 1), acc('codo90', 2)]),
    ).toEqual({ min: 3, max: 7 });
    expect(numerosRociadorEn([acc('rociadorNF#6', 0)])).toEqual({ min: 6, max: 6 });
    expect(numerosRociadorEn([acc('rociadorArea#12', 0)])).toEqual({ min: 12, max: 12 });
  });

  it('etiquetas repetidas: el mismo #N dos veces no cambia el rango', () => {
    expect(numerosRociadorEn([acc('rociador#2', 0), acc('rociador#2', 1)])).toEqual({
      min: 2,
      max: 2,
    });
  });

  it('sin número: manda el correlativo asignado por piso para ese vértice', () => {
    const asignados = new Map([
      [2, 5],
      [3, 9],
    ]);
    expect(numerosRociadorEn([acc('rociador', 2), acc('rociadorNF', 3)], asignados)).toEqual({
      min: 5,
      max: 9,
    });
    /* Sin asignados para ese vértice, el sin número no aporta nada. */
    expect(numerosRociadorEn([acc('rociador', 2)])).toBeNull();
  });

  it('mezcla: el #N dibujado manda sobre el asignado del mismo vértice', () => {
    const asignados = new Map([
      [0, 99],
      [1, 2],
    ]);
    expect(numerosRociadorEn([acc('rociador#4', 0), acc('rociador', 1)], asignados)).toEqual({
      min: 2,
      max: 4,
    });
  });

  it('sin rociadores (vacío o solo otros accesorios): null', () => {
    expect(numerosRociadorEn([])).toBeNull();
    expect(numerosRociadorEn([acc('tee', 0), acc('codo90', 1)])).toBeNull();
    expect(numerosRociadorEn([acc('rociador', 0)])).toBeNull();
  });
});

describe('asignarNumerosRociador', () => {
  it('#N previo y pendientes: los dibujados conservan su número y los pendientes saltan los usados', () => {
    const m = asignarNumerosRociador([
      trazo(0, [acc('rociador#2', 0), acc('rociador', 1)]),
      trazo(1, [acc('rociador', 0)]),
    ]);
    expect(m.get(0)).toEqual(
      new Map([
        [0, 2],
        [1, 1],
      ]),
    );
    expect(m.get(1)).toEqual(new Map([[0, 3]]));
  });

  it('sin ningún #N: correlativo desde 1 en orden de recorrido de trazos y accesorios', () => {
    const m = asignarNumerosRociador([
      trazo(5, [acc('rociador', 2), acc('rociadorNF', 0)]),
      trazo(9, [acc('rociadorMontante', 1)]),
    ]);
    expect(m.get(5)).toEqual(
      new Map([
        [2, 1],
        [0, 2],
      ]),
    );
    expect(m.get(9)).toEqual(new Map([[1, 3]]));
  });

  it('etiquetas repetidas: el mismo #N en dos trazos cuenta una sola vez como usado', () => {
    const m = asignarNumerosRociador([
      trazo(0, [acc('rociador#3', 0)]),
      trazo(1, [acc('rociador#3', 0), acc('rociador', 1)]),
    ]);
    expect(m.get(0)).toEqual(new Map([[0, 3]]));
    expect(m.get(1)).toEqual(
      new Map([
        [0, 3],
        [1, 1],
      ]),
    );
  });

  it('mismo vértice repetido (inicio + accMed): manda el primer accesorio visto', () => {
    /* El primer visto es sin número → pendiente (recibe 1); el #9 del mismo idx se ignora. */
    const m = asignarNumerosRociador([trazo(0, [acc('rociador', 1), acc('rociador#9', 1)])]);
    expect(m.get(0)).toEqual(new Map([[1, 1]]));
  });

  it('trazos sin rociadores: sin entrada en el mapa; accesorios ajenos se ignoran', () => {
    const m = asignarNumerosRociador([
      trazo(0, [acc('codo90', 0), acc('tee', 1)]),
      trazo(1, [acc('codo45', 0), acc('rociador', 1)]),
      trazo(2, []),
    ]);
    expect(m.has(0)).toBe(false);
    expect(m.get(1)).toEqual(new Map([[1, 1]]));
    expect(m.has(2)).toBe(false);
  });
});
