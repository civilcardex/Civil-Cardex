import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
// Mock del cliente de Supabase (rpc de obtener_catalogo): la fábrica delega en mockRpc para que
// cada test del estado de precios decida qué responde la "BD".
const mockRpc = vi.fn();
vi.mock('../../supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}));
import {
  CATALOGO,
  DESCUENTO_BASE,
  DESCUENTO_POR_MODULO,
  calcularTotalCentavos,
  descuentoAplicado,
  estadoPrecios,
  formatUSD,
  preciosBdCompletos,
  sincronizarPreciosBd,
  suscribirseAPreciosCambios,
} from '../catalog.ts';

describe('calcularTotalCentavos (USD)', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('un módulo mensual = $25.00 (sin descuento base)', () => {
    expect(calcularTotalCentavos(['flow'], 'mensual')).toBe(2500);
  });

  it('un módulo semestral = base 10% → $135.00', () => {
    expect(calcularTotalCentavos(['manage'], 'semestral')).toBe(13500); // 15000 × 0.90
  });

  it('un módulo anual = base 15% → $255.00', () => {
    expect(calcularTotalCentavos(['manage'], 'anual')).toBe(25500); // 30000 × 0.85
  });

  it('deduplica módulos repetidos', () => {
    expect(calcularTotalCentavos(['flow', 'flow'], 'mensual')).toBe(2500);
  });

  it('dos módulos mensual: +10% adicional Y volumen 2 puestos −10% → $40.50', () => {
    expect(calcularTotalCentavos(['flow', 'manage'], 'mensual')).toBe(4050); // 5000 × 0.90 × 0.90
  });

  it('dos módulos semestral: 0.80 acumulativo × 0.90 volumen → $216.00', () => {
    expect(calcularTotalCentavos(['flow', 'manage'], 'semestral')).toBe(21600); // 30000 × 0.80 × 0.90
  });

  it('dos módulos anual: 0.75 acumulativo × 0.90 volumen → $405.00', () => {
    expect(calcularTotalCentavos(['flow', 'manage'], 'anual')).toBe(40500); // 60000 × 0.75 × 0.90
  });

  it('descuentoAplicado acumula', () => {
    expect(descuentoAplicado([], 'mensual')).toBe(0);
    expect(descuentoAplicado(['flow'], 'mensual')).toBe(0);
    expect(descuentoAplicado(['flow'], 'semestral')).toBe(DESCUENTO_BASE.semestral);
    expect(descuentoAplicado(['flow', 'manage'], 'anual')).toBeCloseTo(
      0.15 + DESCUENTO_POR_MODULO,
      6,
    );
    // Catálogo actual = 2 módulos → máximo alcanzable 25% (el clamp 100% es red de seguridad).
    expect(descuentoAplicado(['flow', 'manage'], 'anual')).toBeLessThanOrEqual(1);
  });

  it('formatUSD muestra dólares con decimales (prefijo US$ inequívoco)', () => {
    expect(formatUSD(2500)).toBe('US$25.00');
    expect(formatUSD(13500)).toBe('US$135.00');
  });
});

/** Precio confirmado de BD DISTINTO al literal (flow mensual $30), con la forma EXACTA que
 *  devuelve el RPC obtener_catalogo (claves camelCase del jsonb_build_object del SQL). */
const PRECIOS_BD = {
  flow: {
    id: 'flow',
    precioMensualCentavos: 3000,
    precioSemestralCentavos: 18000,
    precioAnualCentavos: 36000,
  },
  manage: {
    id: 'manage',
    precioMensualCentavos: 2500,
    precioSemestralCentavos: 15000,
    precioAnualCentavos: 30000,
  },
};

describe('estado de precios (referencia → confirmado, SIN mutar CATALOGO)', () => {
  beforeEach(() => {
    mockRpc.mockReset();
  });

  it('estado inicial: referencia con los precios LISTA expuestos (nunca vacíos)', () => {
    const estado = estadoPrecios();
    expect(estado.estado).toBe('referencia');
    expect(estado.precios.flow).toEqual({ mensual: 2500, semestral: 15000, anual: 30000 });
    expect(estado.precios.manage).toEqual({ mensual: 2500, semestral: 15000, anual: 30000 });
  });

  it('sincronizarPreciosBd sin BD (error RPC) queda en referencia y el total usa literales', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'permission denied' } });
    const estado = await sincronizarPreciosBd();
    expect(estado.estado).toBe('referencia');
    expect(calcularTotalCentavos(['flow'], 'mensual')).toBe(2500); // literal, NO 3000
  });

  it('RPC ok → confirmado: expone precios, el total usa la BD y CATALOGO queda INTACTO', async () => {
    mockRpc.mockResolvedValue({ data: PRECIOS_BD, error: null });
    const estado = await sincronizarPreciosBd();
    expect(estado.estado).toBe('confirmado');
    expect(estado.precios.flow).toEqual({
      mensual: 3000,
      semestral: 18000,
      anual: 36000,
    });
    // El total del módulo confirmado sale de la BD ($30), no del literal ($25)…
    expect(calcularTotalCentavos(['flow'], 'mensual')).toBe(3000);
    // …y el módulo SIN precio cambiado sigue con el suyo.
    expect(calcularTotalCentavos(['manage'], 'mensual')).toBe(2500);
    // PRUEBA CLAVE de no-mutación: el singleton conserva los literales de referencia.
    expect(CATALOGO.find((m) => m.id === 'flow')?.precioMensualCentavos).toBe(2500);
    // Con TODOS los módulos leídos sí se puede cobrar cualquiera de ellos.
    expect(preciosBdCompletos(estado, ['flow', 'manage'])).toBe(true);
  });

  it('H-7: un módulo válido + otro sin fila de BD NO habilita el checkout de ambos', async () => {
    mockRpc.mockResolvedValue({ data: { flow: PRECIOS_BD.flow }, error: null });
    const estado = await sincronizarPreciosBd();
    expect(estado.estado).toBe('confirmado'); // flow sí se pinta con su precio de BD
    expect(estado.precios.flow).toEqual({ mensual: 3000, semestral: 18000, anual: 36000 });
    expect(estado.precios.manage).toBeUndefined(); // manage NO queda confirmado por arrastre
    expect(preciosBdCompletos(estado, ['flow'])).toBe(true);
    expect(preciosBdCompletos(estado, ['flow', 'manage'])).toBe(false); // Pagar bloqueado
  });

  it('preciosBdCompletos exige estado confirmado y un precio BD válido por módulo', () => {
    const referencia = estadoPrecios();
    expect(preciosBdCompletos(referencia, ['flow'])).toBe(false);
    const parcial = {
      estado: 'confirmado' as const,
      precios: { flow: { mensual: 3000, semestral: 18000, anual: 36000 } },
    };
    expect(preciosBdCompletos(parcial, ['flow'])).toBe(true);
    expect(preciosBdCompletos(parcial, ['manage'])).toBe(false);
    expect(preciosBdCompletos(parcial, ['flow', 'manage'])).toBe(false);
    expect(
      preciosBdCompletos(
        { estado: 'confirmado', precios: { flow: { mensual: 0, semestral: 1, anual: 1 } } },
        ['flow'],
      ),
    ).toBe(false);
  });

  it('fila de BD inválida (precio ≤ 0) no se confirma: ese módulo no entra al estado', async () => {
    mockRpc.mockResolvedValue({
      data: {
        flow: {
          precioMensualCentavos: 0,
          precioSemestralCentavos: 18000,
          precioAnualCentavos: 36000,
        },
      },
      error: null,
    });
    const estado = await sincronizarPreciosBd();
    expect(estado.estado).toBe('referencia'); // ningún módulo trajo los 3 precios válidos
  });

  it('lanzar (sin BD accesible) también cae a referencia, sin explotar', async () => {
    mockRpc.mockRejectedValue(new TypeError('supabase.rpc is not a function'));
    const estado = await sincronizarPreciosBd();
    expect(estado.estado).toBe('referencia');
  });

  it('suscribirseAPreciosCambios avisa en cada cambio y la baja corta las notificaciones', async () => {
    const vistas: string[] = [];
    const baja = suscribirseAPreciosCambios((e) => vistas.push(e.estado));
    mockRpc.mockResolvedValue({ data: PRECIOS_BD, error: null });
    await sincronizarPreciosBd(); // cargando → confirmado
    expect(vistas).toContain('cargando');
    expect(vistas).toContain('confirmado');
    baja();
    mockRpc.mockResolvedValue({ data: null, error: { message: 'x' } });
    await sincronizarPreciosBd(); // confirmado → referencia (NO notifica: ya está de baja)
    expect(vistas).not.toContain('referencia');
  });

  afterEach(async () => {
    // Dejar el store en referencia para no contaminar otros archivos (estado a nivel de módulo).
    mockRpc.mockResolvedValue({ data: null, error: { message: 'reset' } });
    await sincronizarPreciosBd();
  });
});
