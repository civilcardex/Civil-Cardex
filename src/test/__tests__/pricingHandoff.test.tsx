// @vitest-environment jsdom
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../render.tsx';
import { OrderHandoff, interpretarPedido, rutaPedido } from '../../pages/pricing/OrderHandoff.tsx';
import {
  leerPedidoPendiente,
  limpiarPedidoPendiente,
} from '../../lib/subscriptions/pendingOrder.ts';

vi.mock('../../context/AuthContext.tsx', () => ({
  useAuth: () => ({ user: null, loading: false }),
}));

const seleccion = {
  periodoEfectivo: 'anual',
  modo: 'empresarial',
  seleccionEfectiva: new Set(['flow', 'manage'] as const),
  puestos: { flow: 4, manage: 2 },
} as const;

describe('Traslado de selección comercial a app', () => {
  it.each(['login', 'register'] as const)('guarda la selección antes de %s', async (acceso) => {
    limpiarPedidoPendiente();
    const ruta = rutaPedido(acceso, seleccion, 'nueva');
    const { container, unmount } = await renderEnJsdom(
      <MemoryRouter initialEntries={[ruta]}>
        <Routes>
          <Route
            path="/pricing"
            element={<OrderHandoff hash={new URL(ruta, 'https://app.test').hash} />}
          />
          <Route path={'/' + acceso} element={<p>Acceso</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(container.textContent).toContain('Acceso');
    expect(leerPedidoPendiente()).toMatchObject({
      periodo: 'anual',
      modulos: ['flow', 'manage'],
      puestos: seleccion.puestos,
      modo: 'empresarial',
    });
    await unmount();
    limpiarPedidoPendiente();
  });

  it.each([
    'flow=0',
    'flow=1.5',
    'flow=24&manage=1',
    'flow=1&flow=2',
    'flow=2&importe=1',
    'other=1',
  ])('rechaza %s', (puestos) => {
    expect(
      interpretarPedido('#pedido=login&periodo=anual&modo=empresarial&tipo=nueva&' + puestos),
    ).toBeNull();
  });
});
