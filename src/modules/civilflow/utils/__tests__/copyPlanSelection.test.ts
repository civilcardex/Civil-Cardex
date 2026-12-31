import { describe, it, expect } from 'vitest';
import {
  alternarTipo,
  debePreguntarFantasmas,
  estadoSeleccionRed,
  fijarSeleccionRed,
  nivelDePlano,
  origenTieneFantasmas,
  otrosPlanes,
  parseSrcPlanData,
  redesDisponibles,
  seleccionesDeCopia,
  seleccionPideModalFantasmas,
  tiposParaRed,
  type SrcPlanData,
} from '../copyPlan/copyPlanSelection.ts';

// Selección del panel "Copiar desde otro plano": puerta del modal de fantasmas, tipos
// ofrecidos por red (con la excepción de red_publica/contador/calentador) y redes del origen.

const datos: SrcPlanData = {
  ramales: [
    { id: 'R1', net: 'af', tipo: 'ramal' },
    { id: 'R2', net: 'san', tipo: 'tributario' },
  ],
  bajantes: [
    { id: 'B1', net: 'san', tipo: 'bajante' },
    { id: 'B2', net: 'gas', tipo: 'red_publica' },
    { id: 'B3', net: 'gas', tipo: 'contador' },
    { id: 'B4', net: 'ac', tipo: 'calentador', isFantasma: true },
  ],
};

describe('seleccionPideModalFantasmas', () => {
  it('true solo con bajante o montante en la selección', () => {
    expect(seleccionPideModalFantasmas({ san: new Set(['bajante']) })).toBe(true);
    expect(seleccionPideModalFantasmas({ san: new Set(['montante']) })).toBe(true);
    expect(seleccionPideModalFantasmas({ af: new Set(['ramal', 'tributario']) })).toBe(false);
    expect(seleccionPideModalFantasmas({})).toBe(false);
  });
});

describe('tiposParaRed', () => {
  it('reúne ramales y bajantes de la red pedida', () => {
    expect(tiposParaRed(datos, 'san')).toEqual(
      new Set(['tributario', 'bajante', 'red_publica', 'contador', 'calentador']),
    );
    expect(tiposParaRed(datos, 'af')).toEqual(
      new Set(['ramal', 'red_publica', 'contador', 'calentador']),
    );
  });

  it('quirk: red_publica/contador/calentador se ofrecen en cualquier red si están en bajantes', () => {
    // Aunque se consulta 'af' (que no los tiene), los tipos globales de bajantes aparecen.
    const tipos = tiposParaRed(datos, 'af');
    expect(tipos.has('red_publica')).toBe(true);
    expect(tipos.has('contador')).toBe(true);
    expect(tipos.has('calentador')).toBe(true);
    // Sin esos bajantes, no aparecen.
    const sinGlobales: SrcPlanData = { ramales: [{ id: 'R1', net: 'af', tipo: 'ramal' }] };
    expect(tiposParaRed(sinGlobales, 'af')).toEqual(new Set(['ramal']));
    expect(tiposParaRed(null, 'af')).toEqual(new Set());
  });
});

describe('seleccionesDeCopia / alternarTipo / fijarSeleccionRed / estadoSeleccionRed', () => {
  it('pasa cada red marcada con una copia nueva de sus tipos', () => {
    const sel = { af: new Set(['ramal']), san: new Set(['bajante', 'montante']) };
    const out = seleccionesDeCopia(sel);
    expect(out).toEqual([
      { netId: 'af', tipos: new Set(['ramal']) },
      { netId: 'san', tipos: new Set(['bajante', 'montante']) },
    ]);
    expect(out[0].tipos).not.toBe(sel.af);
  });

  it('alternar agrega/quita sin tocar el estado anterior; red vacía desaparece', () => {
    const prev = { af: new Set(['ramal']) };
    const on = alternarTipo(prev, 'af', 'tributario');
    expect(on).toEqual({ af: new Set(['ramal', 'tributario']) });
    expect(prev).toEqual({ af: new Set(['ramal']) });
    expect(alternarTipo(on, 'af', 'ramal')).toEqual({ af: new Set(['tributario']) });
    expect(alternarTipo({ af: new Set(['ramal']) }, 'af', 'ramal')).toEqual({});
  });

  it('fijarSeleccionRed marca todos o limpia la red', () => {
    const prev = { af: new Set(['ramal']) };
    expect(fijarSeleccionRed(prev, 'af', true, new Set(['ramal', 'bajante']))).toEqual({
      af: new Set(['ramal', 'bajante']),
    });
    expect(fijarSeleccionRed(prev, 'af', false, new Set())).toEqual({});
    expect(prev).toEqual({ af: new Set(['ramal']) });
  });

  it('estado del casillero: todo / algo / nada', () => {
    const tipos = new Set(['ramal', 'tributario']);
    expect(estadoSeleccionRed(tipos, new Set(['ramal', 'tributario']))).toEqual({
      allSelected: true,
      someSelected: false,
    });
    expect(estadoSeleccionRed(tipos, new Set(['ramal']))).toEqual({
      allSelected: false,
      someSelected: true,
    });
    expect(estadoSeleccionRed(tipos, new Set())).toEqual({
      allSelected: false,
      someSelected: false,
    });
    expect(estadoSeleccionRed(new Set(), new Set(['ramal']))).toEqual({
      allSelected: false,
      someSelected: true,
    });
  });
});

describe('redesDisponibles / parse / nivel / otros / fantasmas', () => {
  it('intersecta las redes del origen con las visibles, en orden visible', () => {
    const visibles = [{ id: 'san' }, { id: 'll' }, { id: 'af' }, { id: 'gas' }];
    expect(redesDisponibles(datos, visibles).map((n) => n.id)).toEqual(['san', 'af', 'gas']);
    expect(redesDisponibles(null, visibles)).toEqual([]);
    expect(redesDisponibles({}, visibles)).toEqual([]);
  });

  it('parsea texto JSON o valor ya parseado; sin datos -> null', () => {
    expect(parseSrcPlanData('{"ramales":[]}')).toEqual({ ramales: [] });
    const obj = { ramales: [] };
    expect(parseSrcPlanData(obj)).toBe(obj);
    expect(parseSrcPlanData(null)).toBeNull();
    expect(parseSrcPlanData(undefined)).toBeNull();
    expect(parseSrcPlanData('')).toBeNull();
  });

  it('nivelDePlano busca por id como texto; otrosPlanes excluye mismo plano y mismo piso', () => {
    const plans = [
      { id: 1, nivel: 1 },
      { id: 2, nivel: 1 },
      { id: 3, nivel: 2 },
      { id: 4, nivel: null },
    ];
    expect(nivelDePlano(plans, '2')).toBe(1);
    expect(nivelDePlano(plans, undefined)).toBeUndefined();
    expect(nivelDePlano(plans, 99)).toBeUndefined();
    expect(otrosPlanes(plans, 1, 1).map((p) => p.id)).toEqual([3]);
    expect(otrosPlanes(plans, undefined, undefined).map((p) => p.id)).toEqual([1, 2, 3]);
  });

  it('debePreguntarFantasmas: modal solo con bajante/montante en selección Y fantasmas en origen', () => {
    const soloOriginales: SrcPlanData = {
      bajantes: [{ id: 'BAN1', net: 'san', tipo: 'bajante', direccion: 'sube' }],
    };
    const selBajante = { san: new Set(['bajante']) };
    const selRamal = { san: new Set(['ramal']) };
    /* Origen solo originales (aunque el bajante suba): copia directa, sin modal. */
    expect(debePreguntarFantasmas(selBajante, soloOriginales)).toBe(false);
    expect(debePreguntarFantasmas(selBajante, datos)).toBe(true);
    expect(debePreguntarFantasmas(selRamal, datos)).toBe(false);
    expect(debePreguntarFantasmas(selBajante, null)).toBe(false);
  });

  it('origenTieneFantasmas: isFantasma o desplazamiento fantasma (la señal que genera clones)', () => {
    expect(origenTieneFantasmas(datos)).toBe(true);
    expect(origenTieneFantasmas({ bajantes: [{ id: 'B', net: 'san', tipo: 'bajante' }] })).toBe(
      false,
    );
    expect(origenTieneFantasmas(null)).toBe(false);
    /* Con ambos (original + fantasma desplazado definido) sin isFantasma: el desplazamiento manda. */
    expect(
      origenTieneFantasmas({
        bajantes: [
          {
            id: 'BAN1',
            net: 'san',
            tipo: 'bajante',
            desplazamientos: { 'Piso 2': { dx: 2, dy: 0 } },
          },
        ],
      }),
    ).toBe(true);
    expect(
      origenTieneFantasmas({
        bajantes: [
          {
            id: 'BAN1',
            net: 'san',
            tipo: 'bajante',
            desplazamientos: { 'Piso 2': { dx: 0, dy: 0 } },
          },
        ],
      }),
    ).toBe(false);
  });
});
