import { describe, it, expect } from 'vitest';
import {
  decidirExtremoFixture,
  prepararVaciadoSan,
  prepararVaciadoPresion,
  prepararAsignacionSan,
  ajustarExtremoTrasDiametroEfectivo,
} from '../ramalFixturePlacement.ts';

const base = {
  blocked0: false,
  blocked1: false,
  fStart: 10,
  fEnd: 100,
  endsAtStart: false,
  endsAtEnd: false,
};

describe('decidirExtremoFixture', () => {
  it('ambos ocupados → bloqueado sin sitio', () => {
    expect(decidirExtremoFixture({ ...base, blocked0: true, blocked1: true })).toEqual({
      kind: 'blocked',
      reason: 'ambos-ocupados',
    });
  });

  it('un extremo libre manda sobre la proximidad del clic', () => {
    // inicio bloqueado, clic pegado al inicio: igual va al fin libre
    expect(decidirExtremoFixture({ ...base, blocked0: true, fStart: 1, fEnd: 999 })).toEqual({
      kind: 'ok',
      nearStart: false,
    });
    expect(decidirExtremoFixture({ ...base, blocked1: true, fStart: 999, fEnd: 1 })).toEqual({
      kind: 'ok',
      nearStart: true,
    });
  });

  it('san (Sanitaria)/ll (Lluvias): ambos libres prefiere la cola del flujo sobre la proximidad', () => {
    // cola en inicio (el flujo termina en fin): aunque el clic esté junto al fin, va al inicio
    expect(decidirExtremoFixture({ ...base, endsAtEnd: true, fStart: 999, fEnd: 1 })).toEqual({
      kind: 'ok',
      nearStart: true,
    });
    // cola en fin: aunque el clic esté junto al inicio, va al fin
    expect(decidirExtremoFixture({ ...base, endsAtStart: true, fStart: 1, fEnd: 999 })).toEqual({
      kind: 'ok',
      nearStart: false,
    });
  });

  it('sin cola definida (ambigua) cae a proximidad; el empate va al inicio', () => {
    expect(
      decidirExtremoFixture({ ...base, endsAtStart: true, endsAtEnd: true, fStart: 5, fEnd: 9 }),
    ).toEqual({
      kind: 'ok',
      nearStart: true,
    });
    expect(decidirExtremoFixture({ ...base, fStart: 7, fEnd: 7 })).toEqual({
      kind: 'ok',
      nearStart: true,
    });
    expect(decidirExtremoFixture({ ...base, fStart: 9, fEnd: 5 })).toEqual({
      kind: 'ok',
      nearStart: false,
    });
  });

  it('presión (af (Agua Fria)/ac (Agua Caliente)/gas): ambos libres decide solo la proximidad', () => {
    expect(
      decidirExtremoFixture({
        ...base,
        endsAtStart: true,
        fStart: 1,
        fEnd: 999,
        usarColaFlujo: false,
      }),
    ).toEqual({ kind: 'ok', nearStart: true });
  });
});

describe('prepararVaciadoSan vs prepararVaciadoPresion', () => {
  it('san (Sanitaria) limpia con "" accesorio, diámetro y aparato; cuenta solo codos', () => {
    const r = prepararVaciadoSan({
      accesorioInicio: 'sifon',
      diametroInicio: '2"',
      accesorioFin: 'codo90rmSube',
      diametroFin: '4"',
      aparatoInicio: 'lvm',
      aparatoFin: '',
    });
    expect(r.updates).toEqual({
      accesorioInicio: '',
      diametroInicio: '',
      accesorioFin: '',
      diametroFin: '',
      aparatoInicio: '',
    });
    expect(r.codosBorrados).toBe(1);
  });

  it('san conserva glifos que no son del aparato (tee) y no toca campos vacíos', () => {
    const r = prepararVaciadoSan({ accesorioInicio: 'tee', aparatoFin: 'tin' });
    expect(r.updates).toEqual({ aparatoFin: '' });
    expect(r.codosBorrados).toBe(0);
  });

  it('presión vacía con null (asimetría san "" vs presión null)', () => {
    expect(prepararVaciadoPresion({ aparatoInicio: 'duc', aparatoFin: 'lvm' })).toEqual({
      aparatoInicio: null,
      aparatoFin: null,
    });
    expect(prepararVaciadoPresion({ aparatoFin: 'duc' })).toEqual({ aparatoFin: null });
    expect(prepararVaciadoPresion({})).toEqual({});
  });
});

describe('prepararAsignacionSan', () => {
  it('sifón: accType sifon con 2" en su extremo y sin tocar el diámetro del ramal', () => {
    const r = prepararAsignacionSan({
      val: 'sif',
      fresh: { diametro: '4"' },
      prevAparato: null,
      nearStart: true,
    });
    expect(r.accType).toBe('sifon');
    expect(r.diamRamal).toBeNull();
    expect(r.updates).toEqual({ accesorioInicio: 'sifon', diametroInicio: '2"' });
    // Viniendo del inodoro el ramal baja a 2", pero el extremo del sifón es siempre 2".
    const sif = prepararAsignacionSan({
      val: 'sif',
      fresh: { diametro: '4"' },
      prevAparato: 'san',
      nearStart: false,
    });
    expect(sif.diamRamal).toBe('2"');
    expect(sif.updates).toEqual({ accesorioFin: 'sifon', diametroFin: '2"' });
  });

  it('inodoro exige 4" de ramal (vacío o menor) y deja null cuando ya está en 4"', () => {
    expect(
      prepararAsignacionSan({
        val: 'san',
        fresh: { diametro: '2"' },
        prevAparato: null,
        nearStart: false,
      }).diamRamal,
    ).toBe('4"');
    expect(
      prepararAsignacionSan({ val: 'san', fresh: {}, prevAparato: null, nearStart: false })
        .diamRamal,
    ).toBe('4"');
    const ok = prepararAsignacionSan({
      val: 'san',
      fresh: { diametro: '4"' },
      prevAparato: null,
      nearStart: false,
    });
    expect(ok.diamRamal).toBeNull();
    expect(ok.updates).toEqual({ accesorioFin: 'codo90rmSube', diametroFin: '4"' });
  });

  it('otro aparato rellena 2" sin diámetro o viniendo del inodoro; si no, no toca', () => {
    expect(
      prepararAsignacionSan({ val: 'lvm', fresh: {}, prevAparato: null, nearStart: true })
        .diamRamal,
    ).toBe('2"');
    const desde3 = prepararAsignacionSan({
      val: 'lvm',
      fresh: { diametro: '3"' },
      prevAparato: 'san',
      nearStart: true,
    });
    expect(desde3.diamRamal).toBe('2"');
    // H-01: el extremo acompaña al ramal nuevo (2"), no hereda los 3" anteriores.
    expect(desde3.updates.diametroInicio).toBe('2"');
    expect(
      prepararAsignacionSan({
        val: 'lvm',
        fresh: { diametro: '3"' },
        prevAparato: null,
        nearStart: true,
      }).diamRamal,
    ).toBeNull();
  });

  it('H-01: inodoro de 4" → lavamanos deja ramal Y extremo en 2" en ambos sentidos', () => {
    const ini = prepararAsignacionSan({
      val: 'lvm',
      fresh: { diametro: '4"', accesorioInicio: 'codo90rmSube', diametroInicio: '4"' },
      prevAparato: 'san',
      nearStart: true,
    });
    expect(ini.diamRamal).toBe('2"');
    expect(ini.updates).toEqual({ accesorioInicio: 'codo90rmSube', diametroInicio: '2"' });

    // Flujo invertido: el codo va al fin y ahí debe quedar el 2".
    const fin = prepararAsignacionSan({
      val: 'lvm',
      fresh: { diametro: '4"', accesorioFin: 'codo90rmSube', diametroFin: '4"' },
      prevAparato: 'san',
      nearStart: false,
    });
    expect(fin.diamRamal).toBe('2"');
    expect(fin.updates).toEqual({ accesorioFin: 'codo90rmSube', diametroFin: '2"' });
  });

  it('H-01: el cambio inodoro→lavamanos también libera el glifo del extremo opuesto', () => {
    const r = prepararAsignacionSan({
      val: 'lvm',
      fresh: { diametro: '4"', accesorioFin: 'codo90rmSube', diametroFin: '4"' },
      prevAparato: 'san',
      nearStart: true,
    });
    expect(r.diamRamal).toBe('2"');
    expect(r.updates).toEqual({
      accesorioInicio: 'codo90rmSube',
      diametroInicio: '2"',
      accesorioFin: '',
      diametroFin: '',
    });
  });

  it('no muta la entrada (fresh congelado)', () => {
    const fresh = Object.freeze({
      diametro: '4"',
      accesorioFin: 'codo90rmSube',
      diametroFin: '4"',
    });
    const antes = { ...fresh };
    const r = prepararAsignacionSan({ val: 'lvm', fresh, prevAparato: 'san', nearStart: true });
    expect(r.diamRamal).toBe('2"');
    expect(fresh).toEqual(antes);
  });

  it('libera el glifo del aparato anterior en el extremo opuesto, pero no un tee', () => {
    const r = prepararAsignacionSan({
      val: 'lvm',
      fresh: { diametro: '4"', accesorioFin: 'codo90rmSube' },
      prevAparato: null,
      nearStart: true,
    });
    expect(r.updates).toEqual({
      accesorioInicio: 'codo90rmSube',
      accesorioFin: '',
      diametroFin: '',
      diametroInicio: '4"',
    });
    const tee = prepararAsignacionSan({
      val: 'lvm',
      fresh: { diametro: '4"', accesorioFin: 'tee' },
      prevAparato: null,
      nearStart: true,
    });
    expect(tee.updates.accesorioFin).toBeUndefined();
  });
});

describe('ajustarExtremoTrasDiametroEfectivo', () => {
  it('rechazo de la reducción: ramal y extremo ordinario quedan en el diámetro efectivo (4")', () => {
    const prep = prepararAsignacionSan({
      val: 'lvm',
      fresh: { diametro: '4"' },
      prevAparato: 'san',
      nearStart: true,
    });
    expect(prep.diamRamal).toBe('2"');
    const r = ajustarExtremoTrasDiametroEfectivo({
      prep,
      val: 'lvm',
      nearStart: true,
      diamEfectivo: '4"',
    });
    expect(r.diamRamalEfectivo).toBe('4"');
    expect(r.updates.diametroInicio).toBe('4"');
    // No muta el parche calculado por prepararAsignacionSan.
    expect(prep.updates.diametroInicio).toBe('2"');
  });

  it('rechazo en el fin (flujo invertido): ajusta diametroFin y no toca el inicio', () => {
    const prep = prepararAsignacionSan({
      val: 'lvm',
      fresh: { diametro: '4"' },
      prevAparato: 'san',
      nearStart: false,
    });
    const r = ajustarExtremoTrasDiametroEfectivo({
      prep,
      val: 'lvm',
      nearStart: false,
      diamEfectivo: '4"',
    });
    expect(r.updates.diametroFin).toBe('4"');
    expect(r.updates.diametroInicio).toBeUndefined();
  });

  it('aceptado (efectivo == intentado) o sin escritura de ramal: parche intacto', () => {
    const prep = prepararAsignacionSan({
      val: 'lvm',
      fresh: { diametro: '4"' },
      prevAparato: 'san',
      nearStart: true,
    });
    const ok = ajustarExtremoTrasDiametroEfectivo({
      prep,
      val: 'lvm',
      nearStart: true,
      diamEfectivo: '2"',
    });
    expect(ok.updates).toBe(prep.updates);
    expect(ok.diamRamalEfectivo).toBe('2"');

    const sinDiam = prepararAsignacionSan({
      val: 'lvm',
      fresh: { diametro: '3"' },
      prevAparato: null,
      nearStart: true,
    });
    const r2 = ajustarExtremoTrasDiametroEfectivo({
      prep: sinDiam,
      val: 'lvm',
      nearStart: true,
      diamEfectivo: '3"',
    });
    expect(r2.updates).toBe(sinDiam.updates);
    expect(r2.diamRamalEfectivo).toBeNull();
  });

  it('rechazo con sifón o inodoro: conservan su diámetro propio (2" / 4")', () => {
    const sif = prepararAsignacionSan({
      val: 'sif',
      fresh: { diametro: '4"' },
      prevAparato: 'san',
      nearStart: true,
    });
    const rSif = ajustarExtremoTrasDiametroEfectivo({
      prep: sif,
      val: 'sif',
      nearStart: true,
      diamEfectivo: '4"',
    });
    expect(rSif.diamRamalEfectivo).toBe('4"');
    expect(rSif.updates.diametroInicio).toBe('2"');

    const ino = prepararAsignacionSan({
      val: 'san',
      fresh: { diametro: '2"' },
      prevAparato: null,
      nearStart: false,
    });
    const rIno = ajustarExtremoTrasDiametroEfectivo({
      prep: ino,
      val: 'san',
      nearStart: false,
      diamEfectivo: '2"',
    });
    expect(rIno.diamRamalEfectivo).toBe('2"');
    expect(rIno.updates.diametroFin).toBe('4"');
  });
});
