/**
 * H-08 (auditoría 2026-12-11): caracteriza la conectividad de la promoción de secciones
 * sueltas del extractor RCI (Red Contra Incendio) con datos EXPLÍCITOS de conexión
 * (de/a de tramos, nudoEntrada/con de ramales), sin el pipeline completo del piso.
 * Contrato: solo toca de/a/iniDibujo/finDibujo/sinConexion de las sueltas.
 */
import { describe, expect, it } from 'vitest';
import { promoverSeccionesSueltas } from './promoteSections.ts';
import type { TuberiaRow } from '../../../lib/rci/types.ts';

/** Fila de tubería solo con los campos que el caso ejercita (el resto queda ausente). */
const fila = (o: Partial<TuberiaRow>): TuberiaRow => ({ ...o }) as TuberiaRow;

describe('promoverSeccionesSueltas', () => {
  it('cadena desde la derivación: promueve la suelta y la orienta hacia la raíz (voltea de/a y textos)', () => {
    // Convención del pipeline: `de` = aguas arriba, `a` = aguas abajo (hacia la raíz).
    const real = fila({ de: 'B', a: 'A', nombre: 'T1', id: 'p|real' });
    const suelta = fila({
      de: 'B',
      a: 'C',
      sinConexion: true,
      nombre: 'RT',
      id: 'p|suelta',
      iniDibujo: 'ini-B',
      finDibujo: 'fin-C',
      c90: 3,
    });
    const tramos = [real, suelta];
    promoverSeccionesSueltas(tramos, [], 'A', false);
    // Dibujada B→C (alejándose de A): se voltea para descargar C→B.
    expect(suelta.de).toBe('C');
    expect(suelta.a).toBe('B');
    expect(suelta.iniDibujo).toBe('fin-C');
    expect(suelta.finDibujo).toBe('ini-B');
    expect(suelta.sinConexion).toBeUndefined();
    // El resto de la fila (clave, nombre, accesorios) no se toca.
    expect(suelta.id).toBe('p|suelta');
    expect(suelta.nombre).toBe('RT');
    expect(suelta.c90).toBe(3);
    expect(real.de).toBe('B');
    expect(real.a).toBe('A');
  });

  it('suelta ya orientada hacia la raíz: se promueve SIN voltear', () => {
    const suelta = fila({
      de: 'C',
      a: 'B',
      sinConexion: true,
      iniDibujo: 'ini-C',
      finDibujo: 'fin-B',
    });
    promoverSeccionesSueltas([fila({ de: 'B', a: 'A' }), suelta], [], 'A', false);
    expect(suelta.de).toBe('C');
    expect(suelta.a).toBe('B');
    expect(suelta.iniDibujo).toBe('ini-C');
    expect(suelta.sinConexion).toBeUndefined();
  });

  it('suelta desconectada del árbol: conserva sinConexion y sus extremos', () => {
    const suelta = fila({ de: 'X', a: 'Y', sinConexion: true });
    promoverSeccionesSueltas([suelta], [], 'A', false);
    expect(suelta.sinConexion).toBe(true);
    expect(suelta.de).toBe('X');
    expect(suelta.a).toBe('Y');
  });

  it('el ramal ya conectado también aporta conexión (nudoEntrada/con)', () => {
    const suelta = fila({ de: 'C', a: 'B', sinConexion: true });
    promoverSeccionesSueltas(
      [suelta],
      [fila({ nudoEntrada: 'B', con: 'A', nombre: 'R1' })],
      'A',
      false,
    );
    expect(suelta.sinConexion).toBeUndefined();
    expect(suelta.de).toBe('C');
    expect(suelta.a).toBe('B');
  });

  it('sin derivación (sinDeriv): nada alcanza la red y ninguna suelta se promueve', () => {
    const suelta = fila({ de: 'B', a: 'C', sinConexion: true });
    promoverSeccionesSueltas([fila({ de: 'B', a: 'A' }), suelta], [], 'A', true);
    expect(suelta.sinConexion).toBe(true);
    expect(suelta.de).toBe('B');
  });

  it('secciones con un extremo vacío no conectan ni se promueven', () => {
    const suelta = fila({ de: '', a: 'C', sinConexion: true });
    promoverSeccionesSueltas([suelta], [], 'A', false);
    expect(suelta.sinConexion).toBe(true);
  });

  it('A-08: con aristas explícitas no se leen las columnas de las filas', () => {
    // La fila dice B→C (sinConexion) pero la conectividad explícita NO la alcanza.
    const suelta = fila({ de: 'B', a: 'C', sinConexion: true });
    promoverSeccionesSueltas([suelta], [], 'A', false, [{ de: 'X', a: 'Y' }]);
    expect(suelta.sinConexion).toBe(true);
    // Con la arista explícita correcta sí se promueve — y ORIENTADA: el grafo de
    // orientación sale de la arista explícita B→A (no hay fila real B→A en la tabla),
    // así que la suelta dibujada B→C se voltea a C→B (H-19b), no queda alejándose de A.
    const suelta2 = fila({
      de: 'B',
      a: 'C',
      sinConexion: true,
      iniDibujo: 'ini-B',
      finDibujo: 'fin-C',
    });
    promoverSeccionesSueltas([suelta2], [], 'A', false, [{ de: 'B', a: 'A' }]);
    expect(suelta2.sinConexion).toBeUndefined();
    expect(suelta2.de).toBe('C');
    expect(suelta2.a).toBe('B');
    expect(suelta2.iniDibujo).toBe('fin-C');
    expect(suelta2.finDibujo).toBe('ini-B');
  });

  it('H-19b: arista explícita invertida (A→B) + suelta B→C: la cadena alcanza, promueve y orienta C→B', () => {
    // El conector llegó invertido en presentación (A→B mirando desde la raíz): con el
    // alcanzable dirigido B nunca entraba y la suelta quedaba sinConexion. En grafo no
    // dirigido la componente es A-B-C y la orientación voltea la suelta hacia la raíz.
    const suelta = fila({
      de: 'B',
      a: 'C',
      sinConexion: true,
      iniDibujo: 'ini-B',
      finDibujo: 'fin-C',
    });
    promoverSeccionesSueltas([suelta], [], 'A', false, [{ de: 'A', a: 'B' }]);
    expect(suelta.sinConexion).toBeUndefined();
    expect(suelta.de).toBe('C');
    expect(suelta.a).toBe('B');
    expect(suelta.iniDibujo).toBe('fin-C');
    expect(suelta.finDibujo).toBe('ini-B');
  });
});
