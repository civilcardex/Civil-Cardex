import { describe, expect, it } from 'vitest';
import {
  creationChoicesAtEndpoint,
  decideAccessoryChange,
  diamListForRamal,
  type RamalAccesorioRef,
} from '../bajanteConnectionChoices.ts';

const epFin = { idx: 1, x: 10, y: 0 };
const epInicio = { idx: 0, x: 0, y: 0 };

function ramalSan(over: Partial<RamalAccesorioRef> = {}): RamalAccesorioRef {
  return {
    net: 'san',
    diametro: '3"',
    material: '',
    pts: [
      [0, 0],
      [10, 0],
    ],
    accesorioInicio: '',
    accesorioFin: '',
    aparatoInicio: '',
    aparatoFin: '',
    ...over,
  };
}

function decide(over: Partial<Parameters<typeof decideAccessoryChange>[0]> = {}) {
  return decideAccessoryChange({
    val: 'codo90rm',
    ramal: ramalSan(),
    liveRamal: null,
    ep: epFin,
    bajantes: [],
    hasVentTeeAtPoint: false,
    polarityEnabled: true,
    ...over,
  });
}

describe('creationChoicesAtEndpoint', () => {
  const ramalLibre = { accesorioInicio: '', accesorioFin: '', aparatoInicio: '', aparatoFin: '' };

  it('red fuera de supNets -> null (panel oculto)', () => {
    expect(
      creationChoicesAtEndpoint({ net: 'ep', ep: epFin, bajantes: [], ramal: ramalLibre }),
    ).toBeNull();
  });

  it('san (Sanitaria) ofrece bajante BAN; af (Agua Fria) solo montante MAF', () => {
    expect(
      creationChoicesAtEndpoint({ net: 'san', ep: epFin, bajantes: [], ramal: ramalLibre }),
    ).toEqual([
      {
        bmLabel: 'bajante',
        isMon: false,
        pfx: 'BAN',
        fieldAcc: 'accesorioFin',
        fieldApp: 'aparatoFin',
      },
    ]);
    expect(
      creationChoicesAtEndpoint({ net: 'af', ep: epInicio, bajantes: [], ramal: ramalLibre })?.map(
        (c) => [c.bmLabel, c.pfx],
      ),
    ).toEqual([['montante', 'MAF']]);
  });

  it('bajante existente a <0,5 px en la misma red bloquea; a 0,6 px u otra red no', () => {
    const cerca = [{ x: 10.4, y: 0, net: 'san' }];
    expect(
      creationChoicesAtEndpoint({ net: 'san', ep: epFin, bajantes: cerca, ramal: ramalLibre }),
    ).toEqual([]);
    const lejos = [{ x: 10.6, y: 0, net: 'san' }];
    expect(
      creationChoicesAtEndpoint({ net: 'san', ep: epFin, bajantes: lejos, ramal: ramalLibre }),
    ).toHaveLength(1);
    const otraRed = [{ x: 10, y: 0, net: 'll' }];
    expect(
      creationChoicesAtEndpoint({ net: 'san', ep: epFin, bajantes: otraRed, ramal: ramalLibre }),
    ).toHaveLength(1);
  });

  it('extremo ocupado por accesorio o aparato -> sin opciones', () => {
    expect(
      creationChoicesAtEndpoint({
        net: 'san',
        ep: epFin,
        bajantes: [],
        ramal: { ...ramalLibre, accesorioFin: 'codo90rm' },
      }),
    ).toEqual([]);
    expect(
      creationChoicesAtEndpoint({
        net: 'san',
        ep: epInicio,
        bajantes: [],
        ramal: { ...ramalLibre, aparatoInicio: 'lav' },
      }),
    ).toEqual([]);
  });
});

describe('diamListForRamal', () => {
  it('san (Sanitaria) siempre PVC-S aunque el material sea otro', () => {
    expect(diamListForRamal({ net: 'san', material: 'Cobre rígido' }).map((d) => d.n)).toEqual([
      '2"',
      '3"',
      '4"',
      '6"',
    ]);
  });

  it('af (Agua Fria) usa el material del ramal; sin material -> []', () => {
    expect(diamListForRamal({ net: 'af', material: 'Cobre rígido' }).map((d) => d.n)).toContain(
      '1/2"',
    );
    expect(diamListForRamal({ net: 'af', material: '' })).toEqual([]);
  });
});

describe('decideAccessoryChange: orden de prioridad', () => {
  it('aparato existente gana a bajante en el punto y a diámetro', () => {
    const d = decide({
      val: 'codoReventilado',
      ramal: ramalSan({ aparatoFin: 'lav', diametro: '2"' }),
      bajantes: [{ id: 'BAN1', code: 'BAN1', tipo: 'bajante', net: 'san', x: 10, y: 0 }],
    });
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.alert.title).toBe('Aparato existente');
  });

  it('bajante en el extremo gana a la validación de diámetro', () => {
    const d = decide({
      val: 'codoReventilado',
      ramal: ramalSan({ diametro: '2"' }),
      bajantes: [{ id: 'BAN1', code: 'BAN1', tipo: 'bajante', net: 'san', x: 10, y: 0 }],
    });
    expect(d.ok).toBe(false);
    if (!d.ok) {
      expect(d.alert.title).toBe('Elemento existente');
      expect(d.alert.message).toContain('bajante (BAN1)');
    }
  });

  it('codoReventilado fuera de 3"-4" bloquea; 3" pasa ese filtro', () => {
    const chico = decide({ val: 'codoReventilado', ramal: ramalSan({ diametro: '2"' }) });
    expect(chico.ok).toBe(false);
    if (!chico.ok) expect(chico.alert.title).toBe('Diámetro no permitido');
    const grande = decide({ val: 'codoReventilado', ramal: ramalSan({ diametro: '6"' }) });
    expect(grande.ok).toBe(false);
  });

  it('codoReventilado que recibe flujo (fin en san (Sanitaria)) bloquea; en inicio pasa', () => {
    const recibe = decide({ val: 'codoReventilado', ep: epFin });
    expect(recibe.ok).toBe(false);
    if (!recibe.ok) expect(recibe.alert.title).toBe('Codo reventilado no puede recibir flujo');
    const ok = decide({ val: 'codoReventilado', ep: epInicio });
    expect(ok).toEqual({
      ok: true,
      updates: { accesorioInicio: 'codoReventilado', diametroInicio: '3"' },
      useFieldAcc: 'accesorioInicio',
      useFieldDiam: 'diametroInicio',
      useIsStart: true,
      oldVal: '',
    });
  });

  it('polaridad: codoSube en el fin bloquea, el bypass tee vent lo deja pasar', () => {
    const mal = decide({ val: 'codo90rmSube', ep: epFin });
    expect(mal.ok).toBe(false);
    if (!mal.ok) {
      expect(mal.alert.title).toBe('Polaridad de codo incorrecta');
      expect(mal.alert.message).toContain('solo puede entregar flujo');
    }
    const tee = decide({ val: 'codo90rmSube', ep: epFin, hasVentTeeAtPoint: true });
    expect(tee.ok).toBe(true);
  });

  it('polaridad baja: mensaje de recepción; el ramal vivo manda sobre el snapshot', () => {
    const mal = decide({ val: 'codo90rmBaja', ep: epInicio });
    expect(mal.ok).toBe(false);
    if (!mal.ok) expect(mal.alert.message).toContain('solo puede recibir flujo');
    // Snapshot pasaría (flujo arranca en inicio), pero el vivo está invertido -> bloquea.
    const vivo = decide({
      val: 'codo90rmSube',
      ep: epInicio,
      liveRamal: {
        pts: [
          [0, 0],
          [10, 0],
        ],
        _tribReversed: true,
        net: 'san',
      },
    });
    expect(vivo.ok).toBe(false);
  });

  it('polarityEnabled false salta la polaridad (sin motor, como antes)', () => {
    const d = decide({ val: 'codo90rmSube', ep: epFin, polarityEnabled: false });
    expect(d.ok).toBe(true);
  });
});

describe('decideAccessoryChange: redirect, llave, herencia y limpieza', () => {
  it('sifón en el fin se redirige al inicio libre y hereda el diámetro', () => {
    const d = decide({ val: 'sifon', ep: epFin });
    expect(d).toEqual({
      ok: true,
      updates: { accesorioInicio: 'sifon', diametroInicio: '3"' },
      useFieldAcc: 'accesorioInicio',
      useFieldDiam: 'diametroInicio',
      useIsStart: true,
      oldVal: '',
    });
  });

  it('sifón sin diámetro del ramal fija 2"', () => {
    const d = decide({ val: 'sifon', ep: epFin, ramal: ramalSan({ diametro: '' }) });
    expect(d.ok && d.updates).toEqual({
      accesorioInicio: 'sifon',
      diametroInicio: '',
      diametro: '2"',
    });
  });

  it('sifón con el inicio ocupado bloquea', () => {
    const d = decide({ val: 'sifon', ep: epFin, ramal: ramalSan({ accesorioInicio: 'codo90rm' }) });
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.alert.title).toBe('Revisar ubicación del sifón');
  });

  it('llaveTerminal exige el fin (no inicio)', () => {
    const mal = decide({ val: 'llaveTerminal', ep: epInicio });
    expect(mal.ok).toBe(false);
    if (!mal.ok) expect(mal.alert.title).toBe('Revisar ubicación llave terminal');
    const bien = decide({ val: 'teeLlaveTerminal', ep: epFin });
    expect(bien.ok && bien.updates).toEqual({
      accesorioFin: 'teeLlaveTerminal',
      diametroFin: '3"',
    });
  });

  it('herencia de diámetro solo cuando el campo estaba vacío', () => {
    const sinPrevio = decide({
      val: 'codo90rm',
      ramal: ramalSan({ net: 'af', material: 'Cobre rígido', diametro: '1/2"' }),
    });
    expect(sinPrevio.ok && sinPrevio.updates).toEqual({
      accesorioFin: 'codo90rm',
      diametroFin: '1/2"',
    });
    const conPrevio = decide({
      val: 'codo90rm',
      ramal: ramalSan({ accesorioFin: 'teeX' }),
    });
    expect(conPrevio.ok && conPrevio.updates).toEqual({ accesorioFin: 'codo90rm' });
    if (conPrevio.ok) expect(conPrevio.oldVal).toBe('teeX');
  });

  it('val vacío (limpiar) bypassa los bloqueos del primer filtro', () => {
    const d = decide({
      val: '',
      ramal: ramalSan({ aparatoFin: 'lav', accesorioFin: 'codo90rm' }),
      bajantes: [{ id: 'BAN1', code: 'BAN1', tipo: 'bajante', net: 'san', x: 10, y: 0 }],
    });
    expect(d.ok && d.updates).toEqual({ accesorioFin: '' });
    if (d.ok) expect(d.oldVal).toBe('codo90rm');
  });
});
