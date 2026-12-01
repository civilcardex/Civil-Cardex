/** Geometría real de sección circular parcial (FHWA HEC-14): área de segmento y tirante
 *  crítico resuelto del caudal, no de una fracción fija ni de Manning. */
import { describe, expect, it } from 'vitest';
import {
  GRAVEDAD,
  areaMojada,
  anchoSuperficial,
  tiranteCritico,
  tiranteHidraulico,
} from '../calcSanitaryCore.ts';

describe('geometría circular parcial', () => {
  const D = 0.1;

  it('media sección → área = π·D²/8 y ancho T = D', () => {
    expect(areaMojada(D, D / 2)).toBeCloseTo((Math.PI * D * D) / 8, 10);
    expect(anchoSuperficial(D, D / 2)).toBeCloseTo(D, 10);
    expect(tiranteHidraulico(D, D / 2)).toBeCloseTo((Math.PI * D) / 8, 10);
  });

  it('tirante crítico satisface Fr² = Q²·T/(g·A³) ≈ 1', () => {
    const Q = 0.004; // m³/s
    const yc = tiranteCritico(Q, D);
    const A = areaMojada(D, yc);
    const T = anchoSuperficial(D, yc);
    expect(yc).toBeGreaterThan(0);
    expect((Q * Q * T) / (GRAVEDAD * A * A * A)).toBeCloseTo(1, 4);
  });

  it('yc no depende de pendiente ni rugosidad (mismo Q y D)', () => {
    const Q = 0.004;
    expect(tiranteCritico(Q, D, 0.009, 0.01)).toBeCloseTo(tiranteCritico(Q, D, 0.013, 0.05), 10);
  });
});
