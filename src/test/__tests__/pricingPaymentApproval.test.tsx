// @vitest-environment jsdom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import { guardarPagoPendiente, leerPagoPendiente } from '../../lib/subscriptions/pendingPayment.ts';
import { leerPedidoPendiente } from '../../lib/subscriptions/pendingOrder.ts';
import {
  mockInvoke,
  mockAbrirCheckout,
  sesion,
  montarPricing,
  rutaDe,
  bannerDe,
  botonPorTexto,
  RESP_PENDIENTE,
} from './pricingPaymentFixture.tsx';

/**
 * Ciclo de resolución de la ORDEN de pago en /pricing: al ABRIR el checkout se guarda la
 * orden {referencia, modulos, periodo} y al APROBARSE se limpian storage + URL quedando el
 * mensaje aprobado visible con «Activo hasta».
 */

describe('PricingSuscripciones: limpieza de la orden al aprobarse', () => {
  it('al APROBARSE: limpia storage + URL y el mensaje aprobado sigue visible con «Activo hasta»', async () => {
    const fechaFin = new Date(Date.now() + 20 * 86_400_000).toISOString();
    sesion.rows = [
      { id: 1, modulo: 'flow', periodo: 'mensual', estado: 'activa', fecha_fin: fechaFin },
    ];
    mockInvoke.mockResolvedValue({
      data: { aprobado: true, estado: 'aprobado', entorno: 'sandbox' },
      error: null,
    });
    guardarPagoPendiente({ referencia: 'REF-OK', modulos: ['flow'], periodo: 'mensual' });
    const { container, flush, unmount } = await montarPricing('/pricing?ref=REF-OK');

    const banner = bannerDe(container);
    expect(banner?.getAttribute('data-estado-pago')).toBe('aprobado');
    expect(banner?.textContent).toContain('¡Pago aprobado!');
    expect(banner?.textContent).toContain('Civil Flow');
    expect(banner?.textContent).toContain('Activo hasta');
    // Orden resuelta fuera de storage; URL sin ?ref= (mismo componente montado: banner vivo).
    expect(leerPagoPendiente()).toBeNull();
    expect(rutaDe(container)).toBe('/pricing');
    await flush();

    await unmount();
  });

  it('al abrir el checkout se GUARDA la orden (referencia + módulos + período) y aparece el banner', async () => {
    sesion.user = { id: 'u-1', email: 'ana@civilcardex.com' };
    mockInvoke.mockImplementation((nombre: string) => {
      if (nombre === 'crear-checkout') {
        return Promise.resolve({
          data: {
            transactionId: 'txn_01E2ETEST00000000000000000',
            referencia: 'REF-N2',
            totalCentavos: 2500,
            moneda: 'USD',
          },
          error: null,
        });
      }
      return Promise.resolve(RESP_PENDIENTE);
    });
    const { container, flush, unmount } = await montarPricing('/pricing');

    // Selecciona Civil Flow y paga (usuario con sesión → botón «Pagar ahora»).
    const tarjetaFlow = [...container.querySelectorAll<HTMLElement>('[role="checkbox"]')].find(
      (t) => t.textContent?.includes('Civil Flow'),
    );
    await act(async () => {
      tarjetaFlow?.click();
    });
    await flush();
    const pagar = botonPorTexto(container, /Pagar ahora/);
    expect(pagar?.disabled).toBe(false);
    await act(async () => {
      pagar?.click();
    });
    await flush();

    // El checkout abrió (mock de Paddle): orden registrada con la selección VIVA.
    expect(mockAbrirCheckout).toHaveBeenCalledTimes(1);
    // A-03: la orden se guarda aislada por cuenta.
    const orden = leerPagoPendiente(Date.now(), sesion.user?.id ?? null);
    expect(orden?.referencia).toBe('REF-N2');
    expect(orden?.modulos).toEqual(['flow']);
    expect(orden?.periodo).toBe('mensual');
    expect(orden?.modo).toBe('individual');
    expect(orden?.puestos).toBeUndefined();
    // El borrador ya no hace falta y el banner de verificación quedó montado.
    expect(leerPedidoPendiente()).toBeNull();
    expect(bannerDe(container)?.textContent).toContain('REF-N2');
    expect(bannerDe(container)?.getAttribute('data-estado-pago')).toBe('verificando');

    await unmount();
  });
});
