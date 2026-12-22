// Unitarios PUROS de los TIPOS DE COMPRA (ronda 3 de suscripciones/pagos, 2026-12-03):
// cotizarAmpliacion (prorrateo a días restantes, mitad de período ≈ mitad de precio,
// bordes 0/full), calcularTotalOrdenConVerificacion (mezcla ampliación + compra, 409
// intacto), clasificarCompra (compra/renovación/ampliación/cambio_plan/reducción) y
// esMismaOrden (reutilización con modo/tipo). Sin base de datos ni SQL.
// Los escenarios SQL (registrar_intencion_pago/confirmar_pago_paddle/tramos) viven en
// compraTiposSqlContracts.test.mjs — registrar ese hermano en el paso CI de contratos.
import assert from 'node:assert/strict';
import { test } from 'node:test';

// ── Bloque A: unitarios de pricing/purchaseType/ordenAbierta ─────────────────────────────
const { cotizarAmpliacion, calcularTotalOrdenConVerificacion } = await import(
  '../functions/_shared/pricing.ts'
);
const { clasificarCompra, ampliacionesDe, alcanceDe } = await import(
  '../functions/_shared/purchaseType.ts'
);
const { elegirOrdenAbierta } = await import('../functions/crear-checkout/ordenAbierta.ts');

const enDias = (ms, dias) => new Date(ms + dias * 86_400_000).toISOString();

test('cotizarAmpliacion: mitad de período ≈ mitad de precio (redondeo a días enteros)', () => {
  const ahora = Date.parse('2026-12-03T12:00:00Z');
  // 15 días exactos de un período mensual de 30 → 50 %.
  assert.equal(cotizarAmpliacion(2500, 'mensual', enDias(ahora, 15), enDias(ahora, 0)), 1250);
  // Semestral: 90/180 = 50 %.
  assert.equal(cotizarAmpliacion(15000, 'semestral', enDias(ahora, 90), enDias(ahora, 0)), 7500);
  // Anual: ~mitad (183/365) con Math.round.
  const mitadAnual = cotizarAmpliacion(30000, 'anual', enDias(ahora, 183), enDias(ahora, 0));
  assert.equal(mitadAnual, Math.round((183 / 365) * 30000));
});

test('cotizarAmpliacion: bordes 0 días (vencido) y proporción literal de días restantes', () => {
  const ahora = Date.parse('2026-12-03T12:00:00Z');
  // Base ya vencido → 0 centavos (nada que prorratear).
  assert.equal(cotizarAmpliacion(2500, 'mensual', enDias(ahora, -1), enDias(ahora, 0)), 0);
  // La fórmula es LITERAL (diasRestantes/diasPeriodo × precio): 365 días sobre mensual (30)
  // da más de un período — no ocurre en la práctica (el fin de la ampliación = fin del base
  // vigente), pero la función pura no inventa topes.
  assert.equal(cotizarAmpliacion(2500, 'mensual', enDias(ahora, 365), enDias(ahora, 0)), 30417);
});

test('cotizarAmpliacion: sin fecha base → null (cotizar período completo); fechas ilegibles → null', () => {
  assert.equal(cotizarAmpliacion(2500, 'mensual', null, '2026-12-03T12:00:00Z'), null);
  assert.equal(cotizarAmpliacion(2500, 'mensual', 'no-es-fecha', '2026-12-03T12:00:00Z'), null);
  assert.equal(cotizarAmpliacion(NaN, 'mensual', enDias(Date.now(), 5)), null);
});

test('calcularTotalOrdenConVerificacion: ampliación + compra nueva se suman por módulo (desglose)', () => {
  const ahora = Date.parse('2026-12-03T12:00:00Z');
  const precios = {
    flow: { mensual: 2500, semestral: 15000, anual: 30000 },
    manage: { mensual: 2500, semestral: 15000, anual: 30000 },
  };
  // flow en ampliación (+2 puestos a mitad de mes) + manage nuevo (1 puesto completo).
  const r = calcularTotalOrdenConVerificacion(
    ['flow', 'manage'],
    'mensual',
    { flow: 3, manage: 1 },
    precios,
    undefined,
    { flow: { puestosAdicionales: 2, fechaFinBaseISO: enDias(ahora, 15) } },
    enDias(ahora, 0),
  );
  // flow: 1250 (prorrateado) × 2 adicionales = 2500; manage: 2500 × 1 = 2500 → bruto 5000
  // × (1 − 0.1 base por 2 módulos) × (1 − 0.1 volumen por 4 puestos) = 4050.
  assert.equal(r.totalCentavos, 4050);
  assert.equal(r.importeConfirmado, null);
  const flow = r.desglose.modulos.find((m) => m.modulo === 'flow');
  assert.equal(flow.prorrateado, true);
  assert.equal(flow.puestosAdicionales, 2);
  assert.equal(flow.subtotalCentavos, 2500);
  const manage = r.desglose.modulos.find((m) => m.modulo === 'manage');
  assert.equal(manage.prorrateado, undefined);
  assert.equal(manage.subtotalCentavos, 2500);
});

test('calcularTotalOrdenConVerificacion: el 409 sigue vivo con ampliaciones (importe ≠ total → false)', () => {
  const ahora = Date.parse('2026-12-03T12:00:00Z');
  const precios = { flow: { mensual: 2500, semestral: 15000, anual: 30000 } };
  const r = calcularTotalOrdenConVerificacion(
    ['flow'],
    'mensual',
    { flow: 2 },
    precios,
    999999, // importe que el cliente vio (basura) → importeConfirmado false
    { flow: { puestosAdicionales: 1, fechaFinBaseISO: enDias(ahora, 15) } },
    enDias(ahora, 0),
  );
  assert.equal(r.importeConfirmado, false);
});

test('clasificarCompra: compra, renovación, ampliación (+delta) y cambio_plan explícito válido', () => {
  const fin = enDias(Date.now(), 20);
  const subs = [
    { modulo: 'flow', estado: 'activa', fecha_fin: fin, puestos: 3 },
    { modulo: 'manage', estado: 'activa', fecha_fin: fin, puestos: 1 },
  ];
  // Módulo sin fila activa → compra.
  const compra = clasificarCompra({
    modulos: ['flow'],
    modoSolicitado: 'empresarial',
    puestos: { flow: 2 },
    suscripciones: [],
  });
  assert.equal(compra.tipoCompra, 'compra');
  assert.equal(compra.detalles[0].puestosActuales, 0);
  // Activa con puestos iguales → renovación.
  const renov = clasificarCompra({
    modulos: ['flow'],
    modoSolicitado: 'empresarial',
    puestos: { flow: 3 },
    suscripciones: subs,
  });
  assert.equal(renov.tipoCompra, 'renovacion');
  // Activa con puestos mayores → ampliación con delta 2 y fin del base.
  const amp = clasificarCompra({
    modulos: ['flow'],
    modoSolicitado: 'empresarial',
    puestos: { flow: 5 },
    suscripciones: subs,
  });
  assert.equal(amp.tipoCompra, 'ampliacion');
  assert.equal(amp.detalles[0].puestosAdicionales, 2);
  assert.equal(amp.detalles[0].fechaFinBase, fin);
  assert.deepEqual(ampliacionesDe(amp), {
    flow: { puestosAdicionales: 2, fechaFinBaseISO: fin },
  });
  // Cambio individual→empresarial pedido explícito con módulo activo individual → cambio_plan.
  const cambio = clasificarCompra({
    modulos: ['manage'],
    modoSolicitado: 'empresarial',
    puestos: { manage: 3 },
    suscripciones: subs,
    tipoSolicitado: 'cambio_plan',
  });
  assert.equal(cambio.tipoCompra, 'cambio_plan');
  assert.equal(cambio.esCambioPlan, true);
  assert.equal(cambio.requiereConfirmacionReduccion, false);
  // Cambio pedido SIN cruce real → cambioPlanInvalido (el edge lo rechaza con 400).
  const invalido = clasificarCompra({
    modulos: ['flow'],
    modoSolicitado: 'empresarial',
    puestos: { flow: 5 },
    suscripciones: subs,
    tipoSolicitado: 'cambio_plan',
  });
  assert.equal(invalido.cambioPlanInvalido, true);
});

test('clasificarCompra: reducción de cupo (cambio a individual) exige confirmación explícita', () => {
  const subs = [
    { modulo: 'manage', estado: 'activa', fecha_fin: enDias(Date.now(), 10), puestos: 5 },
  ];
  // Activa empresarial (5 puestos) → el cliente cruza a INDIVIDUAL con cambio_plan explícito.
  const r = clasificarCompra({
    modulos: ['manage'],
    modoSolicitado: 'individual',
    puestos: {},
    suscripciones: subs,
    tipoSolicitado: 'cambio_plan',
  });
  assert.equal(r.tipoCompra, 'cambio_plan');
  assert.equal(r.esCambioPlan, true, 'empresarial (5) → individual cruza modalidad');
  assert.equal(r.requiereConfirmacionReduccion, true, '5 puestos → 1 reduce el cupo');
  assert.equal(r.detalles[0].reduceCupo, true);
  assert.equal(r.detalles[0].puestosPedidos, 1);
  // Sin cruce de modalidad (empresarial → empresarial con menos puestos) NO es cambio de plan:
  // el tipo cae a renovación (puestos pedidos <= actuales) y el cambio_plan pedido sin cruce
  // queda marcado inválido (el edge lo rechaza con 400).
  const mismoModo = clasificarCompra({
    modulos: ['manage'],
    modoSolicitado: 'empresarial',
    puestos: { manage: 3 },
    suscripciones: subs,
  });
  assert.equal(mismoModo.tipoCompra, 'renovacion');
  assert.equal(mismoModo.requiereConfirmacionReduccion, true, 'bajar 5 → 3 igual reduce cupo');
});

test('alcanceDe: sella cupo base/objetivo, incremento, fecha y fin cotizados por módulo', () => {
  const fin = enDias(Date.now(), 20);
  const clasif = clasificarCompra({
    modulos: ['flow'],
    modoSolicitado: 'empresarial',
    puestos: { flow: 5 },
    suscripciones: [{ modulo: 'flow', estado: 'activa', fecha_fin: fin, puestos: 3 }],
  });
  const desglose = {
    modulos: [
      {
        modulo: 'flow',
        puestos: 5,
        precioUnitarioCentavos: 100,
        subtotalCentavos: 200,
        puestosAdicionales: 2,
        prorrateado: true,
        prorrateadoHasta: fin,
      },
    ],
    descuentoBasePct: 0,
    descuentoVolumenPct: 0,
    totalCentavos: 200,
    moneda: 'USD',
  };
  const alcance = alcanceDe(clasif, desglose, 'production', '2026-12-04T10:00:00Z');
  assert.deepEqual(alcance, {
    version: 1,
    modulos: {
      flow: {
        tipo: 'ampliacion',
        cupoBase: 3,
        incremento: 2,
        cupoObjetivo: 5,
        fechaEfecto: '2026-12-04T10:00:00Z',
        finCotizado: fin,
        importeCentavos: 200,
        moneda: 'USD',
        entorno: 'production',
      },
    },
  });
});

test('ordenAbierta: modo/tipo distintos abren orden nueva; null≈ausente reutiliza órdenes viejas', () => {
  const candidatas = [
    {
      referencia: 'ref-amp',
      modulos: ['flow'],
      periodo: 'anual',
      puestos_por_modulo: { flow: 5 },
      monto_centavos: 12000,
      modo: 'empresarial',
      tipo_compra: 'ampliacion',
    },
  ];
  const intento = {
    modulos: ['flow'],
    periodo: 'anual',
    puestosPorModulo: { flow: 5 },
    montoCentavos: 12000,
    modo: 'empresarial',
    tipoCompra: 'ampliacion',
  };
  assert.equal(elegirOrdenAbierta(candidatas, intento), 'ref-amp');
  // Otro tipo (renovación del mismo intento) → orden NUEVA.
  assert.equal(
    elegirOrdenAbierta(candidatas, { ...intento, tipoCompra: 'renovacion' }),
    null,
  );
  // Orden vieja sin modo/tipo + intento sin modo/tipo → compatible (null ≈ ausente).
  const vieja = [{ ...candidatas[0], modo: null, tipo_compra: null }];
  const sinSellado = { ...intento, modo: null, tipoCompra: null };
  assert.equal(elegirOrdenAbierta(vieja, sinSellado), 'ref-amp');
});
