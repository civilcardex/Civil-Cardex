/** Borrador de compra de /pricing (pedido pendiente): guarda en localStorage lo que el visitante
 *  eligió ANTES de ir a login/registro, para restaurarlo al volver (sin sesión se perdía la
 *  selección). Vence a 24 h y se valida estricto al leer: un borrador corrupto nunca siembra un
 *  precio o módulo inventado. Ej: pagar() sin sesión guarda {modulos:['flow'],periodo:'anual'}
 *  y tras iniciar sesión /pricing restaura la selección y avisa «Recuperamos tu pedido». */
import { devError } from '../../utils/devError.ts';
import {
  PUESTOS_TOPE_AUTOMATICO,
  type ModuloId,
  type Periodo,
  type PuestosPorModulo,
} from './catalog.ts';
import { esTipoCompra } from '../../../supabase/functions/_shared/purchaseType.ts';

/** Clave en localStorage (mismo prefijo civilflow_ del resto del estado de app). */
export const CLAVE_PEDIDO_PENDIENTE = 'civilflow_pedido_pendiente';

/** Horas que vive el borrador (24 h en ms): un pedido de ayer ya no garantiza el precio de hoy. */
export const VIDA_PEDIDO_MS = 24 * 60 * 60 * 1000;

/** Qué se compra y cómo: la misma selección de /pricing + si es renovación de algo vigente. */
export interface PedidoPendiente {
  modulos: ModuloId[];
  periodo: Periodo;
  modo: 'individual' | 'empresarial';
  /** Puestos por módulo en modo empresarial (individual = 1 por módulo, no se guarda). */
  puestos?: PuestosPorModulo;
  /** 'renovacion' = el pedido viene de un enlace "Renovar" o del chip de vencimiento. */
  tipo: 'nueva' | 'renovacion';
  /** Tipo de compra detectado (compra/renovacion/ampliacion/cambio_plan) para sembrar el
   *  aviso de fecha de efecto; ausente en borradores viejos → el server lo reclasifica. */
  tipoCompra?: string;
  /** Fecha ISO del efecto de un cambio de plan o ampliación (hoy), para el aviso del borrador. */
  fechaEfectoAviso?: string;
  /** Epoch en ms del momento del guardado (para expirar a 24 h). */
  guardadoEn: number;
}

/** ¿Es un módulo vendible? Ej: 'flow' → true; 'structure' o '' → false. */
function esModuloValido(v: unknown): v is ModuloId {
  return v === 'flow' || v === 'manage';
}

/** ¿Es uno de los 3 periodos de venta? Ej: 'semestral' → true; 'trimestral' → false. */
function esPeriodoValido(v: unknown): v is Periodo {
  return v === 'mensual' || v === 'semestral' || v === 'anual';
}

/** Sanea los puestos del borrador: claves desconocidas fuera, valores a entero 1..24
 *  (tope PUESTOS_TOPE_AUTOMATICO); lo que sobra ni siquiera se guarda. Ej: {flow:3, hack:99} → {flow:3}. */
function sanearPuestos(v: unknown): PuestosPorModulo | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const entrada = v as Record<string, unknown>;
  const salida: PuestosPorModulo = {};
  for (const [k, n] of Object.entries(entrada)) {
    if (!esModuloValido(k)) continue;
    if (typeof n !== 'number' || !Number.isFinite(n)) continue;
    const entero = Math.floor(n);
    if (entero >= 1 && entero <= PUESTOS_TOPE_AUTOMATICO) salida[k] = entero;
  }
  return Object.keys(salida).length > 0 ? salida : undefined;
}

/** Guarda el borrador de la compra actual. Devuelve false si localStorage está bloqueado
 *  (navegador en modo privado estricto): la compra sigue posible, solo se pierde la restauración.
 *  Ej: guardarPedidoPendiente({modulos:['flow'], periodo:'anual', modo:'individual', tipo:'nueva'}). */
export function guardarPedidoPendiente(pedido: Omit<PedidoPendiente, 'guardadoEn'>): boolean {
  try {
    const cuerpo: PedidoPendiente = { ...pedido, guardadoEn: Date.now() };
    localStorage.setItem(CLAVE_PEDIDO_PENDIENTE, JSON.stringify(cuerpo));
    return true;
  } catch (e) {
    devError('guardarPedidoPendiente:', e);
    return false;
  }
}

/** Lee el borrador vigente (≤24 h) y lo valida campo por campo; expirado o corrupto se borra y
 *  devuelve null. Ej: leerPedidoPendiente() → {modulos:['flow','manage'], periodo:'semestral',…}. */
export function leerPedidoPendiente(ahora: number = Date.now()): PedidoPendiente | null {
  let crudo: string | null = null;
  try {
    crudo = localStorage.getItem(CLAVE_PEDIDO_PENDIENTE);
  } catch {
    return null; // storage bloqueado: como si no hubiera borrador
  }
  if (!crudo) return null;
  const borrar = () => {
    try {
      localStorage.removeItem(CLAVE_PEDIDO_PENDIENTE);
    } catch {
      /* nada que hacer sin storage */
    }
  };
  let dato: unknown;
  try {
    dato = JSON.parse(crudo);
  } catch {
    borrar();
    return null;
  }
  if (!dato || typeof dato !== 'object' || Array.isArray(dato)) {
    borrar();
    return null;
  }
  const p = dato as Record<string, unknown>;
  const modulos = Array.isArray(p.modulos) ? [...new Set(p.modulos.filter(esModuloValido))] : [];
  const guardadoEn =
    typeof p.guardadoEn === 'number' && Number.isFinite(p.guardadoEn) ? p.guardadoEn : NaN;
  const valido =
    modulos.length > 0 &&
    esPeriodoValido(p.periodo) &&
    (p.modo === 'individual' || p.modo === 'empresarial') &&
    (p.tipo === 'nueva' || p.tipo === 'renovacion') &&
    Number.isFinite(guardadoEn);
  if (!valido) {
    borrar();
    return null;
  }
  if (ahora - guardadoEn > VIDA_PEDIDO_MS) {
    borrar(); // vencido: el precio puede haber cambiado, no se restaura
    return null;
  }
  const puestos = sanearPuestos(p.puestos);
  // tipoCompra/fechaEfectoAviso: campos NUEVOS (ronda compra-tipos) — si el borrador viejo no
  // los trae, quedan ausentes y el server reclasifica; un valor inválido se descarta, no invalida.
  const tipoCompra = esTipoCompra(p.tipoCompra) ? p.tipoCompra : undefined;
  const fechaEfectoAviso =
    typeof p.fechaEfectoAviso === 'string' && Number.isFinite(Date.parse(p.fechaEfectoAviso))
      ? p.fechaEfectoAviso
      : undefined;
  return {
    modulos,
    periodo: p.periodo as Periodo,
    modo: p.modo as 'individual' | 'empresarial',
    ...(puestos ? { puestos } : {}),
    tipo: p.tipo as 'nueva' | 'renovacion',
    ...(tipoCompra ? { tipoCompra } : {}),
    ...(fechaEfectoAviso ? { fechaEfectoAviso } : {}),
    guardadoEn,
  };
}

/** ¿Hay un borrador vigente? Login/Registro lo usan para decidir volver a /pricing en vez de
 *  /perfil. Ej: el usuario eligió plan sin sesión → tras crear cuenta aterriza de vuelta. */
export function hayPedidoPendiente(): boolean {
  return leerPedidoPendiente() !== null;
}

/** Borra el borrador. SOLO se llama cuando el checkout abrió con éxito (la orden ya vive en
 *  Paddle); antes no — un fallo de pasarela no debe hacer perder la selección.
 *  Ej: CheckoutModal onExitoso → limpiarPedidoPendiente(). */
export function limpiarPedidoPendiente(): void {
  try {
    localStorage.removeItem(CLAVE_PEDIDO_PENDIENTE);
  } catch {
    /* storage bloqueado: nada que borrar */
  }
}
