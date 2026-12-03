import { describe, expect, it } from 'vitest';
import {
  chequeoVelocidadDn,
  chequeoVelocidadFila,
  chequeoVelocidadProyecto,
  perfilDe,
} from '../countryStandards.ts';
import { computeDesignRow } from '../../components/waterNetworkDesign/rowPhysics.ts';
import type { Tramo } from '../../context/tramosReducer.ts';

// Casos mínimos de aceptación del plan normativo 2026-12-01 (Entrega 2, fila "Agua fría
// y caliente"): Perú DN 15 a 1,90 cumple y a 2,20 falla; DN 20 a 2,20 cumple. Bolivia
// DN 15 a 1,60 cumple en el límite y DN 32 queda PENDIENTE por no tener fila en la tabla.

describe('chequeoVelocidadDn — Perú (RNE IS.010 2.3.f, tabla por DN)', () => {
  const pe = perfilDe('PE');
  it('DN 15 (0,5") a 1,90 m/s cumple en el límite', () => {
    const r = chequeoVelocidadDn(pe, 1.9, 0.5);
    expect(r.estado).toBe('O.K.');
    expect(r.vMaxAplicada).toBe(1.9);
    expect(r.cita).toContain('IS.010');
  });
  it('DN 15 a 2,20 m/s NO CUMPLE (supera 1,90)', () => {
    expect(chequeoVelocidadDn(pe, 2.2, 0.5).estado).toBe('NO CUMPLE');
  });
  it('DN 20 (0,75") a 2,20 m/s cumple (límite propio del DN)', () => {
    const r = chequeoVelocidadDn(pe, 2.2, 0.75);
    expect(r.estado).toBe('O.K.');
    expect(r.vMaxAplicada).toBe(2.2);
  });
  it('por debajo del mínimo (0,3 m/s) NO CUMPE aunque el máximo dé margen', () => {
    expect(chequeoVelocidadDn(pe, 0.3, 0.5).estado).toBe('NO CUMPLE');
  });
  it.each(['af', 'ac'])('%s: la fila DN 15 usa m/s para el chequeo', (red) => {
    for (const [velocidadMms, esperado] of [
      [1800, 'O.K.'],
      [1900, 'O.K.'],
      [2200, 'NO CUMPLE'],
    ] as const) {
      const dInt = 15;
      const qprob = (velocidadMms * ((Math.PI / 4) * dInt * dInt)) / 1_000_000;
      const fila = computeDesignRow({ id: `${red}-1`, diamDisPulg: 0.5 } as Tramo, {
        qprob,
        diamOpts: [{ pulg: 0.5, nominal: 'DN 15', dInt }],
        diamNomMap: {},
        diamIntMap: {},
        lookupFn: () => dInt,
      });
      expect(chequeoVelocidadFila(pe, fila.Vmms, fila.realPulg).estado).toBe(esperado);
    }
  });
});

describe('chequeoVelocidadDn — Bolivia (RENISDA Tab.1.5)', () => {
  const bo = perfilDe('BO');
  it('DN 15 (0,5") a 1,60 m/s cumple en el límite', () => {
    const r = chequeoVelocidadDn(bo, 1.6, 0.5);
    expect(r.estado).toBe('O.K.');
    expect(r.vMaxAplicada).toBe(1.6);
  });
  it('DN 15 a 1,80 m/s NO CUMPLE', () => {
    expect(chequeoVelocidadDn(bo, 1.8, 0.5).estado).toBe('NO CUMPLE');
  });
  it('DN 32 (1,25") sin fila en la tabla → PENDIENTE con cita', () => {
    const r = chequeoVelocidadDn(bo, 2.0, 1.25);
    expect(r.estado).toBe('PENDIENTE');
    expect(r.vMaxAplicada).toBeNull();
    expect(r.cita).toContain('RENISDA');
    expect(r.cita).toContain('revisión manual');
  });
  it('DN 40 (1,5") tiene fila propia: 2,5 m/s', () => {
    expect(chequeoVelocidadDn(bo, 2.5, 1.5).estado).toBe('O.K.');
    expect(chequeoVelocidadDn(bo, 2.6, 1.5).estado).toBe('NO CUMPLE');
  });
});

describe('chequeoVelocidadDn — país con límite plano (sin tabla por DN)', () => {
  it('un país histórico desconocido no recibe el límite de Colombia', () => {
    expect(chequeoVelocidadProyecto('México', 1800, 0.5).estado).toBe('PENDIENTE');
  });
  it('Colombia (NTC 1500, sin vMaxPorDn): evalúa contra af.vMax 2,5', () => {
    const co = perfilDe('CO');
    expect(chequeoVelocidadDn(co, 2.0, 0.5).estado).toBe('O.K.');
    expect(chequeoVelocidadDn(co, 3.0, 0.5).estado).toBe('NO CUMPLE');
    expect(chequeoVelocidadDn(co, 3.0, 0.5).vMaxAplicada).toBe(2.5);
  });
  it('DN sin resolver (null) → PENDIENTE', () => {
    expect(chequeoVelocidadDn(perfilDe('PE'), 2.0, null).estado).toBe('PENDIENTE');
  });
});
