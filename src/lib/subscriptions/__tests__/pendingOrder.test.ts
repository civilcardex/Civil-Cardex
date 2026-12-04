import { beforeEach, describe, expect, it } from 'vitest';
import {
  CLAVE_PEDIDO_PENDIENTE,
  VIDA_PEDIDO_MS,
  guardarPedidoPendiente,
  hayPedidoPendiente,
  leerPedidoPendiente,
  limpiarPedidoPendiente,
} from '../pendingOrder.ts';

/** Unitario del borrador de compra (pedido pendiente): guardar/leer/expirar/validar.
 *  localStorage lo provee el entorno (jsdom) o el MemStorage de vitest.setup.ts. */

const BASE = {
  modulos: ['flow', 'manage'] as ('flow' | 'manage')[],
  periodo: 'semestral',
  modo: 'empresarial',
  puestos: { flow: 3, manage: 2 },
  tipo: 'nueva',
} as const;

beforeEach(() => {
  limpiarPedidoPendiente();
});

describe('guardarPedidoPendiente / leerPedidoPendiente (ida y vuelta)', () => {
  it('guarda y lee la misma selección (modulos, periodo, modo, puestos, tipo)', () => {
    expect(guardarPedidoPendiente(BASE)).toBe(true);
    const leido = leerPedidoPendiente();
    expect(leido).not.toBeNull();
    expect(leido?.modulos).toEqual(['flow', 'manage']);
    expect(leido?.periodo).toBe('semestral');
    expect(leido?.modo).toBe('empresarial');
    expect(leido?.puestos).toEqual({ flow: 3, manage: 2 });
    expect(leido?.tipo).toBe('nueva');
    expect(typeof leido?.guardadoEn).toBe('number');
  });

  it('sin borrador devuelve null y hayPedidoPendiente false', () => {
    expect(leerPedidoPendiente()).toBeNull();
    expect(hayPedidoPendiente()).toBe(false);
    guardarPedidoPendiente(BASE);
    expect(hayPedidoPendiente()).toBe(true);
  });

  it('guardar dos veces pisa el borrador anterior (solo importa el último)', () => {
    guardarPedidoPendiente(BASE);
    guardarPedidoPendiente({ ...BASE, modulos: ['manage'], periodo: 'anual', tipo: 'renovacion' });
    const leido = leerPedidoPendiente();
    expect(leido?.modulos).toEqual(['manage']);
    expect(leido?.periodo).toBe('anual');
    expect(leido?.tipo).toBe('renovacion');
  });
});

describe('expiración (24 h)', () => {
  it('borrador dentro de la ventana se lee; pasado VIDA_PEDIDO_MS se borra y da null', () => {
    guardarPedidoPendiente(BASE);
    const guardadoEn = leerPedidoPendiente()!.guardadoEn;
    // Justo en el límite (23h59m) sigue vivo.
    expect(leerPedidoPendiente(guardadoEn + VIDA_PEDIDO_MS - 60_000)).not.toBeNull();
    // Un minuto más tarde ya venció.
    expect(leerPedidoPendiente(guardadoEn + VIDA_PEDIDO_MS + 60_000)).toBeNull();
    // Y ya no está en storage (no vuelve a leerse).
    expect(leerPedidoPendiente(guardadoEn)).toBeNull();
  });

  it('guardadoEn no numérico invalida el borrador entero', () => {
    localStorage.setItem(CLAVE_PEDIDO_PENDIENTE, JSON.stringify({ ...BASE, guardadoEn: 'ayer' }));
    expect(leerPedidoPendiente()).toBeNull();
  });
});

describe('validación estricta al leer (corrupto / módulos / periodo / modo / tipo / puestos)', () => {
  const escribir = (v: unknown) => localStorage.setItem(CLAVE_PEDIDO_PENDIENTE, JSON.stringify(v));

  it('JSON corrupto → null y borrado', () => {
    localStorage.setItem(CLAVE_PEDIDO_PENDIENTE, '{no es json');
    expect(leerPedidoPendiente()).toBeNull();
    expect(localStorage.getItem(CLAVE_PEDIDO_PENDIENTE)).toBeNull();
  });

  it('no-objeto (array/string/número) → null', () => {
    escribir(['flow']);
    expect(leerPedidoPendiente()).toBeNull();
    escribir('flow');
    expect(leerPedidoPendiente()).toBeNull();
  });

  it('módulos desconocidos se filtran; sin ninguno válido → null', () => {
    escribir({ ...BASE, guardadoEn: Date.now(), modulos: ['structure', 'terrain'] });
    expect(leerPedidoPendiente()).toBeNull();
    escribir({ ...BASE, guardadoEn: Date.now(), modulos: ['flow', 'structure'] });
    expect(leerPedidoPendiente()?.modulos).toEqual(['flow']);
  });

  it('módulos repetidos se deduplican', () => {
    escribir({ ...BASE, guardadoEn: Date.now(), modulos: ['flow', 'flow', 'manage'] });
    expect(leerPedidoPendiente()?.modulos).toEqual(['flow', 'manage']);
  });

  it('periodo, modo o tipo fuera del catálogo → null', () => {
    escribir({ ...BASE, guardadoEn: Date.now(), periodo: 'trimestral' });
    expect(leerPedidoPendiente()).toBeNull();
    escribir({ ...BASE, guardadoEn: Date.now(), modo: 'familiar' });
    expect(leerPedidoPendiente()).toBeNull();
    escribir({ ...BASE, guardadoEn: Date.now(), tipo: 'upgrade' });
    expect(leerPedidoPendiente()).toBeNull();
  });

  it('puestos: claves desconocidas y valores inválidos fuera; decimales a piso', () => {
    escribir({
      ...BASE,
      guardadoEn: Date.now(),
      puestos: { flow: 3.7, manage: 0, structure: 5, hack: 99 },
    });
    expect(leerPedidoPendiente()?.puestos).toEqual({ flow: 3 });
  });

  it('puestos todos inválidos → el campo desaparece (no rompe la restauración)', () => {
    escribir({ ...BASE, guardadoEn: Date.now(), puestos: { flow: 0 } });
    const leido = leerPedidoPendiente();
    expect(leido).not.toBeNull();
    expect(leido?.puestos).toBeUndefined();
  });
});

describe('tipoCompra y fechaEfectoAviso (ronda compra-tipos)', () => {
  it('guarda y lee tipoCompra/fechaEfectoAviso válidos sin romper los campos viejos', () => {
    expect(
      guardarPedidoPendiente({
        ...BASE,
        tipoCompra: 'cambio_plan',
        fechaEfectoAviso: '2026-12-03T12:00:00.000Z',
      }),
    ).toBe(true);
    const leido = leerPedidoPendiente();
    expect(leido?.tipoCompra).toBe('cambio_plan');
    expect(leido?.fechaEfectoAviso).toBe('2026-12-03T12:00:00.000Z');
    expect(leido?.modulos).toEqual(['flow', 'manage']);
    expect(leido?.tipo).toBe('nueva');
  });

  it('valores inválidos de tipoCompra/fechaEfectoAviso se descartan (el resto del borrador vive)', () => {
    localStorage.setItem(
      CLAVE_PEDIDO_PENDIENTE,
      JSON.stringify({
        ...BASE,
        guardadoEn: Date.now(),
        tipoCompra: 'upgrade',
        fechaEfectoAviso: 'ayer',
      }),
    );
    const leido = leerPedidoPendiente();
    expect(leido).not.toBeNull();
    expect(leido?.tipoCompra).toBeUndefined();
    expect(leido?.fechaEfectoAviso).toBeUndefined();
  });

  it('borrador VIEJO sin tipoCompra sigue leyéndose (compatibilidad)', () => {
    guardarPedidoPendiente(BASE);
    expect(leerPedidoPendiente()?.tipoCompra).toBeUndefined();
  });
});

describe('limpiarPedidoPendiente', () => {
  it('borra y deja de haber borrador', () => {
    guardarPedidoPendiente(BASE);
    expect(hayPedidoPendiente()).toBe(true);
    limpiarPedidoPendiente();
    expect(hayPedidoPendiente()).toBe(false);
    // Idempotente: borrar dos veces no lanza.
    expect(() => limpiarPedidoPendiente()).not.toThrow();
  });
});
