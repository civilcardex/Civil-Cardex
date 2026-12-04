import { num } from './hydraulics.ts';
import { RIESGOS_BAJO_MINIMO_ALMACENAMIENTO } from './tables.ts';
import type { PisoRow, ZonaAlmacenamientoRci } from './types.ts';

export const PENDIENTE_ZONA = 'Por determinar';
export const ESPECIAL_ZONA = 'Almacenamiento alto o de diseño específico';
export const MISCELANEO_ZONA = 'Misceláneo';
export const ARRUME_BAJO_ZONA = 'Arrume bajo';
export const OTRO_ZONA = 'Otro caso';
export const MIXTO_ZONA = 'Mercancía mixta';

/** Traducción de las etiquetas históricas de `pale` (formato anterior) a `estiba`.
 *  Solo «Sin palé» cambia de nombre; el resto conserva su etiqueta tal cual. */
const ESTIBA_DE_PALE: Record<string, string> = { 'Sin palé': 'Sin estiba' };

/**
 * Normaliza una ficha de almacenamiento al formato actual: `estiba` es la fuente y `pale`
 * (formato anterior) desaparece. Si `estiba` ya viene, se respeta; si falta, se traduce
 * `pale` («Sin palé» → «Sin estiba»; Madera, Plástico reforzado/no reforzado y Otro caso
 * conservan su etiqueta). Ej: { pale: 'Sin palé', … } → { estiba: 'Sin estiba', … }.
 */
export function normalizarZonaAlmacenamiento(z: ZonaAlmacenamientoRci): ZonaAlmacenamientoRci {
  if (z.pale === undefined) return z;
  const { pale, ...resto } = z;
  if (resto.estiba || !pale) return resto;
  return { ...resto, estiba: ESTIBA_DE_PALE[pale] ?? pale };
}

/** Arrume máximo (m) que cubre el cálculo simplificado: 3,66 m (12 ft) INCLUSIVE. Por encima
 *  (3,661 ya cuenta) la zona queda fuera del alcance y se diseña con NFPA 13 cap. 20–25. */
export const ARRUME_MAX = 3.66;

/** ¿La zona evaluada supera el arrume máximo? Ej: arrume 3,661 → true; 3,66 → false. */
export const superaArrume = (rev: { arrume: number | null }): boolean =>
  rev.arrume !== null && rev.arrume > ARRUME_MAX;

/** Nombres de los pisos (de `rows`) con alguna zona activa por encima del arrume máximo: su
 *  dimensionamiento no es válido hasta corregir la ficha. Ej: pisos [P1, P2] y una zona de P2
 *  con arrume 4 m → ['P2']. */
export function pisosFueraDeAlcance(
  rows: readonly PisoRow[],
  zonas: readonly ZonaAlmacenamientoRci[] | undefined,
  solo?: readonly number[],
): string[] {
  const fuera: string[] = [];
  rows.forEach((p, i) => {
    if (solo && !solo.includes(i)) return;
    const clave = pisoDeZona(p);
    const excede = (zonas ?? []).some((z) => z.piso === clave && superaArrume(evaluarZona(z, p)));
    if (excede) fuera.push(p.nombre || `Piso ${i + 1}`);
  });
  return fuera;
}

/** Clave estable del piso para enlazar fichas de almacenamiento RCI (Red Contra Incendio): prioriza `planId` y cae a `planta` (o '' si ambos faltan). Ej: { planId: '12', planta: 'P1' } → '12'. */
export const pisoDeZona = (piso: { planId?: string; planta: string }): string =>
  String(piso.planId || piso.planta || '');
export const nuevoIdZona = (): string =>
  [...crypto.getRandomValues(new Uint32Array(2))].map((x) => x.toString(36)).join('-');
export const llevaRepisas = (z: ZonaAlmacenamientoRci): boolean =>
  /^(Estantería|Rack)/.test(z.disposicion ?? '');
export const esPlasticoA = (z: ZonaAlmacenamientoRci): boolean =>
  z.mercancia === 'Plástico grupo A';
/** Indica si la ficha eligió «Otro caso» en mercancía, disposición, embalaje o estiba, lo que exige texto de detalle y saca la zona del cálculo simplificado. */
export const necesitaDetalleZona = (z: ZonaAlmacenamientoRci): boolean =>
  [z.mercancia, z.disposicion, z.embalaje, z.estiba].some((v) => v === OTRO_ZONA);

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
 * si el arrume > 3,66 m (12 ft), riesgo < G2, o plásticos grupo A fuera de la excepción
 * (misceláneo/arrume bajo ≤ 3,66 m, no expandido y sin encapsular), y en misceláneo exige
 * pila ≤ área ≤ recinto.
 * Ej: arrume = 4 m en piso Ordinario G2 → `{ fuera: true, estado: 'Fuera del alcance...' }`.
 * @param z - Ficha de zona de almacenamiento (alturas en m, áreas en m²).
 * @param piso - Fila del piso asociado (puede ser undefined si la ficha quedó huérfana).
 * @returns Estado textual, banderas `fuera`/`faltan`/`alturasInvalidas` y alturas parseadas (m).
 */
export function evaluarZona(z: ZonaAlmacenamientoRci, piso: PisoRow | undefined) {
  const arrume = num(z.arrume);
  /* La altura de techo de la zona SIEMPRE es la del piso (columna «H techo», ped. usuario
   * 2026-12-04): el campo techo de fichas viejas se conserva en el dato pero ya no aplica. */
  const techo = num(piso?.htecho);
  const alturasInvalidas =
    (arrume !== null && arrume <= 0) ||
    (techo !== null && techo <= 0) ||
    (arrume !== null && techo !== null && arrume >= techo);
  const miscelaneo = z.tipo === MISCELANEO_ZONA;
  // Disposición sin informar: no se puede saber si hay rack → no se clasifica «fuera»
  // por plásticos; la ficha queda pendiente de datos.
  const disposicionDesconocida = !z.disposicion || z.disposicion === PENDIENTE_ZONA;
  const valores = [z.tipo, z.mercancia, z.disposicion, z.embalaje, z.estiba];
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
  /* Plásticos grupo A: NFPA 13 cap. 20+ los diseña por capítulos de almacenamiento (curvas
   * específicas), no por las curvas de ocupación. Excepción según norma: almacenamiento bajo
   * SIN RACK (Misceláneo o Arrume bajo) a ≤ 3,66 m (12 ft) de plástico NO expandido y SIN
   * encapsular, que se puede proteger con criterios de ocupación ordinaria. Con rack
   * (Estantería/Rack) o disposición sin informar NO entra en la excepción. */
  const plasticoAlcanceSimplificado =
    esPlasticoA(z) &&
    !disposicionDesconocida &&
    !llevaRepisas(z) &&
    (z.tipo === MISCELANEO_ZONA || z.tipo === ARRUME_BAJO_ZONA) &&
    arrume !== null &&
    arrume <= ARRUME_MAX &&
    z.expansion === 'No expandido' &&
    z.encapsulado === 'No';
  const excedeArrume = arrume !== null && arrume > ARRUME_MAX;
  const fuera =
    piso?.riesgo === 'Sin rociadores' ||
    RIESGOS_BAJO_MINIMO_ALMACENAMIENTO.has(piso?.riesgo ?? '') ||
    z.tipo === ESPECIAL_ZONA ||
    z.mercancia === MIXTO_ZONA ||
    z.mercancia?.startsWith('Especial ·') ||
    necesitaDetalleZona(z) ||
    (esPlasticoA(z) && !disposicionDesconocida && !plasticoAlcanceSimplificado) ||
    excedeArrume;
  /* El arrume por encima de 3,66 m se nombra aparte: es el límite del módulo (NFPA 13 cap. 20-25).
     Se muestra el valor tal cual se digitó (3,661 no se redondea a 3,66). */
  const estado = excedeArrume
    ? `Fuera del alcance · arrume ${String(arrume).replace('.', ',')} m > 3,66 m`
    : fuera
      ? 'Fuera del alcance del cálculo simplificado'
      : faltan
        ? 'Pendiente de datos'
        : 'Datos completos · requiere revisión técnica';
  return { estado, fuera, faltan, arrume, techo, alturasInvalidas };
}
