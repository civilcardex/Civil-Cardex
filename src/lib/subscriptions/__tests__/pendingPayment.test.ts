import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLAVE_PAGO_PENDIENTE,
  DESCARTABLE_DESDE_MS,
  VIDA_PAGO_MS,
  guardarPagoPendiente,
  leerPagoPendiente,
  limpiarPagoPendiente,
  sePuedeDescartar,
} from '../pendingPayment.ts';

/** Unitario de la orden de pago viva (pendientePayment): guardar/leer/expirar/validar/
 *  descartar. localStorage lo provee el entorno (jsdom) o el MemStorage de vitest.setup.ts. */

const BASE = {
  referencia: 'REF-42',
  modulos: ['flow', 'manage'] as ('flow' | 'manage')[],
  periodo: 'semestral' as const,
};

beforeEach(() => {
  limpiarPagoPendiente('u-1');
  limpiarPagoPendiente('u-2');
  limpiarPagoPendiente();
});

describe('guardarPagoPendiente / leerPagoPendiente (ida y vuelta)', () => {
  it('guarda y lee la misma orden (referencia, modulos, periodo, guardadoEn)', () => {
    expect(guardarPagoPendiente(BASE)).toBe(true);
    const leido = leerPagoPendiente();
    expect(leido?.referencia).toBe('REF-42');
    expect(leido?.modulos).toEqual(['flow', 'manage']);
    expect(leido?.periodo).toBe('semestral');
    expect(typeof leido?.guardadoEn).toBe('number');
  });

  it('sin orden devuelve null', () => {
    expect(leerPagoPendiente()).toBeNull();
  });

  it('guardar dos veces pisa la orden anterior (solo importa la última)', () => {
    guardarPagoPendiente(BASE);
    guardarPagoPendiente({ referencia: 'REF-NUEVA', modulos: ['manage'], periodo: 'anual' });
    const leido = leerPagoPendiente();
    expect(leido?.referencia).toBe('REF-NUEVA');
    expect(leido?.modulos).toEqual(['manage']);
  });

  it('modulos VACÍO es válido (referencia que llegó de otro navegador)', () => {
    guardarPagoPendiente({ referencia: 'REF-X', modulos: [], periodo: 'mensual' });
    expect(leerPagoPendiente()?.referencia).toBe('REF-X');
  });
});

describe('expiración (7 días)', () => {
  it('orden dentro de la ventana se lee; pasado VIDA_PAGO_MS se borra y da null', () => {
    guardarPagoPendiente(BASE);
    const guardadoEn = leerPagoPendiente()!.guardadoEn;
    expect(leerPagoPendiente(guardadoEn + VIDA_PAGO_MS - 60_000)).not.toBeNull();
    expect(leerPagoPendiente(guardadoEn + VIDA_PAGO_MS + 60_000)).toBeNull();
    expect(leerPagoPendiente(guardadoEn)).toBeNull(); // ya no está en storage
  });

  it('guardadoEn no numérico invalida la orden entera', () => {
    localStorage.setItem(CLAVE_PAGO_PENDIENTE, JSON.stringify({ ...BASE, guardadoEn: 'ayer' }));
    expect(leerPagoPendiente()).toBeNull();
  });
});

describe('validación estricta al leer (corrupto / referencia / modulos / periodo)', () => {
  const escribir = (v: unknown) => localStorage.setItem(CLAVE_PAGO_PENDIENTE, JSON.stringify(v));

  it('JSON corrupto → null y borrado', () => {
    localStorage.setItem(CLAVE_PAGO_PENDIENTE, '{no es json');
    expect(leerPagoPendiente()).toBeNull();
    expect(localStorage.getItem(CLAVE_PAGO_PENDIENTE)).toBeNull();
  });

  it('no-objeto (array/string/número) → null', () => {
    escribir(['REF-42']);
    expect(leerPagoPendiente()).toBeNull();
    escribir('REF-42');
    expect(leerPagoPendiente()).toBeNull();
  });

  it('referencia vacía o sin referencia → null (la clave es la referencia)', () => {
    escribir({ ...BASE, guardadoEn: Date.now(), referencia: '   ' });
    expect(leerPagoPendiente()).toBeNull();
    escribir({ ...BASE, guardadoEn: Date.now(), referencia: undefined });
    expect(leerPagoPendiente()).toBeNull();
  });

  it('referencia más larga que 100 → null', () => {
    escribir({ ...BASE, guardadoEn: Date.now(), referencia: 'x'.repeat(101) });
    expect(leerPagoPendiente()).toBeNull();
  });

  it('modulos desconocidos se filtran (y vacío queda permitido)', () => {
    escribir({ ...BASE, guardadoEn: Date.now(), modulos: ['flow', 'structure'] });
    expect(leerPagoPendiente()?.modulos).toEqual(['flow']);
    escribir({ ...BASE, guardadoEn: Date.now(), modulos: ['structure'] });
    expect(leerPagoPendiente()?.modulos).toEqual([]);
  });

  it('modulos repetidos se deduplican', () => {
    escribir({ ...BASE, guardadoEn: Date.now(), modulos: ['flow', 'flow'] });
    expect(leerPagoPendiente()?.modulos).toEqual(['flow']);
  });

  it('periodo fuera del catálogo → null', () => {
    escribir({ ...BASE, guardadoEn: Date.now(), periodo: 'trimestral' });
    expect(leerPagoPendiente()).toBeNull();
  });
});

describe('limpiarPagoPendiente', () => {
  it('borra y deja de haber orden; idempotente', () => {
    guardarPagoPendiente(BASE);
    limpiarPagoPendiente();
    expect(leerPagoPendiente()).toBeNull();
    expect(() => limpiarPagoPendiente()).not.toThrow();
  });

  it('condicional por referencia: no borra otra orden guardada después (otra pestaña)', () => {
    guardarPagoPendiente(BASE, 'u-1'); // REF-42
    guardarPagoPendiente({ referencia: 'REF-B', modulos: ['manage'], periodo: 'anual' }, 'u-1');
    limpiarPagoPendiente('u-1', 'REF-42');
    expect(leerPagoPendiente(Date.now(), 'u-1')?.referencia).toBe('REF-B');
    limpiarPagoPendiente('u-1', 'REF-B');
    expect(leerPagoPendiente(Date.now(), 'u-1')).toBeNull();
  });

  it('condicional comprueba CADA clave por separado y no migra la histórica', () => {
    guardarPagoPendiente(BASE, 'u-1'); // REF-42 en la clave de la cuenta
    guardarPagoPendiente({ referencia: 'REF-LEGADO', modulos: ['manage'], periodo: 'anual' });
    limpiarPagoPendiente('u-1', 'REF-42');
    expect(localStorage.getItem(`${CLAVE_PAGO_PENDIENTE}_u-1`)).toBeNull();
    // La histórica sigue en SU clave, intacta (leer por cuenta la migraría: se mira el raw).
    const legada = () => JSON.parse(localStorage.getItem(CLAVE_PAGO_PENDIENTE) ?? '{}').referencia;
    expect(legada()).toBe('REF-LEGADO');
    // Una referencia que no coincide en ninguna clave no borra nada.
    limpiarPagoPendiente('u-1', 'REF-OTRA');
    expect(legada()).toBe('REF-LEGADO');
    limpiarPagoPendiente('u-1', 'REF-LEGADO');
    expect(localStorage.getItem(CLAVE_PAGO_PENDIENTE)).toBeNull();
  });

  it('sin referencia conserva la limpieza incondicional histórica (cuenta + histórica)', () => {
    guardarPagoPendiente(BASE, 'u-1');
    guardarPagoPendiente({ referencia: 'REF-LEGADO', modulos: ['manage'], periodo: 'anual' });
    limpiarPagoPendiente('u-1');
    expect(localStorage.getItem(`${CLAVE_PAGO_PENDIENTE}_u-1`)).toBeNull();
    expect(localStorage.getItem(CLAVE_PAGO_PENDIENTE)).toBeNull();
  });

  it('con referencia ajena NO borra ni la de la cuenta ni la histórica; sin referencia borra ambas', () => {
    guardarPagoPendiente(BASE, 'u-1'); // REF-42 en la cuenta
    guardarPagoPendiente({ referencia: 'REF-LEGADO', modulos: ['manage'], periodo: 'anual' });
    const cruda = (clave: string) => JSON.parse(localStorage.getItem(clave) ?? '{}').referencia;
    limpiarPagoPendiente('u-1', 'REF-AJENA');
    // Raw por clave (leer por cuenta migraría la histórica): las dos siguen intactas.
    expect(cruda(`${CLAVE_PAGO_PENDIENTE}_u-1`)).toBe('REF-42');
    expect(cruda(CLAVE_PAGO_PENDIENTE)).toBe('REF-LEGADO');
    limpiarPagoPendiente('u-1');
    expect(localStorage.getItem(`${CLAVE_PAGO_PENDIENTE}_u-1`)).toBeNull();
    expect(localStorage.getItem(CLAVE_PAGO_PENDIENTE)).toBeNull();
  });
});

describe('sePuedeDescartar (24 h sin resolver)', () => {
  it('orden fresca NO descartable; de hace 24 h o más sí', () => {
    const ahora = Date.now();
    expect(sePuedeDescartar({ guardadoEn: ahora - 60_000 }, ahora)).toBe(false);
    expect(sePuedeDescartar({ guardadoEn: ahora - DESCARTABLE_DESDE_MS }, ahora)).toBe(true);
    expect(sePuedeDescartar({ guardadoEn: ahora - DESCARTABLE_DESDE_MS - 1 }, ahora)).toBe(true);
  });
});

describe('A-03 · orden local aislada por cuenta', () => {
  it('la orden de una cuenta no se lee desde otra, y la clave histórica se migra una vez', () => {
    expect(guardarPagoPendiente(BASE, 'u-1')).toBe(true);
    expect(leerPagoPendiente(Date.now(), 'u-1')?.referencia).toBe('REF-42');
    expect(leerPagoPendiente(Date.now(), 'u-2')).toBeNull();
    localStorage.removeItem(CLAVE_PAGO_PENDIENTE + '_u-1');
    // Clave vieja sin cuenta: la primera lectura con cuenta la adopta y la retira.
    expect(guardarPagoPendiente(BASE)).toBe(true);
    expect(leerPagoPendiente(Date.now(), 'u-2')?.referencia).toBe('REF-42');
    expect(leerPagoPendiente()).toBeNull();
  });
});

describe('H-10 · migración del legado sin reiniciar la antigüedad', () => {
  it('al migrar conserva el guardadoEn heredado (y modo/puestos), no uno nuevo', () => {
    const ahora = Date.now();
    const heredadoEn = ahora - 25 * 60 * 60 * 1000; // ya descartable (>24 h)
    localStorage.setItem(
      CLAVE_PAGO_PENDIENTE,
      JSON.stringify({
        referencia: 'REF-VIEJA',
        modulos: ['flow'],
        periodo: 'anual',
        modo: 'empresarial',
        puestos: { flow: 3 },
        guardadoEn: heredadoEn,
      }),
    );

    const migrada = leerPagoPendiente(ahora, 'u-1');
    expect(migrada?.referencia).toBe('REF-VIEJA');
    expect(migrada?.guardadoEn).toBe(heredadoEn); // si se regenerara, sería ~ahora
    expect(migrada?.modo).toBe('empresarial');
    expect(migrada?.puestos).toEqual({ flow: 3 });
    expect(sePuedeDescartar(migrada!, ahora)).toBe(true);
    // La clave vieja se retiró y la de la cuenta conserva la misma antigüedad.
    expect(localStorage.getItem(CLAVE_PAGO_PENDIENTE)).toBeNull();
    expect(leerPagoPendiente(ahora, 'u-1')?.guardadoEn).toBe(heredadoEn);
  });

  it('si la escritura por cuenta falla (cuota), devuelve lo heredado SIN borrar el legado', () => {
    const ahora = Date.now();
    const heredadoEn = ahora - 60_000;
    localStorage.setItem(CLAVE_PAGO_PENDIENTE, JSON.stringify({ ...BASE, guardadoEn: heredadoEn }));
    const original = localStorage.setItem.bind(localStorage);
    const espia = vi.spyOn(localStorage, 'setItem').mockImplementation((clave, valor) => {
      if (clave === `${CLAVE_PAGO_PENDIENTE}_u-1`) throw new Error('QuotaExceededError');
      original(clave, valor);
    });
    try {
      const leida = leerPagoPendiente(ahora, 'u-1');
      expect(leida?.referencia).toBe('REF-42');
      expect(leida?.guardadoEn).toBe(heredadoEn);
      // Sin escritura por cuenta NO se borra la clave vieja: la orden sigue ahí.
      expect(localStorage.getItem(CLAVE_PAGO_PENDIENTE)).not.toBeNull();
      expect(localStorage.getItem(`${CLAVE_PAGO_PENDIENTE}_u-1`)).toBeNull();
    } finally {
      espia.mockRestore();
    }
    // Con la cuota libre, la siguiente lectura sí migra y retira el legado.
    expect(leerPagoPendiente(ahora, 'u-1')?.referencia).toBe('REF-42');
    expect(localStorage.getItem(CLAVE_PAGO_PENDIENTE)).toBeNull();
  });

  it('modo/puestos inválidos se descartan sin invalidar la orden', () => {
    localStorage.setItem(
      CLAVE_PAGO_PENDIENTE,
      JSON.stringify({
        ...BASE,
        modo: 'pirata',
        puestos: { flow: 0, manage: 3, hack: 2 },
        guardadoEn: Date.now(),
      }),
    );
    const leida = leerPagoPendiente();
    expect(leida?.referencia).toBe('REF-42');
    expect(leida?.modo).toBeUndefined();
    expect(leida?.puestos).toEqual({ manage: 3 });
  });
});
