import { describe, it, expect } from 'vitest';
import {
  decideBajanteAssociation,
  buildBajanteAssociationRepresentation,
  type FrameTranslator,
} from '../bajanteAssociationDecision.ts';
import type { AssocEndpoint } from '../bajanteAssoc/index.ts';

/**
 * Caracterización de la decisión pura de asociación entre pisos: sentido, alineación y
 * piso de arriba/abajo se deciden sin disco ni motor. Ej: mismo id BAN1 en dos pisos
 *distintos no se confunde porque los punteros llevan planId|id completos.
 */

function endpoint(partial: Partial<AssocEndpoint>): AssocEndpoint {
  return {
    planId: '1',
    id: 'BAN1',
    x: 100,
    y: 50,
    net: 'san',
    dNominal: '4"',
    code: 'BAN1',
    nivelN: 0,
    npt: 0,
    tipo: 'bajante',
    ...partial,
  };
}

/** Sin orígenes de calibración marcados, traducir entre hojas es identidad (legacy). */
const identidad: FrameTranslator = (pt) => pt;

/** Traduce restando el origen del piso origen y sumando el del destino, como aFrameDe. */
const ORIGENES: Record<string, { x: number; y: number }> = {
  '1': { x: 10, y: 20 },
  '2': { x: 110, y: 220 },
};
const traducido: FrameTranslator = (pt, fromPlanId, toPlanId) => ({
  x: pt.x - ORIGENES[fromPlanId].x + ORIGENES[toPlanId].x,
  y: pt.y - ORIGENES[fromPlanId].y + ORIGENES[toPlanId].y,
});

describe('decideBajanteAssociation (decisión pura)', () => {
  it('origen arriba y destino abajo: el de arriba marca baja y el fantasma sube', () => {
    const source = endpoint({ planId: '2', nivelN: 1, npt: 320 });
    const target = endpoint({ planId: '1', id: 'BAN2', code: 'BAN2', nivelN: 0, npt: 0 });
    const d = decideBajanteAssociation(source, target, false);
    expect(d.targetIsBelow).toBe(true);
    expect(d.sourceDireccion).toBe('baja');
    expect(d.ghostDireccion).toBe('sube');
    expect(d.upper).toBe(source);
    expect(d.lower).toBe(target);
    expect(d.linkValue).toBe('1|BAN2');
    expect(d.reverseValue).toBe('2|BAN1');
    expect(d.aligned).toBe(false);
  });

  it('origen abajo y destino arriba: la dirección fija se invierte (sube/baja)', () => {
    const source = endpoint({ planId: '1', nivelN: 0, npt: 0 });
    const target = endpoint({ planId: '2', id: 'BAN2', code: 'BAN2', nivelN: 1, npt: 320 });
    const d = decideBajanteAssociation(source, target, false);
    expect(d.targetIsBelow).toBe(false);
    expect(d.sourceDireccion).toBe('sube');
    expect(d.ghostDireccion).toBe('baja');
    expect(d.upper).toBe(target);
    expect(d.lower).toBe(source);
  });

  it('montante RCI: la asociación nunca le cambia la dirección (siempre sube)', () => {
    const source = endpoint({ planId: '2', net: 'rci', tipo: 'montante', npt: 320, nivelN: 1 });
    const target = endpoint({ planId: '1', id: 'MAF2', net: 'rci', tipo: 'montante', npt: 0 });
    for (const [s, t] of [
      [source, target],
      [target, source],
    ] as const) {
      const d = decideBajanteAssociation(s as AssocEndpoint, t as AssocEndpoint, false);
      expect(d.esRci).toBe(true);
      expect(d.sourceDireccion).toBe('sube');
      expect(d.ghostDireccion).toBe('sube');
    }
  });

  it('identificadores repetidos entre pisos: punteros compuestos planId|id no se cruzan', () => {
    const source = endpoint({ planId: '2', nivelN: 1, npt: 320 });
    const target = endpoint({ planId: '1', nivelN: 0, npt: 0 });
    const d = decideBajanteAssociation(source, target, false);
    // Mismo id 'BAN1' en ambos pisos: lo que distingue es el planId.
    expect(d.linkValue).toBe('1|BAN1');
    expect(d.reverseValue).toBe('2|BAN1');
    const rep = buildBajanteAssociationRepresentation(d, identidad);
    expect(rep.ldId).toBe('LD_BAN1');
    expect(rep.ghost.id).toBe('XFG_BAN1_1');
    expect(rep.ghost.sourcePlanId).toBe('1');
    expect(rep.ghost.targetBajanteId).toBe('BAN1');
  });

  it('alineado vs desalineado: solo cambia crearLdesvio, el fantasma se construye igual', () => {
    const source = endpoint({ planId: '2', nivelN: 1, npt: 320 });
    const target = endpoint({ planId: '1', id: 'BAN2', code: 'BAN2', nivelN: 0, npt: 0 });
    const alineado = buildBajanteAssociationRepresentation(
      decideBajanteAssociation(source, target, true),
      identidad,
    );
    const desalineado = buildBajanteAssociationRepresentation(
      decideBajanteAssociation(source, target, false),
      identidad,
    );
    expect(alineado.crearLdesvio).toBe(false);
    expect(desalineado.crearLdesvio).toBe(true);
    expect(alineado.ghost).toEqual(desalineado.ghost);
    expect(desalineado.ldId).toBe('LD_BAN1');
  });

  it('empate de NPT: el superior es el target (misma regla que la baja espejo)', () => {
    const source = endpoint({ planId: '2', npt: 100, nivelN: 1 });
    const target = endpoint({ planId: '1', id: 'BAN2', code: 'BAN2', npt: 100, nivelN: 0 });
    const d = decideBajanteAssociation(source, target, false);
    expect(d.targetIsBelow).toBe(false);
    expect(d.upper).toBe(target);
    expect(d.lower).toBe(source);
  });

  it('sustituir el destino: cada decisión describe su propio enlace, sin estado compartido', () => {
    const source = endpoint({ planId: '2', nivelN: 1, npt: 320 });
    const destinoA = endpoint({ planId: '1', id: 'BAN2', code: 'BAN2', npt: 0 });
    const destinoB = endpoint({ planId: '3', id: 'BAN9', code: 'BAN9', npt: 0, nivelN: 0 });
    const dA = decideBajanteAssociation(source, destinoA, false);
    const dB = decideBajanteAssociation(source, destinoB, false);
    expect(dA.linkValue).toBe('1|BAN2');
    expect(dB.linkValue).toBe('3|BAN9');
    expect(dB.reverseValue).toBe(dA.reverseValue);
  });
});

describe('buildBajanteAssociationRepresentation (datos entre pisos, sin escribir)', () => {
  it('traduce el superior a la hoja inferior y el inferior a la superior', () => {
    const source = endpoint({ planId: '2', x: 210, y: 120, nivelN: 1, npt: 320 });
    const target = endpoint({ planId: '1', id: 'BAN2', code: 'BAN2', x: 100, y: 50, npt: 0 });
    const rep = buildBajanteAssociationRepresentation(
      decideBajanteAssociation(source, target, false),
      traducido,
    );
    // upper (piso 2) en px del piso 1: (210-110+10, 120-220+20) = (110, -80).
    expect(rep.upperEnLower).toEqual({ x: 110, y: -80 });
    // lower (piso 1) en px del piso 2: (100-10+110, 50-20+220) = (200, 250).
    expect(rep.ghostPos).toEqual({ x: 200, y: 250 });
    expect(rep.desplazamiento).toEqual({ dx: 10, dy: -130, Ldesvio: 'LD_BAN1' });
    expect(rep.ghost.x).toBe(200);
    expect(rep.ghost.y).toBe(250);
  });

  it('fantasma y diámetro heredado: toma el dNominal del superior solo si cambia', () => {
    const source = endpoint({ planId: '2', nivelN: 1, npt: 320, dNominal: '6"' });
    const target = endpoint({
      planId: '1',
      id: 'BAN2',
      code: '',
      nivelN: 0,
      npt: 0,
      dNominal: '4"',
    });
    const rep = buildBajanteAssociationRepresentation(
      decideBajanteAssociation(source, target, false),
      identidad,
    );
    expect(rep.dNominalHeredado).toBe('6"');
    expect(rep.ghost.dNominal).toBe('6"');
    // Sin código visible, el fantasma cita el id del inferior.
    expect(rep.ghost.code).toBe('BAN2');
    expect(rep.ghost.piso).toBe('P0');
    expect(rep.ghost.parentDireccion).toBe('baja');
    expect(rep.ghost.direccion).toBe('sube');
    expect(rep.ghost.layout).toBe(2);

    const mismoDiametro = buildBajanteAssociationRepresentation(
      decideBajanteAssociation(source, { ...target, dNominal: '6"' }, false),
      identidad,
    );
    expect(mismoDiametro.dNominalHeredado).toBeNull();
  });
});
