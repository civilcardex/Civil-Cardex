/**
 * M-02 (revisión 2026-12-11): clústeres de intersecciones sueltas y decisión de claves
 * del extractor RCI (Red Contra Incendio), incluida la regla R-04 (mismo nombre en
 * puntos distintos NO comparte nudo; en el mismo punto sí reutiliza la clave).
 */
import { describe, expect, it } from 'vitest';
import {
  asignarClavesSueltas,
  clusterizarHits,
  letraDeCluster,
  type HitCluster,
} from './looseClusters.ts';
import type { Punto } from './types.ts';

/** Punto del plano en metros sobre el eje x (y=0 salvo que el caso lo mueva). */
const p = (x: number, y = 0): Punto => ({ x, y });

describe('clusterizarHits', () => {
  it('agrupa puntos dentro de la tolerancia y conserva el primer nombre', () => {
    const clusters = clusterizarHits(
      [
        { punto: p(0), nombre: '' },
        { punto: p(0.2), nombre: 'B' },
        { punto: p(5), nombre: 'C' },
      ],
      0.5,
    );
    expect(clusters).toHaveLength(2);
    expect(clusters[0]).toMatchObject({ nombre: 'B' });
    expect(clusters[1]).toMatchObject({ nombre: 'C' });
  });
});

describe('asignarClavesSueltas', () => {
  /** Contexto vacío (claves A/B ya usadas, tolerancia 0,5 m, auto-claves desde 'C'). */
  const base = () => ({
    puntosTronco: [] as Array<{ punto: Punto; clave: string }>,
    clavePorNombre: new Map<string, { clave: string; punto: Punto }>(),
    nudos: [] as Array<{ letra: string; nombre?: string; pos: number }>,
    puntoTroncoEn: () => null as Punto | null,
    clavesDeRed: new Set<string>(['A', 'B']),
    clavesUsadas: new Set<string>(['A', 'B']),
    tolCluster: 0.5,
    nextAutoClave: (() => {
      let n = 2;
      return () => String.fromCharCode(65 + n++);
    })(),
  });

  it('un clúster que cae en el punto del tronco hereda su clave', () => {
    const clusters: HitCluster[] = [{ punto: p(0), nombre: 'B' }];
    const registrados = asignarClavesSueltas({
      ...base(),
      clusters,
      puntosTronco: [{ punto: p(0), clave: 'A' }],
    });
    expect(clusters[0].clave).toBe('A');
    expect(registrados).toEqual([]);
  });

  it('R-04: el nombre B ya usado en otro punto recibe clave automática', () => {
    const clusters: HitCluster[] = [{ punto: p(50), nombre: 'B' }];
    const registrados = asignarClavesSueltas({ ...base(), clusters });
    expect(clusters[0].clave).toBe('C');
    expect(registrados).toEqual([['C', 'B']]);
  });

  it('reutiliza la clave del extremo remoto solo si el punto coincide', () => {
    const d = base();
    d.clavePorNombre.set('TEE-2', { clave: 'TEE-2', punto: p(10) });
    const cerca: HitCluster[] = [{ punto: p(10.1), nombre: 'TEE-2' }];
    asignarClavesSueltas({ ...d, clusters: cerca });
    expect(cerca[0].clave).toBe('TEE-2');
    const lejos: HitCluster[] = [{ punto: p(80), nombre: 'TEE-2' }];
    asignarClavesSueltas({ ...d, clusters: lejos });
    expect(lejos[0].clave).not.toBe('TEE-2');
  });

  it('H-03: un registro de contacto en el mismo punto hereda su clave aunque el nombre esté en la red', () => {
    /* El conector ya fijó la clave Q para el nombre X en este punto: el clúster la
     * reutiliza (grafo conectado) en vez de recibir otra por la colisión con clavesDeRed. */
    const clusters: HitCluster[] = [{ punto: p(10), nombre: 'X' }];
    asignarClavesSueltas({
      ...base(),
      clusters,
      registrosContacto: [{ nombre: 'X', clave: 'Q', punto: p(10) }],
    });
    expect(clusters[0].clave).toBe('Q');
    /* En OTRO punto lejano el registro NO se reutiliza (R-04 por coincidencia geométrica). */
    const lejos: HitCluster[] = [{ punto: p(90), nombre: 'X' }];
    asignarClavesSueltas({
      ...base(),
      clusters: lejos,
      registrosContacto: [{ nombre: 'X', clave: 'Q', punto: p(10) }],
    });
    expect(lejos[0].clave).not.toBe('Q');
  });

  it('sin nombre propio el clúster no llega a nudo', () => {
    const clusters: HitCluster[] = [{ punto: p(0), nombre: '' }];
    expect(asignarClavesSueltas({ ...base(), clusters })).toEqual([]);
    expect(clusters[0].clave).toBeUndefined();
  });
});

describe('letraDeCluster', () => {
  it('devuelve la clave del clúster más próximo dentro de la tolerancia', () => {
    const f = letraDeCluster([{ punto: p(0), nombre: 'A', clave: 'A' }], 0.5);
    expect(f(p(0.2))).toBe('A');
    expect(f(p(9))).toBeNull();
  });
});
