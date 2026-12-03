import { num } from './hydraulics.ts';
import { RIESGOS_BAJO_MINIMO_ALMACENAMIENTO } from './tables.ts';
import type { PisoRow, ZonaAlmacenamientoRci } from './types.ts';

export const PENDIENTE_ZONA = 'Por determinar';
export const ESPECIAL_ZONA = 'Almacenamiento alto o de diseño específico';
export const MISCELANEO_ZONA = 'Misceláneo';
export const OTRO_ZONA = 'Otro caso';
export const MIXTO_ZONA = 'Mercancía mixta';

/** Clave estable del piso para enlazar fichas de almacenamiento RCI (Red Contra Incendio): prioriza `planId` y cae a `planta` (o '' si ambos faltan). Ej: { planId: '12', planta: 'P1' } → '12'. */
export const pisoDeZona = (piso: { planId?: string; planta: string }): string =>
  String(piso.planId || piso.planta || '');
export const nuevoIdZona = (): string =>
  [...crypto.getRandomValues(new Uint32Array(2))].map((x) => x.toString(36)).join('-');
export const llevaRepisas = (z: ZonaAlmacenamientoRci): boolean =>
  /^(Estantería|Rack)/.test(z.disposicion ?? '');
export const esPlasticoA = (z: ZonaAlmacenamientoRci): boolean =>
  z.mercancia === 'Plástico grupo A';
/** Indica si la ficha eligió «Otro caso» en mercancía, disposición, embalaje o palé, lo que exige texto de detalle y saca la zona del cálculo simplificado. */
export const necesitaDetalleZona = (z: ZonaAlmacenamientoRci): boolean =>
  [z.mercancia, z.disposicion, z.embalaje, z.pale].some((v) => v === OTRO_ZONA);

/** Fichas de zonas agrupadas por la clave del piso (planId, o planta si el plano aún no tiene
 *  id) más las huérfanas: sin piso o con una clave que ya no existe. Ambos grupos conservan el
 *  orden original de las fichas. Ej: 2 fichas de '12' → porPiso.get('12') = [f1, f2]. */
export interface ZonasIndexadas {
  porPiso: Map<string, ZonaAlmacenamientoRci[]>;
  huerfanas: ZonaAlmacenamientoRci[];
}

/** Indexa las fichas para la tabla de tipologías. Una ficha sin clave o con clave ausente NO
 *  se asigna a nadie: queda como huérfana para reasignación explícita (nunca por nombre).
 *  Ej: claves {'12','13'} y fichas de '99' → huérfanas ['99']. */
export function indexarZonasPorPiso(
  clavesVivas: ReadonlySet<string>,
  zonas: readonly ZonaAlmacenamientoRci[],
): ZonasIndexadas {
  const porPiso = new Map<string, ZonaAlmacenamientoRci[]>();
  const huerfanas: ZonaAlmacenamientoRci[] = [];
  for (const z of zonas) {
    const clave = z.piso || '';
    if (!clave || !clavesVivas.has(clave)) {
      huerfanas.push(z);
      continue;
    }
    const grupo = porPiso.get(clave);
    if (grupo) grupo.push(z);
    else porPiso.set(clave, [z]);
  }
  return { porPiso, huerfanas };
}

/**
 * Clasifica una ficha de almacenamiento RCI (Red Contra Incendio) en 3 estados (fuera de alcance,
 * pendiente de datos o completo para revisión técnica), nunca como aprobación automática.
 * Hereda la altura de techo (m) de `piso.htecho` si `z.techo` está vacío, marca fuera de alcance
 * si el arrume > 3,66 m (12 ft) o riesgo < G2, y en misceláneo exige pila ≤ área ≤ recinto.
 * Ej: arrume = 4 m en piso Ordinario G2 → `{ fuera: true, estado: 'Fuera del alcance...' }`.
 * @param z - Ficha de zona de almacenamiento (alturas en m, áreas en m²).
 * @param piso - Fila del piso asociado (puede ser undefined si la ficha quedó huérfana).
 * @returns Estado textual, banderas `fuera`/`faltan`/`alturasInvalidas` y alturas parseadas (m).
 */
export function evaluarZona(z: ZonaAlmacenamientoRci, piso: PisoRow | undefined) {
  const arrume = num(z.arrume),
    techo = num(z.techo === '' || z.techo == null ? piso?.htecho : z.techo);
  const alturasInvalidas =
    (arrume !== null && arrume <= 0) ||
    (techo !== null && techo <= 0) ||
    (arrume !== null && techo !== null && arrume >= techo);
  const miscelaneo = z.tipo === MISCELANEO_ZONA;
  const valores = [z.tipo, z.mercancia, z.disposicion, z.embalaje, z.pale];
  if (llevaRepisas(z)) valores.push(z.repisa);
  if (esPlasticoA(z)) valores.push(z.expansion, z.encapsulado);
  if (miscelaneo) valores.push(z.unaPila);
  const medidas = miscelaneo ? [num(z.recinto), num(z.area), num(z.pila)] : [];
  if (miscelaneo && z.unaPila === 'No') medidas.push(num(z.separacion));
  const faltan =
    !z.nombre.trim() ||
    !piso?.riesgo ||
    valores.some((v) => !v || v === PENDIENTE_ZONA) ||
    arrume === null ||
    techo === null ||
    alturasInvalidas ||
    medidas.some((v) => v === null || v <= 0) ||
    (miscelaneo &&
      ((medidas[2] ?? 0) > (medidas[1] ?? 0) || (medidas[1] ?? 0) > (medidas[0] ?? 0))) ||
    (necesitaDetalleZona(z) && !z.detalle?.trim());
  const fuera =
    piso?.riesgo === 'Sin rociadores' ||
    RIESGOS_BAJO_MINIMO_ALMACENAMIENTO.has(piso?.riesgo ?? '') ||
    z.tipo === ESPECIAL_ZONA ||
    z.mercancia === MIXTO_ZONA ||
    z.mercancia?.startsWith('Especial ·') ||
    necesitaDetalleZona(z) ||
    (arrume !== null && arrume > 3.66);
  const estado = fuera
    ? 'Fuera del alcance del cálculo simplificado'
    : faltan
      ? 'Pendiente de datos'
      : 'Datos completos · requiere revisión técnica';
  return { estado, fuera, faltan, arrume, techo, alturasInvalidas };
}
