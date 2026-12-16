// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { abrirCheckout, urlDeBienvenida } from '../paddleCheckout.ts';

/** Retorno de Paddle en el mismo origen que inició la compra (www o app): nunca URL absoluta fija.
 *  Sin referencia → /welcome a secas; con referencia → /welcome?ref=. */
describe('urlDeBienvenida (retorno por origen)', () => {
  it('sin referencia devuelve /welcome en el origen actual', () => {
    expect(urlDeBienvenida()).toBe(`${window.location.origin}/welcome`);
  });

  it('con referencia adjunta ?ref= sin tocar el origen', () => {
    expect(urlDeBienvenida('REF-42')).toBe(`${window.location.origin}/welcome?ref=REF-42`);
  });

  it('referencia con caracteres especiales queda codificada como valor de consulta', () => {
    const url = new URL(urlDeBienvenida('REF 42/x'));
    expect(url.pathname).toBe('/welcome');
    expect(url.searchParams.get('ref')).toBe('REF 42/x');
  });
});

/** abrirCheckout pasa la transacción y el retorno con referencia a Paddle.js; sin email no manda customer. */
describe('abrirCheckout', () => {
  const paddleDe = (open: ReturnType<typeof vi.fn>) =>
    ({ Checkout: { open } }) as unknown as Parameters<typeof abrirCheckout>[0];

  it('abre con transactionId y successUrl /welcome?ref= en el origen actual', () => {
    const open = vi.fn();
    abrirCheckout(paddleDe(open), 'txn_demo', 'REF-42', 'ana@x.com');
    expect(open).toHaveBeenCalledWith({
      transactionId: 'txn_demo',
      settings: expect.objectContaining({
        successUrl: `${window.location.origin}/welcome?ref=REF-42`,
      }),
      customer: { email: 'ana@x.com' },
    });
  });

  it('sin email no adjunta customer', () => {
    const open = vi.fn();
    abrirCheckout(paddleDe(open), 'txn_demo', 'REF-42');
    const arg = open.mock.calls[0][0] as Record<string, unknown>;
    expect(arg).not.toHaveProperty('customer');
  });
});
