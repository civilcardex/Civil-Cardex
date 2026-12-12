// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { guardarPagoPendiente, leerPagoPendiente } from '../../lib/subscriptions/pendingPayment.ts';
import {
  mockInvoke,
  mockAbrirCheckout,
  sesion,
  montarPricing,
  botonPorTexto,
  RESP_PENDIENTE,
} from './pricingPaymentFixture.tsx';

/**
 * Reintento de una orden ANULADA en /pricing (H-09): al pulsar «Intentar de nuevo» se crea
 * una orden nueva conservando modo y puestos; sin puestos guardados o si el reintento reduce
 * el cupo vigente, NO hay reintento directo (exige confirmación en la página).
 */

/** verificar-pago responde «anulada» (el banner muestra «Intentar de nuevo» si hay CTA). */
function mockPagoAnulado() {
  mockInvoke.mockImplementation((nombre: string) => {
    if (nombre === 'verificar-pago') {
      return Promise.resolve({
        data: { aprobado: false, estado: 'anulada', entorno: 'sandbox' },
        error: null,
      });
    }
    return Promise.resolve(RESP_PENDIENTE);
  });
}

/** Espera hasta que el banner llegue a la fase `anulada` (sondeo mock de por medio). */
async function esperarAnulada(container: HTMLElement, flush: () => Promise<void>) {
  for (let i = 0; i < 30; i++) {
    if (
      container.querySelector('[data-estado-pago]')?.getAttribute('data-estado-pago') === 'anulada'
    )
      break;
    await flush();
  }
  expect(container.querySelector('[data-estado-pago]')?.getAttribute('data-estado-pago')).toBe(
    'anulada',
  );
}

describe('PricingSuscripciones: reintento de orden anulada', () => {
  it('H-09 · reintentar una anulada empresarial conserva modo y puestos en el checkout', async () => {
    sesion.user = { id: 'u-1', email: 'ana@civilcardex.com' };
    mockInvoke.mockImplementation(
      (nombre: string, opciones?: { body?: { referencia?: string } }) => {
        if (nombre === 'verificar-pago') {
          // Solo la orden ORIGINAL está anulada; la nueva (REF-N2) queda pendiente: si el
          // mock la anulara también, EstadoPago resolvería y limpiaría su storage recién creado.
          const estado = opciones?.body?.referencia === 'REF-ANUL' ? 'anulada' : 'pendiente';
          return Promise.resolve({
            data: { aprobado: false, estado, entorno: 'sandbox' },
            error: null,
          });
        }
        if (nombre === 'crear-checkout') {
          return Promise.resolve({
            data: {
              transactionId: 'txn_01E2ETEST00000000000000000',
              referencia: 'REF-N2',
              totalCentavos: 6750,
              moneda: 'USD',
            },
            error: null,
          });
        }
        return Promise.resolve(RESP_PENDIENTE);
      },
    );
    guardarPagoPendiente(
      {
        referencia: 'REF-ANUL',
        modulos: ['flow'],
        periodo: 'mensual',
        modo: 'empresarial',
        puestos: { flow: 3 },
      },
      'u-1',
    );
    const { container, flush, unmount } = await montarPricing('/pricing?ref=REF-ANUL');
    await esperarAnulada(container, flush);

    const reintentar = botonPorTexto(container, /Intentar de nuevo/);
    expect(reintentar).not.toBeNull();
    await act(async () => {
      reintentar?.click();
    });
    await flush();
    await flush();

    expect(mockInvoke).toHaveBeenCalledWith('crear-checkout', {
      body: expect.objectContaining({
        modulos: ['flow'],
        periodo: 'mensual',
        puestosPorModulo: { flow: 3 },
        modo: 'empresarial',
      }),
    });
    expect(mockAbrirCheckout).toHaveBeenCalledTimes(1);
    // La nueva orden también persiste modo/puestos: otro reintento conserva la orden.
    const orden = leerPagoPendiente(Date.now(), 'u-1');
    expect(orden?.referencia).toBe('REF-N2');
    expect(orden?.modo).toBe('empresarial');
    expect(orden?.puestos).toEqual({ flow: 3 });

    await unmount();
  });

  it('H-09 · anulada empresarial SIN puestos guardados no ofrece reintento directo', async () => {
    sesion.user = { id: 'u-1', email: 'ana@civilcardex.com' };
    mockPagoAnulado();
    guardarPagoPendiente(
      { referencia: 'REF-SIN', modulos: ['flow'], periodo: 'mensual', modo: 'empresarial' },
      'u-1',
    );
    const { container, flush, unmount } = await montarPricing('/pricing?ref=REF-SIN');
    await esperarAnulada(container, flush);

    expect(botonPorTexto(container, /Intentar de nuevo/)).toBeNull();
    expect(mockInvoke.mock.calls.some(([nombre]) => nombre === 'crear-checkout')).toBe(false);

    await unmount();
  });

  it('H-09 · reintento que reduce cupo no abre checkout directo (exige confirmación en página)', async () => {
    sesion.user = { id: 'u-1', email: 'ana@civilcardex.com' };
    sesion.rows = [
      {
        id: 1,
        modulo: 'flow',
        periodo: 'mensual',
        estado: 'activa',
        fecha_fin: new Date(Date.now() + 20 * 86_400_000).toISOString(),
        puestos: 5,
      },
    ];
    mockPagoAnulado();
    // Orden individual (1 puesto) contra una activa empresarial de 5: reducir cupo.
    guardarPagoPendiente(
      { referencia: 'REF-RED', modulos: ['flow'], periodo: 'mensual', modo: 'individual' },
      'u-1',
    );
    const { container, flush, unmount } = await montarPricing('/pricing?ref=REF-RED');
    await esperarAnulada(container, flush);

    expect(botonPorTexto(container, /Intentar de nuevo/)).toBeNull();
    expect(mockInvoke.mock.calls.some(([nombre]) => nombre === 'crear-checkout')).toBe(false);

    await unmount();
  });
});
