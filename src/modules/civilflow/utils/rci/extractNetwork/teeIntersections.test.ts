/**
 * Tees por intersección entre ramales (ped. usuario 2026-12-13): cada T o cruce entre dos
 * ramales suma exactamente 1 tee (al entrante), sin duplicar las ya contadas (puntos cubiertos)
 * ni contar esquinas punta↔punta. Coordenadas en px con L en las mismas unidades (tol = 0,5).
 */
import { describe, expect, it } from 'vitest';
import { aplicarTeesDeInterseccion } from './teeIntersections.ts';
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { Punto, TrazoDib } from './types.ts';

/** Trazo sintético por su polilínea de puntos; L = longitud total (escala 1:1). */
function trazo(id: string, orden: number, pts: Punto[]): TrazoDib {
  let L = 0;
  for (let i = 0; i < pts.length - 1; i++)
    L += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  return {
    id,
    orden,
    a: pts[0],
    b: pts[pts.length - 1],
    L,
    roci: 0,
    rociTot: 0,
    acc: [],
    mat: 'Acero SCH 40',
    dn: '1/2"',
    el: {
      id,
      net: 'rci',
      tipo: 'ramal',
      pts: pts.map((p) => [p.x, p.y]),
    } as unknown as TrazoDib['el'],
  } as unknown as TrazoDib;
}

const fila = (id: string, tee = 0): TuberiaRow => ({ id, tee }) as unknown as TuberiaRow;

/** Corre la pasada sobre los trazos dados y devuelve sus filas por id. */
function correr(trazos: TrazoDib[], cubiertos: Punto[] = []) {
  const filasPorTrazoId = new Map<string, TuberiaRow[]>(trazos.map((t) => [t.id, [fila(t.id)]]));
  aplicarTeesDeInterseccion({ trazos, filasPorTrazoId, cubiertos });
  return filasPorTrazoId;
}

describe('aplicarTeesDeInterseccion', () => {
  it('T: la punta apoyada en el cuerpo ajeno suma 1 tee al entrante y ninguna al anfitrión', () => {
    const host = trazo('H', 1, [
      { x: 5, y: 0 },
      { x: 5, y: 10 },
    ]);
    const entrante = trazo('E', 2, [
      { x: 0, y: 5 },
      { x: 5, y: 5 },
    ]);
    const filas = correr([host, entrante]);
    expect(filas.get('E')![0].tee).toBe(1);
    expect(filas.get('H')![0].tee).toBe(0);
  });

  it('punto ya cubierto (auto por giro o tee dibujada en la entrega): no suma otra vez', () => {
    const host = trazo('H', 1, [
      { x: 5, y: 0 },
      { x: 5, y: 10 },
    ]);
    const entrante = trazo('E', 2, [
      { x: 0, y: 5 },
      { x: 5, y: 5 },
    ]);
    const filas = correr([host, entrante], [{ x: 5, y: 5 }]);
    expect(filas.get('E')![0].tee).toBe(0);
    expect(filas.get('H')![0].tee).toBe(0);
  });

  it('esquina punta↔punta no es tee (es la unión de dos extremos)', () => {
    const host = trazo('H', 1, [
      { x: 5, y: 10 },
      { x: 5, y: 0 },
    ]);
    const entrante = trazo('E', 2, [
      { x: 0, y: 10 },
      { x: 5, y: 10 },
    ]);
    const filas = correr([host, entrante]);
    expect(filas.get('E')![0].tee).toBe(0);
    expect(filas.get('H')![0].tee).toBe(0);
  });

  it('cruce interior sin punta apoyada: NO cuenta (según el dibujo no es unión)', () => {
    const a = trazo('A', 1, [
      { x: 0, y: 5 },
      { x: 10, y: 5 },
    ]);
    const b = trazo('B', 2, [
      { x: 5, y: 0 },
      { x: 5, y: 10 },
    ]);
    const filas = correr([b, a]);
    expect(filas.get('A')![0].tee).toBe(0);
    expect(filas.get('B')![0].tee).toBe(0);
  });

  it('anfitrión con quiebre en la intersección: cuenta una sola vez, no por segmento', () => {
    const host = trazo('H', 1, [
      { x: 5, y: 0 },
      { x: 5, y: 5 },
      { x: 5, y: 10 },
    ]);
    const entrante = trazo('E', 2, [
      { x: 0, y: 5 },
      { x: 5, y: 5 },
    ]);
    const filas = correr([host, entrante]);
    expect(filas.get('E')![0].tee).toBe(1);
    expect(filas.get('H')![0].tee).toBe(0);
  });

  it('sin contacto (paralelos separados) no cuenta nada', () => {
    const host = trazo('H', 1, [
      { x: 8, y: 0 },
      { x: 8, y: 10 },
    ]);
    const entrante = trazo('E', 2, [
      { x: 0, y: 5 },
      { x: 5, y: 5 },
    ]);
    const filas = correr([host, entrante]);
    expect(filas.get('E')![0].tee).toBe(0);
    expect(filas.get('H')![0].tee).toBe(0);
  });

  it('tres puntas en el mismo punto: una sola tee (unión de 3 salientes), no por par', () => {
    const a = trazo('A', 1, [
      { x: 0, y: 5 },
      { x: 5, y: 5 },
    ]);
    const b = trazo('B', 2, [
      { x: 5, y: 5 },
      { x: 10, y: 5 },
    ]);
    const c = trazo('C', 3, [
      { x: 5, y: 5 },
      { x: 5, y: 10 },
    ]);
    const filas = correr([a, b, c]);
    const total = ['A', 'B', 'C'].reduce((s, id) => s + Number(filas.get(id)![0].tee), 0);
    expect(total).toBe(1);
    expect(filas.get('A')![0].tee).toBe(1);
  });
});
