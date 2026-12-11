/**
 * Tipos de nodo puntual del plano (bajantes, cajas, gabinetes…): viven en el MISMO
 * array `engine.bajantes` y en la misma tabla BD por diseño (geometría puntual común),
 * pero cada variante tiene reglas propias. Los predicados de lista blanca de este
 * módulo son la única fuente de verdad: una regla nueva debe declarar qué tipos
 * acepta aquí, no filtrar con listas negras en cada archivo.
 */

/** Discriminador de variante de nodo puntual (almacenado en BD y en el snapshot local). */
export type TipoNodoPuntual =
  | 'bajante'
  | 'montante'
  | 'caja_san'
  | 'caja_ll'
  | 'gabinete'
  | 'canal'
  | 'bomba'
  | 'contador'
  | 'red_publica'
  | 'calentador';

import type {
  BajanteVertical,
  BombaCaja,
  CajaRegistro,
  CalentadorEquipo,
  CanalLluvias,
  ContadorEquipo,
  GabineteRci,
  MontantePlano,
  PlanoBajante,
  RedPublicaEquipo,
} from './PlanoState.ts';

/** Todos los tipos válidos (para validar en los bordes de entrada: BD, JSON local). */
export const TIPOS_NODO_PUNTUAL: readonly TipoNodoPuntual[] = [
  'bajante',
  'montante',
  'caja_san',
  'caja_ll',
  'gabinete',
  'canal',
  'bomba',
  'contador',
  'red_publica',
  'calentador',
];

/** ¿El valor es un discriminador de nodo puntual conocido? */
export function esTipoNodoPuntual(v: unknown): v is TipoNodoPuntual {
  return typeof v === 'string' && (TIPOS_NODO_PUNTUAL as readonly string[]).includes(v);
}

/** Normaliza un `tipo` entrante (BD/JSON) al discriminador válido; lo desconocido cae a 'bajante' (legacy). */
export function normalizarTipoNodo(v: unknown): TipoNodoPuntual {
  return esTipoNodoPuntual(v) ? v : 'bajante';
}

/** ¿Es un nodo puntual del plano? (cualquiera de las variantes de `engine.bajantes`). */
export function esNodoPuntual(el: object | null | undefined): el is PlanoBajante {
  return el != null && (esTipoNodoPuntual((el as { tipo?: unknown }).tipo) || '_circ' in el);
}

export function esBajanteVertical(b: { tipo?: string } | null | undefined): b is BajanteVertical {
  return b?.tipo === 'bajante';
}

export function esMontante(b: { tipo?: string } | null | undefined): b is MontantePlano {
  return b?.tipo === 'montante';
}

/** Tubería vertical que atraviesa pisos (destino/origen entre pisos). */
export function esVertical(
  b: { tipo?: string } | null | undefined,
): b is BajanteVertical | MontantePlano {
  return b?.tipo === 'bajante' || b?.tipo === 'montante';
}

export function esCaja(b: { tipo?: string } | null | undefined): b is CajaRegistro {
  return b?.tipo === 'caja_san' || b?.tipo === 'caja_ll';
}

export function esGabinete(b: { tipo?: string } | null | undefined): b is GabineteRci {
  return b?.tipo === 'gabinete';
}

export function esCanal(b: { tipo?: string } | null | undefined): b is CanalLluvias {
  return b?.tipo === 'canal';
}

export function esBomba(b: { tipo?: string } | null | undefined): b is BombaCaja {
  return b?.tipo === 'bomba';
}

/** Equipos puntuales de alimentación (no son líneas troncales entre pisos). */
export function esEquipoPuntual(
  b: { tipo?: string } | null | undefined,
): b is ContadorEquipo | RedPublicaEquipo | CalentadorEquipo {
  return b?.tipo === 'contador' || b?.tipo === 'red_publica' || b?.tipo === 'calentador';
}

/* Accesores de campos exclusivos por variante: sin esto, cada consumidor tendría que
 * estrechar el tipo a mano para leerlos. Devuelven undefined fuera de su variante. */

/** Canal ll que contiene al bajante (solo `BajanteVertical`). */
export function canalIdDe(b: { tipo?: string } | null | undefined): string | null | undefined {
  return esBajanteVertical(b) ? b.canalId : undefined;
}

/** Relación de llenado R (solo verticales: `BajanteVertical` y `MontantePlano`): el panel y el
 * menú la editan en ambos — restringirla al bajante borraba el valor del montante al guardar. */
export function bajRDe(b: { tipo?: string } | null | undefined): number | undefined {
  return esVertical(b) ? b.bajR : undefined;
}

/** Bajante ligado a una bomba de piso inferior (solo `BajanteVertical`). */
export function bombaEnIdDe(b: { tipo?: string } | null | undefined): string | null | undefined {
  return esBajanteVertical(b) ? b.bombaEnId : undefined;
}

/** Altura de derivación del montante rci (solo `MontantePlano`). */
export function altDerivDe(b: { tipo?: string } | null | undefined): number | undefined {
  return esMontante(b) ? b.altDeriv : undefined;
}

/** Código del montante que alimenta al gabinete (solo `GabineteRci`). */
export function montanteDe(b: { tipo?: string } | null | undefined): string | undefined {
  return esGabinete(b) ? b.montante : undefined;
}

/** El canal completo cuando el nodo es canal (`CanalLluvias`). */
export function canalDe(b: { tipo?: string } | null | undefined): CanalLluvias | undefined {
  return esCanal(b) ? b : undefined;
}

/** Id de la caja que originó la bomba (solo `BombaCaja`). */
export function cajaOrigenIdDe(b: { tipo?: string } | null | undefined): string | null | undefined {
  return esBomba(b) ? b.cajaOrigenId : undefined;
}

/** Diámetro de conexión del equipo (solo `ContadorEquipo` y `CalentadorEquipo`): la tabla de
 * gas lo edita en ambos — restringirlo al contador borraba la conexión del calentador al guardar. */
export function acoDiamDe(b: { tipo?: string } | null | undefined): string | undefined {
  return b?.tipo === 'contador' || b?.tipo === 'calentador'
    ? (b as ContadorEquipo | CalentadorEquipo).acoDiam
    : undefined;
}

/** Capacidad del calentador (solo `CalentadorEquipo`). */
export function capacidadDe(b: { tipo?: string } | null | undefined): string | undefined {
  return b?.tipo === 'calentador' ? (b as CalentadorEquipo).capacidad : undefined;
}

/** Simultaneidad del calentador en % (solo `CalentadorEquipo`). */
export function factorSimDe(b: { tipo?: string } | null | undefined): number | undefined {
  return b?.tipo === 'calentador' ? (b as CalentadorEquipo).factorSim : undefined;
}

/** Agotividad de `switch`: si el compilador llega aquí, falta una variante nueva. */
export function assertNever(x: never): never {
  throw new Error(`Tipo de nodo puntual no contemplado: ${String(x)}`);
}
