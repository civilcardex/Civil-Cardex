/**
 * Tests del extractor RCI (Red Contra Incendio): la planta sintética imita la del ejemplo de verificación del motor
 * (3 ramales con 5/5/6 rociadores, T1 entre nudos, T2 hacia el montante, techo 5.30 y altDeriv
 * 2.50 → bajada 2.80) y ejercita la HU: orden por NPT, orden de dibujo remoto primero, ids
 * estables, nudos A…derivación, merge por id (nunca por nombre) y huérfanos sin borrarse.
 */
import { describe, expect, it } from 'vitest';
import {} from '../../../lib/rci/index.ts';
import type { PisoRow } from '../../../lib/rci/types.ts';
import type { DrawingData } from '../../drawingSyncTypes.ts';
import { extraerGris } from '../extract.ts';
import { extraerRedDePiso } from '../extractNetwork/pipeline.ts';
import { docP1, montanteRci, pisosEjemplo, ramalRci } from './extractTestHelpers.ts';

describe('extraerGris — RUTA CRÍTICA por flechas (la cola pts[0] es el lado de aguas arriba)', () => {
  /** docP1 + un ramal extra `r6` cuya COLA toca el tronco a mitad (pos 1.05) y cuya CABEZA
   *  toca el cuerpo de R3 (distancia 0). Geométricamente la cabeza gana (d=0 < 0,05); con la
   *  doctrina de flechas la COLA manda y el ramal conecta en el nudo NUEVO de su cola. */
  function docFlechas(): DrawingData {
    const d = docP1();
    d.ramales!.push(
      ramalRci(
        'r6',
        [
          [1.05, 0],
          [3.87, -2],
        ],
        3.3,
        1,
      ),
    );
    return d;
  }
  const { estado } = extraerGris(pisosEjemplo(docFlechas()));
  const red = estado.redes['p1'];
  /** Nudo de conexión de R3 (la base, sin flecha conflictiva): 'C' con el ramal flecha en B. */
  const r3Con = (r: ReturnType<typeof extraerGris>['estado']['redes'][string]): string =>
    r.ramales.find((x) => x.id === 'p1|r3')?.con || '';

  it('la flecha manda sobre la geometría: el ramal conecta en el nudo de su COLA, no en la cabeza más cercana', () => {
    const r6 = red.ramales.find((r) => r.id === 'p1|r6');
    expect(r6).toBeTruthy();
    /* La cola (1.05, 0) crea su PROPIO nudo a mitad del tronco (letra B por posición) y ahí
     * conecta. Geométricamente la cabeza ganaba (d=0 del cuerpo de R3 → nudo C): la flecha
     * manda. La derivación pasa a ser la última letra (D). */
    expect(r6?.con).toBe('B');
    expect(r3Con(red)).toBe('C');
    expect(Object.keys(red.nodos || {}).sort()).toEqual(['A', 'B', 'C', 'D']);
  });

  it('sin contacto en la cola: fallback a la cabeza (trazos dibujados al revés / dibujos viejos)', () => {
    const d2 = docP1();
    d2.ramales!.push(
      ramalRci(
        'r7',
        [
          [9, -8],
          [4, 0],
        ],
        8.06,
        1,
      ),
    ); // cola flotando, cabeza en tronco
    const { estado: e2 } = extraerGris(pisosEjemplo(d2));
    const r7 = e2.redes['p1'].ramales.find((r) => r.id === 'p1|r7');
    expect(r7?.con).toBe('C'); // la cabeza conecta como siempre (pos 4.0 = nudo propio tras B)
  });
});

describe('extraerGris — estructura contra el ejemplo de verificación', () => {
  const { estado, montDibujo, avisos } = extraerGris(pisosEjemplo());

  it('pisos: uno por plano, ordenados por NPT ascendente, con id estable = planId', () => {
    expect(estado.pisos.rows.map((f) => f.nombre)).toEqual(['P1', 'P2', 'P3']);
    expect(estado.pisos.rows.map((f) => Number(f.npt))).toEqual([0, 6.1, 12.2]);
    expect(estado.pisos.rows.map((f) => (f as PisoRow & { planId: string }).planId)).toEqual([
      'p1',
      'p2',
      'p3',
    ]);
  });

  it('red bajo la clave del planId; ramales en orden de dibujo (remoto primero) con 5/5/6 rociadores', () => {
    const red = estado.redes['p1'];
    expect(red).toBeTruthy();
    expect(estado.redes['p2']).toBeUndefined();
    expect(red.ramales.map((r) => r.nombre)).toEqual(['R1', 'R2', 'R3']);
    expect(red.ramales.map((r) => Number(r.dib))).toEqual([5, 5, 6]);
    expect(red.ramales.map((r) => r.con)).toEqual(['A', 'A', 'B']);
    expect(red.ramales.map((r) => Number(r.Lr))).toEqual([18.67, 22.2, 26.07]);
    /* Ids estables = planId|idTrazo (no los nombres: R2 del dibujo no se llama R2 aquí). */
    expect(red.ramales.map((r) => r.id)).toEqual(['p1|r2', 'p1|r1', 'p1|r3']);
    /* R1 colineal con el tronco no gira (sin tee); los perpendiculares sí (tee auto). */
    expect(Number(red.ramales[0].tee)).toBe(0);
    expect(Number(red.ramales[1].tee)).toBe(1);
    expect(Number(red.ramales[2].tee)).toBe(1);
  });

  it('nudos A, B, C con la derivación como última letra; zRam = techo 5.30', () => {
    const red = estado.redes['p1'];
    expect(Object.keys(red.nodos || {})).toEqual(['A', 'B', 'C']);
    expect(red.raiz).toBe('C');
    expect(Number(red.zRam)).toBe(5.3);
    expect(red.nodos?.A?.z).toBe('');
    expect(Number(red.nodos?.C?.z)).toBe(2.5);
  });

  it('T2 hacia la derivación: L = 1.92 de planta + 2.80 de bajada (5.30 − 2.50) y 2 codos', () => {
    const red = estado.redes['p1'];
    expect(red.tramos.map((t) => t.nombre)).toEqual(['T1', 'T2']);
    expect(red.tramos[0]).toMatchObject({ de: 'A', a: 'B', id: 'p1|t1' });
    expect(Number(red.tramos[0].L)).toBeCloseTo(3.87, 6);
    expect(Number(red.tramos[1].L)).toBeCloseTo(4.72, 6);
    expect(Number(red.tramos[1].desgPlanta)).toBeCloseTo(1.92, 6);
    expect(Number(red.tramos[1].desgBajada)).toBeCloseTo(2.8, 6);
    expect(Number(red.tramos[1].c90)).toBe(2);
    expect(Number(red.tramos[1].tee)).toBe(0);
  });

  it('montante presente con altDeriv por defecto (2.5) y material/diámetro por defecto', () => {
    expect(estado.montantes).toHaveLength(1);
    expect(estado.montantes[0]).toMatchObject({ id: 'p1|m1', nombre: 'MRCI1', pisos: [0] });
    expect(estado.mont.hD).toBe(''); // ped. usuario 2026-11-20: celdas vacías sin dibujo
    expect(estado.mont.mat).toBe('');
    expect(estado.mont.dn).toBe('');
    expect(montDibujo).toEqual({ mat: null, dn: null, altDeriv: null });
    expect(avisos).toEqual([]);
  });

  it('altDeriv dibujada en el montante manda sobre el default (contrato Fase 2)', () => {
    const doc = docP1();
    doc.bajantes = [montanteRci({ altDeriv: 2.8 })];
    const g = extraerGris(pisosEjemplo(doc));
    expect(Number(g.estado.mont.hD)).toBe(2.8);
    expect(g.montDibujo.altDeriv).toBe(2.8);
    /* La bajada del T2 se recalcula: 5.30 − 2.80 = 2.50 → L = 1.92 + 2.50 = 4.42. */
    expect(Number(g.estado.redes['p1'].tramos[1].L)).toBeCloseTo(4.42, 6);
    /* Con opciones.techo la tipología manda: 3.00 − 2.80 = 0.20 de bajada. */
    const g2 = extraerGris(pisosEjemplo(doc), { techo: 3 });
    expect(Number(g2.estado.redes['p1'].tramos[1].desgBajada)).toBeCloseTo(0.2, 6);
  });

  it('opciones.techo de la tipología manda: zRam = techo y la bajada se recalcula', () => {
    /* HtFt de la tipología = 4.0 m (13.12 ft): zRam nace con el techo real, no con el 5.30. */
    const g = extraerGris(pisosEjemplo(), { techo: 4 });
    expect(Number(g.estado.redes['p1'].zRam)).toBe(4);
    /* Bajada: 4.00 − 2.50 = 1.50 → T2 L = 1.92 + 1.50 = 3.42. */
    expect(Number(g.estado.redes['p1'].tramos[1].desgBajada)).toBeCloseTo(1.5, 6);
    expect(Number(g.estado.redes['p1'].tramos[1].L)).toBeCloseTo(3.42, 6);
  });
});

describe('extraerGris — ronda-trip idempotente (ids estables)', () => {
  it('dos extracciones de los mismos trazos producen el mismo estado', () => {
    const a = extraerGris(pisosEjemplo());
    const b = extraerGris(pisosEjemplo());
    expect(JSON.stringify(a.estado.redes)).toEqual(JSON.stringify(b.estado.redes));
    expect(JSON.stringify(a.estado.pisos.rows)).toEqual(JSON.stringify(b.estado.pisos.rows));
    expect(JSON.stringify(a.estado.montantes)).toEqual(JSON.stringify(b.estado.montantes));
  });
});

describe('extraerGris — export sin montante y ramal final de derivación', () => {
  it('(a) doc sin montante: la red se exporta con sus filas R, raíz vacía y sin avisos de «no se exporta»', () => {
    const doc = docP1();
    doc.bajantes = []; // sin montante, sin fantasmas
    const { estado, avisos } = extraerGris(pisosEjemplo(doc));
    const red = estado.redes['p1'];
    expect(red).toBeTruthy();
    expect(red.raiz).toBe(''); // red sin raíz usable: el aviso lo pone computeRed
    expect(red.ramales).toHaveLength(3);
    /* Todas las filas R presentes con sus ids estables (r3 conecta a mitad del tronco → 1.º). */
    expect(red.ramales.map((r) => r.id)).toEqual(['p1|r3', 'p1|r2', 'p1|r1']);
    /* Sin montante no hay bajada ni codos de llegada: Lr = L dibujada y c90 = 0. */
    expect(Number(red.ramales[0].Lr)).toBeCloseTo(26.07, 6);
    expect(Number(red.ramales[0].c90)).toBe(0);
    expect(estado.montantes).toEqual([]); // nada inventado
    const msgs = avisos.map((a) => a.msg).join('\n');
    expect(msgs).not.toContain('no se exporta');
    expect(msgs).not.toContain('Ningún montante conectado');
  });

  it('(a2) montante dibujado pero sin trazo que lo toque: la red también se exporta, sin aviso', () => {
    const doc = docP1();
    doc.bajantes = [montanteRci({ x: 500, y: 500 })]; // lejos de cualquier trazo
    const { estado, avisos } = extraerGris(pisosEjemplo(doc));
    expect(estado.redes['p1'].ramales).toHaveLength(3);
    expect(estado.redes['p1'].raiz).toBe('');
    expect(avisos).toEqual([]);
  });

  it('(b) ramal con ramalFinalDerivacion: su fila sale con c90 ≥ 1, tee ≥ 1 y derivFinal true', () => {
    const doc = docP1();
    /* Ramal colgado a mitad del tronco (1,0), 1 rociador y SIN accesorios dibujados. */
    doc.ramales!.push({
      ...ramalRci(
        'r9',
        [
          [1, -2],
          [1, 0],
        ],
        2,
        1,
      ),
      ramalFinalDerivacion: true,
    });
    const { estado } = extraerGris(pisosEjemplo(doc));
    const fila = estado.redes['p1'].ramales.find((r) => r.id === 'p1|r9');
    expect(fila).toBeTruthy();
    expect(fila?.derivFinal).toBe(true);
    expect(Number(fila?.c90)).toBeGreaterThanOrEqual(1);
    expect(Number(fila?.tee)).toBeGreaterThanOrEqual(1);
    /* VM + DF automáticos en el esp de la derivación (ped. usuario 2026-12-17). */
    expect(String(fila?.esp || '')).toContain('VM');
    expect(String(fila?.esp || '')).toContain('DF');
    /* Sin flag el mismo dibujo NO garantiza nada: c90 vuelve a lo dibujado (0). */
    const docSin = docP1();
    docSin.ramales!.push(
      ramalRci(
        'r9',
        [
          [1, -2],
          [1, 0],
        ],
        2,
        1,
      ),
    );
    const sin = extraerGris(pisosEjemplo(docSin)).estado.redes['p1'].ramales.find(
      (r) => r.id === 'p1|r9',
    );
    expect(sin?.derivFinal).toBeFalsy();
    expect(Number(sin?.c90)).toBe(0);
    expect(String(sin?.esp || '')).not.toContain('VM');
  });

  it('(c) al quitar el flag y re-extraer, la fila vuelve a sus accesorios dibujados', () => {
    const conFlag = docP1();
    conFlag.ramales!.push({
      ...ramalRci(
        'r9',
        [
          [1, -2],
          [1, 0],
        ],
        2,
        1,
      ),
      ramalFinalDerivacion: true,
    });
    const antes = extraerGris(pisosEjemplo(conFlag)).estado.redes['p1'].ramales.find(
      (r) => r.id === 'p1|r9',
    );
    expect(antes?.derivFinal).toBe(true);
    expect(Number(antes?.c90)).toBe(2); // garantizado por el flag (no había codo dibujado)

    const sinFlag = docP1();
    sinFlag.ramales!.push(
      ramalRci(
        'r9',
        [
          [1, -2],
          [1, 0],
        ],
        2,
        1,
      ),
    );
    const despues = extraerGris(pisosEjemplo(sinFlag)).estado.redes['p1'].ramales.find(
      (r) => r.id === 'p1|r9',
    );
    expect(despues?.derivFinal).toBeFalsy();
    /* Sin flag manda el dibujo: cero codos 90° dibujados → cero en la fila. La tee auto por
     * giro (regla de auto-tee) es independiente del flag y no se toca aquí. */
    expect(Number(despues?.c90)).toBe(0);
  });
});

describe('ids de piezas del tronco estables al recalcular', () => {
  it('extraer 2 veces el mismo dibujo → mismos ids de tramos (con nudo y con conector)', () => {
    const idsDe = (doc: DrawingData): string[] =>
      extraerRedDePiso({ planId: 'p1', label: 'P1', doc }, 5.3, []).red?.tramos.map(
        (t) => `${t.id}:${t.de}-${t.a}`,
      ) || [];
    const base = idsDe(docP1());
    expect(base).toEqual(idsDe(docP1()));
    expect(base).toEqual(['p1|t1:A-B', 'p1|t2:B-C']);

    /* Conector a mitad del tronco: el nudo NUEVO corta el trazo t1 en dos piezas (t1 y t1#2)
       y el sufijo sale de la POSICIÓN del corte, no de un contador de enumeración. */
    const conCorte = docP1();
    conCorte.ramales!.push({
      id: 'c1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [2, -2],
        [2, 0],
      ],
      totalL: 2,
    });
    const conCorteIds = idsDe(conCorte);
    expect(conCorteIds).toEqual(idsDe(conCorte));
    /* El conector c1 también sale como fila T, orientado HACIA la derivación (D-B: D queda
       más lejos de la raíz que B; el orden dibujado no manda el sentido del flujo). */
    expect(conCorteIds).toEqual(['p1|t1:A-D', 'p1|t1#2:D-B', 'p1|t2:B-C', 'p1|c1:D-B']);
  });
});
