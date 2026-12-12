import type { ModuloId, Periodo } from '../_shared/pricing.ts';
import {
  esModoCompra,
  esTipoCompra,
  type ModoCompra,
  type TipoCompra,
} from '../_shared/purchaseType.ts';

/** Forma cruda del cuerpo de la petición de checkout: todo llega sin validar del cliente, por eso cada campo es `unknown` (sin tipo garantizado) hasta que interpretarCuerpoCheckout lo revisa.
 *  Ej: { modulos: ['flow'], periodo: 'anual' } aún sin comprobar. */
export interface CuerpoCheckout {
  modulos?: unknown;
  periodo?: unknown;
  puestosPorModulo?: unknown;
  importeEsperadoCentavos?: unknown;
  modo?: unknown;
  tipoCompra?: unknown;
  ampliacionesEsperadas?: unknown;
}

/** Pedido de checkout con la forma ya revisada: módulos válidos sin duplicados y ordenados, período válido, y modo/tipo validados (null si no llegaron o no valen); así el handler solo calcula el precio y clasifica la compra.
 *  Ojo: `puestos` solo se conserva cuando venía como objeto; cada valor se sanea después al calcular (mínimo 1 por módulo).
 *  Ej: sin `puestosPorModulo` → puestos undefined; con modo 'otro' → modoSolicitado null. */
export interface PedidoCheckoutInterpretado {
  modulos: ModuloId[];
  periodo: Periodo;
  puestos: Record<string, number> | undefined;
  modoSolicitado: ModoCompra | null;
  tipoSolicitado: TipoCompra | null;
}

/** Interpreta el cuerpo del checkout separando la forma del cliente de precios y permisos: devuelve null si faltan módulos o el período no es válido. Ej: modulos ['manage','flow','flow'] → ['flow','manage'] ordenados sin duplicados. */
export function interpretarCuerpoCheckout(body: CuerpoCheckout): PedidoCheckoutInterpretado | null {
  const modulosRaw = Array.isArray(body.modulos) ? body.modulos : [];
  // Orden canónico (alfabético): la comparación de órdenes reutilizables y la descripción
  // del ítem de Paddle no dependen del orden en que el cliente mandó los módulos.
  const modulos = [...new Set(modulosRaw)]
    .filter((m): m is ModuloId => m === 'flow' || m === 'manage')
    .sort();
  const periodo: Periodo =
    body.periodo === 'anual' || body.periodo === 'semestral' || body.periodo === 'mensual'
      ? body.periodo
      : ('' as Periodo);
  if (modulos.length === 0 || !periodo) return null;

  const puestos =
    body.puestosPorModulo && typeof body.puestosPorModulo === 'object'
      ? (body.puestosPorModulo as Record<string, number>)
      : undefined;
  // modo/tipoCompra del cliente: opcionales (clientes viejos); se VALIDAN para no sellar
  // basura — un valor inválido se ignora (queda null y el server clasifica solo).
  const modoSolicitado: ModoCompra | null = esModoCompra(body.modo) ? body.modo : null;
  const tipoSolicitado: TipoCompra | null =
    body.tipoCompra === 'cambio_plan'
      ? 'cambio_plan'
      : esTipoCompra(body.tipoCompra)
        ? body.tipoCompra
        : null;

  return { modulos, periodo, puestos, modoSolicitado, tipoSolicitado };
}
