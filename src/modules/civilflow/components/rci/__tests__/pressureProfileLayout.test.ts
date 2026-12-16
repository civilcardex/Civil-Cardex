/**
 * Layout del perfil de presiones (ped. usuario: «no se pinta nada y se pinta feo»):
 * con una estática de 553 psi el eje entero se iba a la zona roja y las curvas quedaban
 * aplastadas; el eje visual se acota cerca de Pc (175 psi) y lo que pase se recorta al
 * borde. Y el alto crece por piso para que los bloques de Estado no se solapen.
 */
import { describe, expect, it } from 'vitest';
import { calcularLayoutPerfilPresion, type PisoPerfilPresion } from '../pressureProfileLayout.ts';

const piso = (zT: number, extra: Partial<PisoPerfilPresion> = {}): PisoPerfilPresion =>
  ({
    zT,
    zS: null,
    Pst: 553,
    disp: 150,
    Preq: 44,
    f: { i: zT, nombre: `Piso ${zT}`, npt: zT },
    ...extra,
  }) as unknown as PisoPerfilPresion;

const E = { zB: 0, zBase: 0, Pc: 175 };

describe('calcularLayoutPerfilPresion · escala acotada y alto por piso', () => {
  it('con Pst=553 el eje se acota cerca de Pc y X recorta al borde', () => {
    const layout = calcularLayoutPerfilPresion([piso(0), piso(3), piso(6)], E);
    expect(Math.max(...layout.ticks)).toBeLessThanOrEqual(250);
    expect(layout.X(553)).toBeCloseTo(layout.x1, 1);
    expect(layout.X(E.Pc)).toBeLessThan(layout.x1 - 40);
    /* La disponible NO estira el eje (solo la requerida entra al foco visual). */
    const conDispEnorme = calcularLayoutPerfilPresion(
      [piso(0, { disp: 553 }), piso(3, { disp: 553 }), piso(6, { disp: 553 })],
      E,
    );
    expect(Math.max(...conDispEnorme.ticks)).toBeLessThanOrEqual(250);
  });

  it('el alto reserva 120 px por piso para que Estado no se solape', () => {
    const tres = calcularLayoutPerfilPresion([piso(0), piso(3), piso(6)], E);
    expect(tres.H).toBeGreaterThanOrEqual(96 + 3 * 120);
    const siete = calcularLayoutPerfilPresion(
      [0, 3, 6, 9, 12, 15, 18].map((z) => piso(z)),
      E,
    );
    expect(siete.H).toBeGreaterThanOrEqual(96 + 7 * 120);
    /* Los niveles de pisos vecinos quedan separados por el espacio de un bloque. */
    const dy = Math.abs(siete.niveles[1].yT - siete.niveles[0].yT);
    expect(dy).toBeGreaterThanOrEqual(72);
  });
});
