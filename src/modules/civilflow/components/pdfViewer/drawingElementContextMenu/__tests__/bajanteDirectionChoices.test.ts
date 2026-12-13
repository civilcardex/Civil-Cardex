import { describe, expect, it } from 'vitest';
import {
  decideDirectionChange,
  directionOptionStates,
  type BajanteDireccionRef,
  type DireccionVertical,
  type RamalDireccionRef,
} from '../bajanteDirectionChoices.ts';

const pisos = [
  { n: 0, npt: 0 },
  { n: 1, npt: 3 },
  { n: 2, npt: 6 },
];

function bajante(over: Partial<BajanteDireccionRef> = {}): BajanteDireccionRef {
  return {
    id: 'BAN1',
    code: 'BAN1',
    net: 'san',
    recibeDeIds: [],
    desplazamientos: { P1: { dx: 2, dy: 0 } },
    ...over,
  };
}

/** Índice id→ramal como el del controlador: new Map sobrescribe, ante ids repetidos gana el último. Ej: dos RS1 -> queda el segundo. */
function indiceRamales(ramales: RamalDireccionRef[] = []) {
  return () => new Map(ramales.map((r) => [r.id, r] as const));
}

/** Getter contable para fijar cuándo pide el índice la decisión (0 = perezoso, 1 = una sola vez). Ej: "continua" -> 0 llamadas. */
function indiceContable(ramales: RamalDireccionRef[] = []) {
  let llamadas = 0;
  return {
    obtenerRamalPorId: () => {
      llamadas++;
      return new Map(ramales.map((r) => [r.id, r] as const));
    },
    llamadas: () => llamadas,
  };
}

describe('directionOptionStates', () => {
  it('montante rci (Red Contra Incendio): solo Sube activa, el resto disabled', () => {
    const states = directionOptionStates({ tipo: 'montante', net: 'rci' }, 'baja');
    expect(states).toEqual([
      { opt: 'Sube', value: 'sube', isActive: true, disabled: false },
      { opt: 'Baja', value: 'baja', isActive: false, disabled: true },
      { opt: 'Continua', value: 'continua', isActive: false, disabled: true },
    ]);
  });

  it('bajante común: activa según ghostDir y nada queda disabled', () => {
    const states = directionOptionStates({ tipo: 'bajante', net: 'san' }, 'baja');
    expect(states.map((s) => s.isActive)).toEqual([false, true, false]);
    expect(states.map((s) => s.disabled)).toEqual([false, false, false]);
  });
});

describe('decideDirectionChange: payloads', () => {
  it('sube escribe nptBase actual y nptCima máximo (npt (nivel de piso topografico))', () => {
    const el = bajante();
    const d = decideDirectionChange({
      element: el,
      opt: 'sube',
      obtenerRamalPorId: indiceRamales(),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(d).toEqual({
      ok: true,
      updates: {
        direccion: 'sube',
        nptBase: 3,
        nptCima: 6,
        desplazamientos: { P1: { dx: 2, dy: 0 } },
      },
    });
    if (d.ok) expect(d.updates.desplazamientos).not.toBe(el.desplazamientos);
  });

  it('baja escribe nptBase mínimo y nptCima actual', () => {
    const d = decideDirectionChange({
      element: bajante(),
      opt: 'baja',
      obtenerRamalPorId: indiceRamales(),
      pisos,
      selectedNivel: 2,
      bajaPermitida: true,
    });
    expect(d).toEqual({
      ok: true,
      updates: {
        direccion: 'baja',
        nptBase: 0,
        nptCima: 6,
        desplazamientos: { P1: { dx: 2, dy: 0 } },
      },
    });
  });

  it('continua solo cambia la dirección (con copia de desplazamientos)', () => {
    const d = decideDirectionChange({
      element: bajante(),
      opt: 'continua',
      obtenerRamalPorId: indiceRamales(),
      pisos,
      selectedNivel: 1,
      bajaPermitida: false,
    });
    expect(d).toEqual({
      ok: true,
      updates: { direccion: 'continua', desplazamientos: { P1: { dx: 2, dy: 0 } } },
    });
  });

  it('selectedNivel null -> npt actual 0', () => {
    const d = decideDirectionChange({
      element: bajante(),
      opt: 'sube',
      obtenerRamalPorId: indiceRamales(),
      pisos,
      selectedNivel: null,
      bajaPermitida: true,
    });
    expect(d.ok && d.updates.nptBase).toBe(0);
  });
});

describe('decideDirectionChange: bloqueos', () => {
  it('sube con origenId bloquea (original de asociación entre pisos)', () => {
    const d = decideDirectionChange({
      element: bajante({ origenId: '9|BAN1' }),
      opt: 'sube',
      obtenerRamalPorId: indiceRamales(),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(d).toEqual({
      ok: false,
      alert: {
        title: 'Dirección no permitida',
        message:
          'Este bajante es el original de una asociación entre pisos: solo admite "Baja" o "Continua".',
      },
    });
  });

  it('baja sin piso debajo (bajaPermitida false) bloquea solo en baja', () => {
    const el = bajante();
    const dBaja = decideDirectionChange({
      element: el,
      opt: 'baja',
      obtenerRamalPorId: indiceRamales(),
      pisos,
      selectedNivel: 0,
      bajaPermitida: false,
    });
    expect(dBaja.ok).toBe(false);
    if (!dBaja.ok) {
      expect(dBaja.alert.title).toBe('Dirección no permitida');
      expect(dBaja.alert.message).toContain('último nivel');
    }
    const dSube = decideDirectionChange({
      element: el,
      opt: 'sube',
      obtenerRamalPorId: indiceRamales(),
      pisos,
      selectedNivel: 0,
      bajaPermitida: false,
    });
    expect(dSube.ok).toBe(true);
  });

  it('sube bloquea si un ramal llega por su fin; vent y asociado bypassan', () => {
    const ramal: RamalDireccionRef = { id: 'RS1', net: 'san', fin: 'BAN1', ini: 'lav' };
    const el = bajante({ recibeDeIds: ['RS1'] });
    const bloqueado = decideDirectionChange({
      element: el,
      opt: 'sube',
      obtenerRamalPorId: indiceRamales([ramal]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(bloqueado.ok).toBe(false);
    if (!bloqueado.ok) {
      expect(bloqueado.alert.title).toBe('Dirección de flujo inconsistente');
      expect(bloqueado.alert.message).toContain('llega a este bajante');
    }
    const vent = decideDirectionChange({
      element: bajante({ net: 'vent', recibeDeIds: ['RS1'] }),
      opt: 'sube',
      obtenerRamalPorId: indiceRamales([{ ...ramal, net: 'vent' }]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(vent.ok).toBe(true);
    const asociado = decideDirectionChange({
      element: bajante({ recibeDeIds: ['RS1'], descargaEnId: '8|BAN9' }),
      opt: 'sube',
      obtenerRamalPorId: indiceRamales([ramal]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(asociado.ok).toBe(true);
    const otraRed = decideDirectionChange({
      element: el,
      opt: 'sube',
      obtenerRamalPorId: indiceRamales([{ ...ramal, net: 'll' }]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(otraRed.ok).toBe(true);
  });

  it('baja bloquea si un ramal sale por su ini; vent bypassa', () => {
    const ramal: RamalDireccionRef = { id: 'RS1', net: 'san', ini: 'BAN1', fin: 'wc' };
    const bloqueado = decideDirectionChange({
      element: bajante({ recibeDeIds: ['RS1'] }),
      opt: 'baja',
      obtenerRamalPorId: indiceRamales([ramal]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(bloqueado.ok).toBe(false);
    if (!bloqueado.ok) expect(bloqueado.alert.message).toContain('sale de este bajante');
    const vent = decideDirectionChange({
      element: bajante({ net: 'vent', recibeDeIds: ['RS1'] }),
      opt: 'baja',
      obtenerRamalPorId: indiceRamales([{ ...ramal, net: 'vent' }]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(vent.ok).toBe(true);
  });
});

// Lo observable sin montar componente+motor es cuántas veces la decisión pide el índice:
// 0 = perezoso (ninguna rama lo crea), 1 = una sola vez por decisión. Que el controlador
// construya el Map una sola vez lo fija su caché compartida (decisión + resincronización
// del montante comparten el mismo obtenerRamalPorId); contarlo ahí exigiría un harness
// frágil de componente y motor, así que ese conteo queda declarado, no simulado.
describe('decideDirectionChange: índice perezoso', () => {
  const llegante: RamalDireccionRef = { id: 'RS1', net: 'san', fin: 'BAN1', ini: 'lav' };
  const saliente: RamalDireccionRef = { id: 'RS1', net: 'san', ini: 'BAN1', fin: 'wc' };

  const sinConsulta: Array<{
    nombre: string;
    element: BajanteDireccionRef;
    opt: DireccionVertical;
    bajaPermitida: boolean;
    ramales: RamalDireccionRef[];
  }> = [
    {
      nombre: 'continua no consulta ramales aunque uno llegue',
      element: bajante({ recibeDeIds: ['RS1'] }),
      opt: 'continua',
      bajaPermitida: false,
      ramales: [llegante],
    },
    {
      nombre: 'sube con origenId sale antes de consultar',
      element: bajante({ origenId: '9|BAN1', recibeDeIds: ['RS1'] }),
      opt: 'sube',
      bajaPermitida: true,
      ramales: [llegante],
    },
    {
      nombre: 'baja sin piso debajo sale antes de consultar',
      element: bajante({ recibeDeIds: ['RS1'] }),
      opt: 'baja',
      bajaPermitida: false,
      ramales: [saliente],
    },
    {
      nombre: 'sube en vent no consulta',
      element: bajante({ net: 'vent', recibeDeIds: ['RS1'] }),
      opt: 'sube',
      bajaPermitida: true,
      ramales: [{ ...llegante, net: 'vent' }],
    },
    {
      nombre: 'sube asociado no consulta',
      element: bajante({ recibeDeIds: ['RS1'], descargaEnId: '8|BAN9' }),
      opt: 'sube',
      bajaPermitida: true,
      ramales: [llegante],
    },
    {
      nombre: 'baja en vent no consulta',
      element: bajante({ net: 'vent', recibeDeIds: ['RS1'] }),
      opt: 'baja',
      bajaPermitida: true,
      ramales: [{ ...saliente, net: 'vent' }],
    },
    {
      nombre: 'baja asociado no consulta',
      element: bajante({ recibeDeIds: ['RS1'], descargaEnId: '8|BAN9' }),
      opt: 'baja',
      bajaPermitida: true,
      ramales: [saliente],
    },
    {
      nombre: 'sube sin ramales recibidos no consulta',
      element: bajante(),
      opt: 'sube',
      bajaPermitida: true,
      ramales: [llegante],
    },
    {
      nombre: 'baja sin ramales recibidos no consulta',
      element: bajante(),
      opt: 'baja',
      bajaPermitida: true,
      ramales: [saliente],
    },
  ];

  for (const caso of sinConsulta) {
    it(`no pide el índice: ${caso.nombre}`, () => {
      const idx = indiceContable(caso.ramales);
      decideDirectionChange({
        element: caso.element,
        opt: caso.opt,
        obtenerRamalPorId: idx.obtenerRamalPorId,
        pisos,
        selectedNivel: 1,
        bajaPermitida: caso.bajaPermitida,
      });
      expect(idx.llamadas()).toBe(0);
    });
  }

  it('pide el índice una sola vez al consultar llegada (sube) aunque haya varios ids', () => {
    const idx = indiceContable([llegante]);
    const d = decideDirectionChange({
      element: bajante({ recibeDeIds: ['RS9', 'RS1'] }),
      opt: 'sube',
      obtenerRamalPorId: idx.obtenerRamalPorId,
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(d.ok).toBe(false);
    expect(idx.llamadas()).toBe(1);
  });

  it('pide el índice una sola vez al consultar salida (baja) aunque no bloquee', () => {
    const idx = indiceContable([{ ...saliente, ini: 'OTRO' }]);
    const d = decideDirectionChange({
      element: bajante({ recibeDeIds: ['RS1'] }),
      opt: 'baja',
      obtenerRamalPorId: idx.obtenerRamalPorId,
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(d.ok).toBe(true);
    expect(idx.llamadas()).toBe(1);
  });

  it('busca solo por los ids recibidos, no por todo el índice', () => {
    const d = decideDirectionChange({
      element: bajante({ recibeDeIds: ['RS9'] }),
      opt: 'sube',
      obtenerRamalPorId: indiceRamales([llegante]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(d.ok).toBe(true);
  });

  it('ante ids repetidos gana el último: llegada en sube', () => {
    const primero: RamalDireccionRef = { id: 'RS1', net: 'san', fin: 'BAN1', label: 'Primero' };
    const ultimoQueNoLlega: RamalDireccionRef = {
      id: 'RS1',
      net: 'san',
      fin: 'OTRO',
      label: 'Último',
    };
    const pasa = decideDirectionChange({
      element: bajante({ recibeDeIds: ['RS1'] }),
      opt: 'sube',
      obtenerRamalPorId: indiceRamales([primero, ultimoQueNoLlega]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(pasa.ok).toBe(true);

    const ultimoQueLlega: RamalDireccionRef = { ...ultimoQueNoLlega, fin: 'BAN1' };
    const bloqueado = decideDirectionChange({
      element: bajante({ recibeDeIds: ['RS1'] }),
      opt: 'sube',
      obtenerRamalPorId: indiceRamales([{ ...primero, fin: 'OTRO' }, ultimoQueLlega]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(bloqueado.ok).toBe(false);
    if (!bloqueado.ok) expect(bloqueado.alert.message).toContain('Último');
  });

  it('ante ids repetidos gana el último: salida en baja', () => {
    const primero: RamalDireccionRef = { id: 'RS1', net: 'san', ini: 'BAN1', label: 'Primero' };
    const ultimoQueNoSale: RamalDireccionRef = {
      id: 'RS1',
      net: 'san',
      ini: 'OTRO',
      label: 'Último',
    };
    const pasa = decideDirectionChange({
      element: bajante({ recibeDeIds: ['RS1'] }),
      opt: 'baja',
      obtenerRamalPorId: indiceRamales([primero, ultimoQueNoSale]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(pasa.ok).toBe(true);

    const ultimoQueSale: RamalDireccionRef = { ...ultimoQueNoSale, ini: 'BAN1' };
    const bloqueado = decideDirectionChange({
      element: bajante({ recibeDeIds: ['RS1'] }),
      opt: 'baja',
      obtenerRamalPorId: indiceRamales([{ ...primero, ini: 'OTRO' }, ultimoQueSale]),
      pisos,
      selectedNivel: 1,
      bajaPermitida: true,
    });
    expect(bloqueado.ok).toBe(false);
    if (!bloqueado.ok) expect(bloqueado.alert.message).toContain('Último');
  });
});
