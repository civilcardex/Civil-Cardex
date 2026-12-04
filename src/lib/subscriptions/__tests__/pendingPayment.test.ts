import { beforeEach, describe, expect, it } from 'vitest';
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
});

describe('sePuedeDescartar (24 h sin resolver)', () => {
  it('orden fresca NO descartable; de hace 24 h o más sí', () => {
    const ahora = Date.now();
    expect(sePuedeDescartar({ guardadoEn: ahora - 60_000 }, ahora)).toBe(false);
    expect(sePuedeDescartar({ guardadoEn: ahora - DESCARTABLE_DESDE_MS }, ahora)).toBe(true);
    expect(sePuedeDescartar({ guardadoEn: ahora - DESCARTABLE_DESDE_MS - 1 }, ahora)).toBe(true);
  });
});
