// @vitest-environment jsdom
import { act, useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { ReactNode } from 'react';
import { renderEnJsdom } from '../render.tsx';
import { resultadoFrom } from './supabaseFromFixture.ts';
import EstadoPago, { type EstadoPagoResuelto } from '../../components/subscriptions/EstadoPago.tsx';
import WelcomePage, { destinoBienvenida } from '../../pages/WelcomePage.tsx';
import PricingOrderStatus from '../../pages/pricing/PricingOrderStatus.tsx';
import {
  guardarPagoPendiente,
  leerPagoPendiente,
  limpiarPagoPendiente,
  type PagoGuardado,
} from '../../lib/subscriptions/pendingPayment.ts';
import {
  fechaVencimiento,
  type SuscripcionRow,
} from '../../lib/subscriptions/subscriptionsService.ts';

/**
 * Banner compartido del estado de un pago (EstadoPago) usado por /pricing y /welcome:
 *  1. pendiente → «Verificando» con spinner y referencia visible + botón manual;
 *  2. aprobado → «¡Pago aprobado!» con «Activo hasta {fecha}» por módulo de la orden;
 *  3. revisión y anulada (CTA «Intentar de nuevo»);
 *  4. fallo de conexión o respuesta SIN estado → ERROR rojo reintentable (no «verificando» eterno);
 *  5. sondeo con UNA consulta en vuelo, tope de intentos y reinicio manual;
 *  6. «Descartar esta orden» solo pasadas 24 h;
 *  7. WelcomePage monta el mismo banner con ?ref= y limpia la orden local al resolver.
 */

const mockInvoke: Mock = vi.fn();
const mockFrom: Mock = vi.fn();
let mockSuscripciones: SuscripcionRow[] = [];

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: null, error: { message: 'sin red en tests' } }),
    from: (...args: unknown[]) => mockFrom(...args),
    functions: {
      invoke: (...args: unknown[]) => mockInvoke(...args),
    },
  },
}));
vi.mock('../../context/AuthContext.tsx', () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => ({ user: null, loading: false }),
}));

const RESP_PENDIENTE = {
  data: { aprobado: false, estado: 'pendiente', entorno: 'sandbox' },
  error: null,
};

const ORDEN: PagoGuardado = {
  referencia: 'REF-OK',
  modulos: ['flow'],
  periodo: 'anual',
  guardadoEn: Date.now(),
};

interface PropsSujeto {
  referencia: string;
  orden?: PagoGuardado | null;
  onResuelta?: (e: EstadoPagoResuelto) => void;
  onReintentar?: () => void;
  onDescartar?: () => void;
  maxIntentos?: number;
  intervaloMs?: number;
}

/** Sujeto directo: el banner con props explícitas (igual que lo monta /pricing). */
function EstadoPagoSujeto(props: PropsSujeto) {
  return (
    <EstadoPago
      referencia={props.referencia}
      orden={props.orden ?? null}
      onResuelta={props.onResuelta}
      onReintentar={props.onReintentar}
      onDescartar={props.onDescartar}
      maxIntentos={props.maxIntentos}
      intervaloMs={props.intervaloMs}
    />
  );
}

/** Padre tipo /pricing: cambia la referencia en el MISMO montaje vía PricingOrderStatus
 *  (el que pasa key={referencia} de F3), como al navegar ?ref=A → ?ref=B. */
function BannerPorReferencia() {
  const [referencia, setReferencia] = useState('REF-F3-A');
  return (
    <>
      <button type="button" onClick={() => setReferencia('REF-F3-B')}>
        cambiar-a-ref-b
      </button>
      <PricingOrderStatus
        referencia={referencia}
        orden={referencia === 'REF-F3-A' ? { ...ORDEN, referencia: 'REF-F3-A' } : null}
        onResuelta={() => {}}
        onDescartar={() => {}}
      />
    </>
  );
}

/** Monta un componente (con router) y la ronda de microtareas suficiente para el 1er intento. */
async function montar(ui: React.ReactNode, urlInicial = '/') {
  const vista = await renderEnJsdom(
    <MemoryRouter initialEntries={[urlInicial]}>{ui}</MemoryRouter>,
  );
  const flush = async () => {
    for (let i = 0; i < 4; i++) await vista.flush();
  };
  await flush();
  return { ...vista, flush };
}

function bannerDe(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('[data-estado-pago]');
}

function botonPorTexto(container: HTMLElement, rx: RegExp): HTMLButtonElement | null {
  const botones = [...container.querySelectorAll('button')];
  return botones.find((b) => rx.test(b.textContent ?? '')) ?? null;
}

beforeEach(() => {
  mockInvoke.mockReset();
  mockFrom.mockReset();
  mockSuscripciones = [];
  mockFrom.mockImplementation(() => resultadoFrom(mockSuscripciones));
  mockInvoke.mockResolvedValue(RESP_PENDIENTE);
  limpiarPagoPendiente();
});

afterEach(() => {
  vi.useRealTimers();
  limpiarPagoPendiente();
});

describe('EstadoPago: estados de espera y resolución', () => {
  it('pendiente: «Verificando» con referencia visible y botón manual; sin descarte (orden fresca)', async () => {
    const { container, unmount } = await montar(<EstadoPagoSujeto referencia="REF-P" />);

    const banner = bannerDe(container);
    expect(banner?.getAttribute('data-estado-pago')).toBe('verificando');
    expect(banner?.getAttribute('role')).toBe('status');
    expect(banner?.textContent).toContain('Verificando tu pago');
    expect(banner?.textContent).toContain('REF-P');
    expect(botonPorTexto(container, /Volver a consultar/)).not.toBeNull();
    expect(botonPorTexto(container, /Descartar esta orden/)).toBeNull();

    await unmount();
  });

  it('aprobado: anuncia los módulos de la orden con «Activo hasta» y avisa al dueño', async () => {
    const fechaFin = new Date(Date.now() + 30 * 86_400_000).toISOString();
    mockSuscripciones = [
      { id: 1, modulo: 'flow', periodo: 'anual', estado: 'activa', fecha_fin: fechaFin },
    ];
    mockInvoke.mockResolvedValue({
      data: { aprobado: true, estado: 'aprobado', entorno: 'sandbox' },
      error: null,
    });
    const onResuelta = vi.fn();
    const { container, unmount } = await montar(
      <EstadoPagoSujeto referencia="REF-OK" orden={ORDEN} onResuelta={onResuelta} />,
    );

    const banner = bannerDe(container);
    expect(banner?.getAttribute('data-estado-pago')).toBe('aprobado');
    expect(banner?.textContent).toContain('¡Pago aprobado!');
    expect(banner?.textContent).toContain('Civil Flow');
    expect(banner?.textContent).toContain(`Activo hasta ${fechaVencimiento(fechaFin)}`);
    expect(onResuelta).toHaveBeenCalledWith('aprobado');

    await unmount();
  });

  it('aprobado sin módulos conocidos localmente: mensaje base sin líneas «Activo hasta»', async () => {
    mockInvoke.mockResolvedValue({
      data: { aprobado: true, estado: 'aprobado', entorno: 'sandbox' },
      error: null,
    });
    const { container, unmount } = await montar(<EstadoPagoSujeto referencia="REF-OK2" />);

    expect(bannerDe(container)?.textContent).toContain('¡Pago aprobado!');
    expect(bannerDe(container)?.textContent).not.toContain('Activo hasta');

    await unmount();
  });

  it('revisión: mensaje de monto no coincidente y onResuelta("revision")', async () => {
    mockInvoke.mockResolvedValue({ data: { aprobado: false, estado: 'revision' }, error: null });
    const onResuelta = vi.fn();
    const { container, unmount } = await montar(
      <EstadoPagoSujeto referencia="REF-R" onResuelta={onResuelta} />,
    );

    expect(bannerDe(container)?.getAttribute('data-estado-pago')).toBe('revision');
    expect(bannerDe(container)?.textContent).toContain('en revisión');
    expect(onResuelta).toHaveBeenCalledWith('revision');

    await unmount();
  });

  it('anulada: mensaje claro, CTA «Intentar de nuevo» y onResuelta("anulada")', async () => {
    mockInvoke.mockResolvedValue({ data: { aprobado: false, estado: 'anulada' }, error: null });
    const onResuelta = vi.fn();
    const onReintentar = vi.fn();
    const { container, flush, unmount } = await montar(
      <EstadoPagoSujeto referencia="REF-A" onResuelta={onResuelta} onReintentar={onReintentar} />,
    );

    const banner = bannerDe(container);
    expect(banner?.getAttribute('data-estado-pago')).toBe('anulada');
    expect(banner?.textContent).toContain('anulada');
    expect(banner?.textContent).toContain('no se realizó ningún cobro');
    expect(onResuelta).toHaveBeenCalledWith('anulada');

    await act(async () => {
      botonPorTexto(container, /Intentar de nuevo/)?.click();
    });
    await flush();
    expect(onReintentar).toHaveBeenCalledTimes(1);

    await unmount();
  });

  it('anulada sin onReintentar: sin CTA de reintento', async () => {
    mockInvoke.mockResolvedValue({ data: { aprobado: false, estado: 'anulada' }, error: null });
    const { container, unmount } = await montar(<EstadoPagoSujeto referencia="REF-A2" />);

    expect(botonPorTexto(container, /Intentar de nuevo/)).toBeNull();

    await unmount();
  });
});

describe('EstadoPago: fallo de consulta = ERROR reintentable', () => {
  it('error de red → role alert, mensaje rojo y botón manual; NO «verificando» eterno', async () => {
    mockInvoke.mockRejectedValue(new Error('network down'));
    const { container, unmount } = await montar(<EstadoPagoSujeto referencia="REF-E" />);

    const banner = bannerDe(container);
    expect(banner?.getAttribute('data-estado-pago')).toBe('error');
    expect(banner?.getAttribute('role')).toBe('alert');
    expect(banner?.textContent).toContain('No pudimos verificar tu pago');
    expect(banner?.textContent).not.toContain('Verificando tu pago');
    expect(botonPorTexto(container, /Volver a consultar/)).not.toBeNull();

    await unmount();
  });

  it('respuesta SIN estado (lectura fallida o no-propietario) → error también', async () => {
    mockInvoke.mockResolvedValue({ data: { aprobado: false }, error: null });
    const { container, unmount } = await montar(<EstadoPagoSujeto referencia="REF-E2" />);

    expect(bannerDe(container)?.getAttribute('data-estado-pago')).toBe('error');

    await unmount();
  });

  it('«Volver a consultar» recupera a verificando cuando la conexión vuelve', async () => {
    mockInvoke
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(RESP_PENDIENTE);
    const { container, flush, unmount } = await montar(<EstadoPagoSujeto referencia="REF-E3" />);
    expect(bannerDe(container)?.getAttribute('data-estado-pago')).toBe('error');

    await act(async () => {
      botonPorTexto(container, /Volver a consultar/)?.click();
    });
    await flush();

    expect(bannerDe(container)?.getAttribute('data-estado-pago')).toBe('verificando');
    expect(mockInvoke).toHaveBeenCalledTimes(2);

    await unmount();
  });
});

describe('EstadoPago: sondeo con guard, tope y reinicio', () => {
  it('sondea hasta el tope con UNA consulta por intento; «Volver a consultar» reinicia', async () => {
    vi.useFakeTimers();
    mockInvoke.mockResolvedValue(RESP_PENDIENTE);
    const vista = await renderEnJsdom(
      <MemoryRouter>
        <EstadoPagoSujeto referencia="REF-T" maxIntentos={2} intervaloMs={1000} />
      </MemoryRouter>,
    );
    const flush = async () => {
      for (let i = 0; i < 4; i++) await vista.flush();
    };
    await flush();
    expect(mockInvoke).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000); // intento 2
    await flush();
    expect(mockInvoke).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(1000); // pasado el tope: NO hay intento 3
    await flush();
    expect(mockInvoke).toHaveBeenCalledTimes(2);
    expect(bannerDe(vista.container)?.getAttribute('data-estado-pago')).toBe('agotado');
    expect(bannerDe(vista.container)?.textContent).toContain('sigue en verificación');

    // Reinicio manual: vuelve a verificando y el contador de intentos parte de 0.
    await act(async () => {
      botonPorTexto(vista.container, /Volver a consultar/)?.click();
    });
    await flush();
    expect(bannerDe(vista.container)?.getAttribute('data-estado-pago')).toBe('verificando');
    expect(mockInvoke).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1000);
    await flush();
    await vi.advanceTimersByTimeAsync(1000);
    await flush();
    expect(mockInvoke).toHaveBeenCalledTimes(4);
    expect(bannerDe(vista.container)?.getAttribute('data-estado-pago')).toBe('agotado');

    await vista.unmount();
  });
});

describe('EstadoPago: descarte de órdenes viejas', () => {
  it('orden de hace más de 24 h ofrece «Descartar esta orden» y el clic limpia', async () => {
    const ordenVieja: PagoGuardado = {
      ...ORDEN,
      referencia: 'REF-VIEJA',
      guardadoEn: Date.now() - 25 * 60 * 60 * 1000,
    };
    const onDescartar = vi.fn();
    const { container, flush, unmount } = await montar(
      <EstadoPagoSujeto referencia="REF-VIEJA" orden={ordenVieja} onDescartar={onDescartar} />,
    );

    const descartar = botonPorTexto(container, /Descartar esta orden/);
    expect(descartar).not.toBeNull();
    await act(async () => {
      descartar?.click();
    });
    await flush();
    expect(onDescartar).toHaveBeenCalledTimes(1);

    await unmount();
  });

  it('orden fresca u sin onDescartar: sin botón de descarte', async () => {
    const { container, unmount } = await montar(
      <EstadoPagoSujeto referencia="REF-F" orden={ORDEN} />,
    );
    expect(botonPorTexto(container, /Descartar esta orden/)).toBeNull();

    const { container: c2, unmount: u2 } = await montar(
      <EstadoPagoSujeto
        referencia="REF-F2"
        orden={{ ...ORDEN, referencia: 'REF-F2', guardadoEn: Date.now() - 25 * 60 * 60 * 1000 }}
      />,
    );
    expect(botonPorTexto(c2, /Descartar esta orden/)).toBeNull();

    await unmount();
    await u2();
  });
});

describe('EstadoPago: cambio de referencia en el mismo montaje (F3)', () => {
  it('REF-A aprobada → REF-B: no muestra lo aprobado de A y sondea B limpio', async () => {
    const fechaFin = new Date(Date.now() + 30 * 86_400_000).toISOString();
    mockSuscripciones = [
      { id: 1, modulo: 'flow', periodo: 'anual', estado: 'activa', fecha_fin: fechaFin },
    ];
    mockInvoke.mockImplementation((...args: unknown[]) => {
      const cuerpo = args[1] as { body?: { referencia?: string } } | undefined;
      return Promise.resolve(
        cuerpo?.body?.referencia === 'REF-F3-A'
          ? { data: { aprobado: true, estado: 'aprobado', entorno: 'sandbox' }, error: null }
          : RESP_PENDIENTE,
      );
    });
    const { container, flush, unmount } = await montar(<BannerPorReferencia />);
    expect(bannerDe(container)?.getAttribute('data-estado-pago')).toBe('aprobado');
    expect(bannerDe(container)?.textContent).toContain('¡Pago aprobado!');
    expect(bannerDe(container)?.textContent).toContain('Activo hasta');

    await act(async () => {
      botonPorTexto(container, /cambiar-a-ref-b/)?.click();
    });
    await flush();
    await flush();

    const banner = bannerDe(container);
    expect(banner?.getAttribute('data-estado-pago')).toBe('verificando');
    expect(banner?.textContent).toContain('REF-F3-B');
    expect(banner?.textContent).not.toContain('¡Pago aprobado!');
    expect(banner?.textContent).not.toContain('Activo hasta');
    expect(mockInvoke).toHaveBeenCalledWith('verificar-pago', {
      body: { referencia: 'REF-F3-B' },
    });

    await unmount();
  });

  it('REF-A agotada (tope 20) → REF-B no hereda intentos: verificando y sigue sondeando', async () => {
    vi.useFakeTimers();
    const vista = await renderEnJsdom(
      <MemoryRouter>
        <BannerPorReferencia />
      </MemoryRouter>,
    );
    const flush = async () => {
      for (let i = 0; i < 4; i++) await vista.flush();
    };
    await flush();
    for (let i = 0; i < 19; i++) {
      await vi.advanceTimersByTimeAsync(15_000);
      await flush();
    }
    expect(mockInvoke).toHaveBeenCalledTimes(20);
    expect(bannerDe(vista.container)?.getAttribute('data-estado-pago')).toBe('agotado');

    await act(async () => {
      botonPorTexto(vista.container, /cambiar-a-ref-b/)?.click();
    });
    await flush();
    expect(mockInvoke).toHaveBeenCalledTimes(21);
    expect(bannerDe(vista.container)?.getAttribute('data-estado-pago')).toBe('verificando');

    await vi.advanceTimersByTimeAsync(15_000);
    await flush();
    expect(mockInvoke).toHaveBeenCalledTimes(22);
    expect(bannerDe(vista.container)?.getAttribute('data-estado-pago')).toBe('verificando');

    await vista.unmount();
  });
});

describe('WelcomePage con ?ref=', () => {
  it('monta el MISMO banner de estado y enlaza al perfil; al aprobar limpia la orden local', async () => {
    const fechaFin = new Date(Date.now() + 10 * 86_400_000).toISOString();
    mockSuscripciones = [
      { id: 3, modulo: 'manage', periodo: 'mensual', estado: 'activa', fecha_fin: fechaFin },
    ];
    mockInvoke.mockResolvedValue({
      data: { aprobado: true, estado: 'aprobado', entorno: 'sandbox' },
      error: null,
    });
    guardarPagoPendiente({ referencia: 'REF-W', modulos: ['manage'], periodo: 'mensual' });
    const { container, unmount } = await montar(<WelcomePage />, '/welcome?ref=REF-W');

    const banner = bannerDe(container);
    expect(banner?.getAttribute('data-estado-pago')).toBe('aprobado');
    expect(banner?.textContent).toContain('Civil Manager');
    // Enlace al perfil del propio Welcome (fuera del banner).
    expect(container.querySelector<HTMLAnchorElement>('a[href="/perfil"]')).not.toBeNull();
    // onResuelta del Welcome es limpiarPagoPendiente: la orden quedó resuelta y fuera.
    expect(leerPagoPendiente()).toBeNull();

    await unmount();
  });

  it('con ?ref=A y otra orden B ya guardada: pasa sin atribuirle módulos ni borrar B al resolver', async () => {
    const fechaFin = new Date(Date.now() + 10 * 86_400_000).toISOString();
    mockSuscripciones = [
      { id: 4, modulo: 'flow', periodo: 'anual', estado: 'activa', fecha_fin: fechaFin },
    ];
    mockInvoke.mockResolvedValue({
      data: { aprobado: true, estado: 'aprobado', entorno: 'sandbox' },
      error: null,
    });
    // B ya estaba guardada (otra pestaña/compra): el banner sigue a A del URL y al
    // resolverse A la limpieza condicional NO debe borrar B.
    guardarPagoPendiente({ referencia: 'REF-B', modulos: ['flow'], periodo: 'anual' });
    const { container, unmount } = await montar(<WelcomePage />, '/welcome?ref=REF-A');

    const banner = bannerDe(container);
    expect(banner?.getAttribute('data-estado-pago')).toBe('aprobado');
    expect(banner?.textContent).not.toContain('Activo hasta'); // módulos de B no son de A
    expect(leerPagoPendiente()?.referencia).toBe('REF-B');

    await unmount();
  });

  it('en www sin ?ref= conserva el seguimiento de la orden local', async () => {
    guardarPagoPendiente({ referencia: 'REF-LOCAL', modulos: ['flow'], periodo: 'anual' });
    mockInvoke.mockResolvedValue(RESP_PENDIENTE);
    const { container, unmount } = await montar(<WelcomePage />, '/welcome');
    expect(bannerDe(container)?.textContent).toContain('REF-LOCAL');

    await unmount();
  });

  it('el destino es ruta relativa (funciona en www y en app sin cambiar de origen)', () => {
    expect(destinoBienvenida('REF-42')).toBe('/pricing?ref=REF-42');
    expect(destinoBienvenida()).toBe('/perfil');
    expect(destinoBienvenida('REF-42')).not.toContain('civilcardex.com');
  });
});
