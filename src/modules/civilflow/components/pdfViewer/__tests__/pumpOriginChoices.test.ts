import { describe, expect, it } from 'vitest';
import { pisoLbl } from '../../../constants';
import {
  confirmacionDesalineado,
  endpointActual,
  endpointFromPtr,
  gruposDestino,
  gruposOrigen,
  type GrupoBajantesRef,
} from '../pumpOriginChoices.ts';

const plans = [
  { id: 7, nivel: 1 },
  { id: 8, nivel: 0 },
  { id: 9, nivel: 2 },
];

const grupoP0: GrupoBajantesRef = {
  planId: 8,
  planName: 'plano-p0.pdf',
  npt: 0,
  isCurrent: false,
  bajantes: [
    { id: 'BAN10', code: 'BAN10', x: 20, y: 5 },
    { id: 'BAN2', code: 'BAN2', x: 10, y: 5 },
    { id: 'BAN1', code: 'BAN1', x: 0, y: 5 },
  ],
};

describe('endpointActual / endpointFromPtr', () => {
  it('actual arma el extremo del seleccionado con nivel y npt (nivel de piso topografico) dados', () => {
    const ep = endpointActual(
      { id: 'BAN1', x: 3, y: 4, net: 'san', code: 'BAN1', tipo: 'bajante' },
      '7',
      1,
      3,
    );
    expect(ep).toEqual({
      planId: '7',
      id: 'BAN1',
      x: 3,
      y: 4,
      net: 'san',
      dNominal: '',
      code: 'BAN1',
      nivelN: 1,
      npt: 3,
      tipo: 'bajante',
    });
  });

  it('destino y origen se intercambian: el mismo puntero es target en destino y source en origen', () => {
    const actual = endpointActual(
      { id: 'BAN1', x: 0, y: 5, net: 'san', code: 'BAN1', tipo: 'bajante' },
      '7',
      1,
      3,
    );
    // Destino: source = actual, target = endpointFromPtr del piso inferior.
    const destino = endpointFromPtr('8|BAN1', grupoP0, plans, actual.net);
    expect(destino).toEqual({
      planId: '8',
      id: 'BAN1',
      x: 0,
      y: 5,
      net: 'san',
      dNominal: '',
      code: 'BAN1',
      nivelN: 0,
      npt: 0,
      tipo: undefined,
    });
    // Origen: source = endpointFromPtr del piso superior, target = actual.
    const grupoP2: GrupoBajantesRef = { ...grupoP0, planId: 9, npt: 6, isCurrent: false };
    const origen = endpointFromPtr('9|BAN2', grupoP2, plans, actual.net);
    expect(origen?.nivelN).toBe(2);
    expect(origen?.npt).toBe(6);
    expect(actual.nivelN).toBe(1);
  });

  it('endpointFromPtr null si el bajante falta, el grupo es null o x/y son null', () => {
    expect(endpointFromPtr('8|BAN99', grupoP0, plans, 'san')).toBeNull();
    expect(endpointFromPtr('8|BAN1', null, plans, 'san')).toBeNull();
    const sinCoords: GrupoBajantesRef = {
      ...grupoP0,
      bajantes: [{ id: 'BAN1', code: 'BAN1', x: null, y: 5 }],
    };
    expect(endpointFromPtr('8|BAN1', sinCoords, plans, 'san')).toBeNull();
  });
});

describe('gruposDestino / gruposOrigen', () => {
  it('ordenan por código (orden natural) y valor "planId|id"', () => {
    const [g] = gruposDestino([grupoP0], plans, pisoLbl, 'OTRO');
    expect(g.label).toBe('Piso 0');
    expect(g.options.map((o) => o.value)).toEqual(['8|BAN1', '8|BAN2', '8|BAN10']);
    expect(g.options[0].label).toBe('Bajante: BAN1');
  });

  it('self-filter solo en el grupo isCurrent', () => {
    const actual: GrupoBajantesRef = { ...grupoP0, planId: 7, isCurrent: true, npt: 3 };
    const [gActual, gP0] = gruposDestino([actual, grupoP0], plans, pisoLbl, 'BAN1');
    expect(gActual.options.map((o) => o.value)).not.toContain('7|BAN1');
    expect(gP0.options.map((o) => o.value)).toContain('8|BAN1');
  });

  it('etiqueta del piso: nivel -> pisoLbl; sin plan cae a planName', () => {
    const [g] = gruposDestino([grupoP0], plans, pisoLbl, 'OTRO');
    expect(g.label).toBe('Piso 0');
    const sinPlan: GrupoBajantesRef = { ...grupoP0, planId: 404 };
    const [g2] = gruposDestino([sinPlan], plans, pisoLbl, 'OTRO');
    expect(g2.label).toBe('plano-p0.pdf');
  });

  it('grupo vacío -> opción deshabilitada única', () => {
    const vacio: GrupoBajantesRef = { ...grupoP0, bajantes: [] };
    const [g] = gruposDestino([vacio], plans, pisoLbl, 'OTRO');
    expect(g.options).toEqual([
      { value: '', label: '— Sin elementos disponibles —', disabled: true },
    ]);
  });

  it('origen: un solo grupo, sin prefijo "Bajante:", null -> []', () => {
    const [g] = gruposOrigen({ ...grupoP0, planId: 9 }, plans, pisoLbl);
    expect(g.label).toBe('Piso 2');
    expect(g.options[0].label).toBe('BAN1');
    expect(gruposOrigen(null, plans, pisoLbl)).toEqual([]);
  });
});

describe('confirmacionDesalineado', () => {
  const source = endpointActual({ id: 'BAN1', x: 0, y: 0, net: 'san', code: 'BAN1' }, '7', 1, 3);
  const target = { ...source, planId: '8', nivelN: 0, npt: 0 };

  it('destino: "...en el piso de origen..." con etiquetas BAN1-P1 / BAN1-P0', () => {
    const c = confirmacionDesalineado({
      variante: 'destino',
      source,
      target,
      nivelSource: 1,
      nivelTarget: 0,
    });
    expect(c.title).toBe('Crear fantasma de asociación');
    expect(c.message).toContain('BAN1-P1 y BAN1-P0 no están alineados');
    expect(c.message).toContain('en el piso de origen, en la posición de BAN1-P1');
  });

  it('origen: "...en este piso..." y niveles null sin sufijo', () => {
    const c = confirmacionDesalineado({
      variante: 'origen',
      source: target,
      target: source,
      nivelSource: null,
      nivelTarget: undefined,
    });
    expect(c.message).toContain('en este piso, en la posición de BAN1.');
    expect(c.message).not.toContain('BAN1-P');
  });
});
