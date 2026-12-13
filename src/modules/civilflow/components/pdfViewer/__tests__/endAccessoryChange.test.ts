import { describe, it, expect } from 'vitest';
import { prepararCambioExtremo, type PrepararCambioExtremoInput } from '../endAccessoryChange.ts';

const DIAMS = [{ n: '1/2" — 13 mm' }, { n: '2" — 50 mm' }, { n: '4" — 100 mm' }];

function prepCinco(over: Partial<PrepararCambioExtremoInput> = {}): PrepararCambioExtremoInput {
  return {
    net: 'af',
    field: 'accesorioInicio',
    val: 'tee',
    selElement: { net: 'af', diametro: '1/2" — 13 mm', accesorioInicio: '' },
    diamList: DIAMS,
    esCodoNivelPermitido: true,
    esVentTee: false,
    polaridadOk: true,
    ...over,
  };
}

describe('prepararCambioExtremo — diámetros del extremo nuevo', () => {
  it('sifón siempre 2" aunque el ramal tenga otro diámetro', () => {
    const r = prepararCambioExtremo(
      prepCinco({
        net: 'san',
        val: 'sifon',
        selElement: { net: 'san', diametro: '4" — 100 mm', accesorioInicio: '' },
      }),
    );
    expect(r).toMatchObject({ ok: true, valor: 'sifon', oldVal: '' });
    if (!r.ok) throw new Error('debía ser ok');
    expect(r.updates.diametroInicio).toBe('2"');
    expect(r.updates.diametro).toBeUndefined();
  });

  it('otro accesorio nuevo hereda el diámetro del ramal', () => {
    const r = prepararCambioExtremo(prepCinco());
    if (!r.ok) throw new Error('debía ser ok');
    expect(r.updates).toEqual({ accesorioInicio: 'tee', diametroInicio: '1/2" — 13 mm' });
  });

  it('sin diámetro heredable cae a 2" — 50 mm y lo propaga al ramal vacío', () => {
    const r = prepararCambioExtremo(
      prepCinco({
        selElement: { net: 'af', diametro: '', accesorioInicio: '' },
      }),
    );
    if (!r.ok) throw new Error('debía ser ok');
    expect(r.updates.diametroInicio).toBe('2" — 50 mm');
    expect(r.updates.diametro).toBe('2" — 50 mm');
  });

  it('propaga el diámetro del accesorio al ramal si este estaba vacío (sifón 2")', () => {
    const r = prepararCambioExtremo(
      prepCinco({
        net: 'san',
        val: 'sifon',
        selElement: { net: 'san', accesorioInicio: '' },
      }),
    );
    if (!r.ok) throw new Error('debía ser ok');
    expect(r.updates.diametroInicio).toBe('2"');
    expect(r.updates.diametro).toBe('2"');
  });

  it('reemplazo (!oldVal falso) NO toca el diámetro del accesorio ni lo propaga', () => {
    const r = prepararCambioExtremo(
      prepCinco({
        val: 'yee',
        selElement: { net: 'af', accesorioInicio: 'tee' },
      }),
    );
    if (!r.ok) throw new Error('debía ser ok');
    expect(r.updates).toEqual({ accesorioInicio: 'yee' });
  });

  it('quitar (val vacío) solo limpia el campo, sin diámetros', () => {
    const r = prepararCambioExtremo(
      prepCinco({
        val: '',
        selElement: { net: 'af', diametro: '2" — 50 mm', accesorioInicio: 'tee' },
      }),
    );
    if (!r.ok) throw new Error('debía ser ok');
    expect(r.valor).toBe('');
    expect(r.updates).toEqual({ accesorioInicio: '' });
  });
});

describe('prepararCambioExtremo — rci (Red Contra Incendio) NF', () => {
  it('rociador nuevo (sin accesorio previo) nace NF', () => {
    const r = prepararCambioExtremo(
      prepCinco({
        net: 'rci',
        val: 'rociador',
        selElement: { net: 'rci', diametro: '2" — 50 mm', accesorioInicio: '' },
      }),
    );
    if (!r.ok) throw new Error('debía ser ok');
    expect(r.valor).toBe('rociadorNF');
  });

  it('reemplazar OTRO accesorio por rociador también nace NF', () => {
    const r = prepararCambioExtremo(
      prepCinco({
        net: 'rci',
        val: 'rociador',
        selElement: { net: 'rci', diametro: '2" — 50 mm', accesorioInicio: 'codo90rmSube' },
      }),
    );
    if (!r.ok) throw new Error('debía ser ok');
    expect(r.valor).toBe('rociadorNF');
  });

  it('cambiar de tipo un rociador EXISTENTE conserva su estado (sin NF añadido)', () => {
    const r = prepararCambioExtremo(
      prepCinco({
        net: 'rci',
        val: 'rociadorMontante',
        selElement: { net: 'rci', diametro: '2" — 50 mm', accesorioInicio: 'rociador#2' },
      }),
    );
    if (!r.ok) throw new Error('debía ser ok');
    expect(r.valor).toBe('rociadorMontante');
    expect(r.oldVal).toBe('rociador#2');
  });

  it('fuera de rci el valor pasa tal cual, aunque sea rociador', () => {
    const r = prepararCambioExtremo(prepCinco({ val: 'rociador' }));
    if (!r.ok) throw new Error('debía ser ok');
    expect(r.valor).toBe('rociador');
  });
});

describe('prepararCambioExtremo — rechazos', () => {
  it('sifón san (Sanitaria) en Fin se rechaza; en Inicio pasa', () => {
    const fin = prepararCambioExtremo(
      prepCinco({
        net: 'san',
        field: 'accesorioFin',
        val: 'sifon',
        selElement: { net: 'san', accesorioFin: '' },
      }),
    );
    expect(fin).toEqual({
      ok: false,
      titulo: 'Revisar ubicación del sifón',
      mensaje: 'El sifón no puede recibir flujo.',
    });
    const inicio = prepararCambioExtremo(
      prepCinco({ net: 'san', val: 'sifon', selElement: { net: 'san', accesorioInicio: '' } }),
    );
    expect(inicio.ok).toBe(true);
  });

  it('llave terminal / tee con llave en Inicio se rechaza; en Fin pasa', () => {
    for (const val of ['llaveTerminal', 'teeLlaveTerminal']) {
      const r = prepararCambioExtremo(prepCinco({ val }));
      expect(r).toMatchObject({ ok: false, titulo: 'Revisar ubicación llave terminal' });
      const fin = prepararCambioExtremo(
        prepCinco({
          field: 'accesorioFin',
          val,
          selElement: { net: 'af', accesorioFin: '' },
        }),
      );
      expect(fin.ok).toBe(true);
    }
  });

  it('codo de nivel no permitido manda sobre la polaridad', () => {
    const r = prepararCambioExtremo(
      prepCinco({ val: 'codoSube', esCodoNivelPermitido: false, polaridadOk: false }),
    );
    expect(r).toMatchObject({ ok: false, titulo: 'Codo de nivel no permitido aquí' });
  });

  it('tee de ventilación salta la polaridad; sin tee la polaridad mala rechaza (sube vs baja)', () => {
    const tee = prepararCambioExtremo(
      prepCinco({ val: 'codoSube', esVentTee: true, polaridadOk: false }),
    );
    expect(tee.ok).toBe(true);
    const sube = prepararCambioExtremo(prepCinco({ val: 'codo90rmSube', polaridadOk: false }));
    expect(sube).toMatchObject({ ok: false, titulo: 'Polaridad de codo incorrecta' });
    if (sube.ok) throw new Error('debía rechazar');
    expect(sube.mensaje).toContain('cola de la flecha');
    const baja = prepararCambioExtremo(prepCinco({ val: 'codo90rmBaja', polaridadOk: false }));
    if (baja.ok) throw new Error('debía rechazar');
    expect(baja.mensaje).toContain('cabeza de la flecha');
  });
});
