import { describe, expect, it, vi } from 'vitest';
// catalog.ts importa el cliente de Supabase al cargar: aquí solo se necesita que no lance.
const mockRpc = vi.fn();
vi.mock('../../lib/supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
}));
import type { EstadoPrecios } from '../../lib/subscriptions/catalog.ts';
import type { SuscripcionVigente } from '../../../supabase/functions/_shared/purchaseType.ts';
import { purchaseQuote, type PurchaseQuoteInput } from './purchaseQuote.ts';

/**
 * Caracterización pura de purchaseQuote (extracción A-PRICE): cada caso fija el reloj
 * (`ahoraMs`) y los precios por la entrada, y afirma los centavos EXACTOS que la página
 * calculaba en línea antes del corte — si un total se mueve 1 centavo, la suite grita.
 * Ej: ampliación a mitad de mes → 2125 centavos, no «aproximadamente US$21».
 */

const AHORA_MS = Date.parse('2026-01-01T00:00:00.000Z');
const enDias = (dias: number) => new Date(AHORA_MS + dias * 86_400_000).toISOString();

const PRECIOS_LISTA = {
  flow: { mensual: 2500, semestral: 15000, anual: 30000 },
  manage: { mensual: 2500, semestral: 15000, anual: 30000 },
};
const REF: EstadoPrecios = { estado: 'referencia', precios: PRECIOS_LISTA };
const CONFIRMADO: EstadoPrecios = { estado: 'confirmado', precios: PRECIOS_LISTA };

function fila(
  sobre: Partial<SuscripcionVigente> & { modulo: SuscripcionVigente['modulo'] },
): SuscripcionVigente {
  return { estado: 'activa', fecha_fin: enDias(20), ...sobre };
}

function cotizar(sobre: Partial<PurchaseQuoteInput>): ReturnType<typeof purchaseQuote> {
  return purchaseQuote({
    modulos: ['flow'],
    periodo: 'mensual',
    modo: 'individual',
    suscripciones: [],
    precios: REF,
    ahoraMs: AHORA_MS,
    ...sobre,
  });
}

describe('purchaseQuote: tipos de compra', () => {
  it('compra nueva: sin suscripción vigente cobra el período completo y no avisa', () => {
    const q = cotizar({});
    expect(q.tipoCompra).toBe('compra');
    expect(q.modo).toBe('individual');
    expect(q.totalCentavos).toBe(2500);
    expect(q.modulos).toEqual([
      expect.objectContaining({
        modulo: 'flow',
        tipo: 'compra',
        precioUnitarioCentavos: 2500,
        cantidadCobrada: 1,
        subtotalCentavos: 2500,
      }),
    ]);
    expect(q.avisoTipo).toBeNull();
    expect(q.reducciones).toEqual([]);
    expect(q.ampliacionesEsperadas).toEqual([]);
  });

  it('sin selección: total 0 y sin clasificación (la página pinta la compra vacía)', () => {
    const q = cotizar({ modulos: [] });
    expect(q.clasificacion).toBeNull();
    expect(q.totalCentavos).toBe(0);
    expect(q.modo).toBeNull();
    expect(q.tipoCompra).toBeNull();
    expect(q.ampliacionesEsperadas).toBeUndefined();
  });

  it('renovación: suscripción individual activa con el mismo cupo', () => {
    const q = cotizar({ suscripciones: [fila({ modulo: 'flow', puestos: 1 })] });
    expect(q.tipoCompra).toBe('renovacion');
    expect(q.modulos[0]?.tipo).toBe('renovacion');
    expect(q.totalCentavos).toBe(2500);
    expect(q.avisoTipo).toBeNull();
  });

  it('ampliación prorrateada: 3 → 5 puestos a mitad de mes cobra solo los 2 adicionales', () => {
    const fin = enDias(15);
    const q = cotizar({
      modulos: ['manage'],
      modo: 'empresarial',
      puestos: { manage: 5 },
      suscripciones: [fila({ modulo: 'manage', puestos: 3, fecha_fin: fin })],
    });
    expect(q.tipoCompra).toBe('ampliacion');
    // 15/30 × 2500 = 1250 por puesto adicional × 2 = 2500; volumen 5 puestos −15 % → 2125.
    expect(q.modulos[0]).toEqual(
      expect.objectContaining({
        tipo: 'ampliacion',
        puestosActuales: 3,
        puestosPedidos: 5,
        puestosAdicionales: 2,
        precioUnitarioCentavos: 1250,
        cantidadCobrada: 2,
        subtotalCentavos: 2500,
      }),
    );
    expect(q.totalCentavos).toBe(2125);
    expect(q.avisoTipo).toEqual({
      tipo: 'ampliacion',
      modulo: 'manage',
      puestosActuales: 3,
      puestosPedidos: 5,
      fechaFinBase: fin,
    });
    expect(q.ampliacionesEsperadas).toEqual([{ modulo: 'manage', cupo: 3, fin }]);
  });

  it('cambio de modalidad: empresarial activa (5) → pedido individual es cambio_plan y reduce cupo', () => {
    const fin = enDias(20);
    const q = cotizar({
      modulos: ['manage'],
      modo: 'individual',
      suscripciones: [fila({ modulo: 'manage', puestos: 5, fecha_fin: fin })],
      equipos: { manage: { cupo: 5, fin_ampliacion: fin, miembros: [{}, {}] } },
    });
    expect(q.tipoCompra).toBe('cambio_plan');
    expect(q.modulos[0]?.cambiaModalidad).toBe(true);
    expect(q.modulos[0]?.reduceCupo).toBe(true);
    expect(q.totalCentavos).toBe(2500);
    expect(q.avisoTipo).toEqual({ tipo: 'cambio_plan', modulo: 'manage' });
    // 2 miembros asignados y cupo nuevo 1 (titular): los 2 quedan sin puesto.
    expect(q.reducciones).toEqual([{ modulo: 'manage', puestosPedidos: 1, excedentes: 2 }]);
    expect(q.requiereConfirmacionReduccion).toBe(true);
  });

  it('reducción sin cambio de modalidad: empresarial 5 → 3 puestos exige confirmación', () => {
    const q = cotizar({
      modulos: ['flow'],
      modo: 'empresarial',
      puestos: { flow: 3 },
      suscripciones: [fila({ modulo: 'flow', puestos: 5 })],
      equipos: { flow: { cupo: 5, miembros: [{}, {}, {}, {}] } },
    });
    expect(q.tipoCompra).toBe('renovacion');
    expect(q.requiereConfirmacionReduccion).toBe(true);
    // 4 miembros − (3 pedidos − 1 titular) = 2 excedentes.
    expect(q.reducciones).toEqual([{ modulo: 'flow', puestosPedidos: 3, excedentes: 2 }]);
    // 3 × 2500 × (1 − 0.10 volumen) = 6750.
    expect(q.totalCentavos).toBe(6750);
  });

  it('el equipo manda sobre la fila: cupo efectivo y fin de ampliación sobrescriben la suscripción', () => {
    // La fila dice 1 puesto hasta +20 días; el equipo dice cupo 3 hasta +15 (fin_ampliacion).
    const finEquipo = enDias(15);
    const q = cotizar({
      modulos: ['flow'],
      modo: 'empresarial',
      puestos: { flow: 4 },
      suscripciones: [fila({ modulo: 'flow', puestos: 1 })],
      equipos: { flow: { cupo: 3, fin_ampliacion: finEquipo, miembros: [] } },
    });
    expect(q.tipoCompra).toBe('ampliacion');
    expect(q.modulos[0]?.puestosActuales).toBe(3);
    expect(q.modulos[0]?.puestosAdicionales).toBe(1);
    expect(q.modulos[0]?.fechaFinBase).toBe(finEquipo);
    // 1250 × 1 adicional × (1 − 0.10 volumen por 4 puestos) = 1125.
    expect(q.totalCentavos).toBe(1125);
  });

  it('dos módulos anuales individuales: descuentos acumulados como calcularTotalCentavos', () => {
    const q = cotizar({ modulos: ['flow', 'manage'], periodo: 'anual' });
    // 60000 × (1 − 0.25) × (1 − 0.10 volumen por 2 puestos) = 40500.
    expect(q.totalCentavos).toBe(40500);
    expect(q.modulos).toHaveLength(2);
  });
});

describe('purchaseQuote: precios confirmados vs referencia', () => {
  it('referencia/cargando NUNCA cobra un precio no confirmado (total con literales)', () => {
    const cargando: EstadoPrecios = {
      estado: 'cargando',
      precios: { ...PRECIOS_LISTA, flow: { mensual: 9999, semestral: 9999, anual: 9999 } },
    };
    const q = cotizar({ precios: cargando });
    expect(q.preciosConfirmados).toBe(false);
    expect(q.totalCentavos).toBe(2500);
  });

  it('confirmado por la BD: el total usa el precio confirmado de la entrada', () => {
    const confirmadoOtro: EstadoPrecios = {
      estado: 'confirmado',
      precios: { ...PRECIOS_LISTA, flow: { mensual: 3000, semestral: 18000, anual: 36000 } },
    };
    const q = cotizar({ precios: confirmadoOtro });
    expect(q.preciosConfirmados).toBe(true);
    expect(q.totalCentavos).toBe(3000);
    expect(cotizar({ precios: CONFIRMADO }).totalCentavos).toBe(2500);
  });
});
