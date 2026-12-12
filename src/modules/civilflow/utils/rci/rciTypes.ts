/** «Nivel tipo» del diseño RCI (Red Contra Incendio): el nombre con el que el usuario agrupa
 *  pisos repetidos para no volver a digitar sus criterios, sin tocar planos. Ej: definir «A»
 *  en Piso 1 (★) y asignarlo a Piso 2 y 3 copia las características editables del ★ en ambos. */
import type { PisoRow, RciState, ZonaAlmacenamientoRci } from '../../lib/rci/types.ts';
import { nuevoIdZona, pisoDeZona } from '../../lib/rci/storageZones.ts';

/** Normaliza un nivel tipo a MAYÚSCULAS sin espacios de borde (« a » → «A»). */
export function normalizarTipo(v: unknown): string {
  return String(v ?? '')
    .trim()
    .toUpperCase();
}

/* Campos editables que se copian al asignar un tipo o editar su piso base. */
const CRITERIOS_TIPO = [
  'uso',
  'almacen',
  'riesgo',
  'sistema',
  'htecho',
  'qr',
  'constr',
  'techoIncl',
  'ocultoComb',
  'K',
  'Pmin',
  'S',
  'L',
  'Dmuro',
  'salida',
  'vreg',
  'vrp',
] as const satisfies readonly (keyof PisoRow)[];

/** Nombre del piso ★ de un tipo: el guardado, si sigue vivo; si no, el primer piso del tipo. */
export function repDeTipo(estado: RciState, tipo: string): string {
  const t = normalizarTipo(tipo);
  if (!t) return '';
  const filas = estado.pisos.rows.filter((p) => normalizarTipo(p.pisoTipo) === t);
  const guardado = String(estado.pisos.tipoRep?.[t] || '').trim();
  if (guardado && filas.some((p) => p.nombre === guardado)) return guardado;
  return filas[0]?.nombre || '';
}

/** ¿Este piso es el ★ de su nivel tipo? El ★ nunca se reasigna al asignar más pisos. */
export function esRepDeTipo(estado: RciState, i: number): boolean {
  const p = estado.pisos.rows[i];
  const t = normalizarTipo(p?.pisoTipo);
  return !!t && !!p.nombre && repDeTipo(estado, t) === p.nombre;
}

/** Carga las fichas base e identifica copias antiguas exactas, sin tocar las fichas propias. */
export function inicializarZonasDeTipo(estado: RciState, i: number): RciState {
  const fila = estado.pisos.rows[i];
  if (!fila || fila.almacen === 'No') return estado;
  const tipo = normalizarTipo(fila.pisoTipo);
  if (!tipo) return estado;
  const nombre = repDeTipo(estado, tipo);
  const base = estado.pisos.rows.find(
    (p) => p.nombre === nombre && normalizarTipo(p.pisoTipo) === tipo,
  );
  if (!base || base === fila || base.almacen !== 'Sí') return estado;
  const origen = pisoDeZona(base);
  const destino = pisoDeZona(fila);
  if (!origen || !destino || origen === destino) return estado;

  const zonas = estado.clas.zonasAlmacenamiento ?? [];
  const originales = fichas(estado, origen);
  if (fila.zonasInicializadas) {
    const conocidas = new Set(
      zonas.filter((z) => z.piso === destino && z.zonaBaseId).map((z) => z.zonaBaseId),
    );
    let cambio = false;
    const anotadas = zonas.map((z) => {
      if (z.piso !== destino || z.zonaBaseId || z.personalizada) return z;
      const original = originales.find(
        (a) => !conocidas.has(a.id) && firmaZona(a) === firmaZona(z),
      );
      if (!original) return z;
      conocidas.add(original.id);
      cambio = true;
      return { ...z, zonaBaseId: original.id };
    });
    return cambio ? { ...estado, clas: { ...estado.clas, zonasAlmacenamiento: anotadas } } : estado;
  }
  if (zonas.some((z) => z.piso === destino)) return estado;
  const copias = originales.map((z) => copiarZona(z, destino));
  if (!copias.length && fila.almacen === 'Sí') return estado;
  const rows = estado.pisos.rows.map((p, j) =>
    j === i ? { ...p, almacen: 'Sí', zonasInicializadas: copias.length > 0 } : p,
  );
  return {
    ...estado,
    pisos: { ...estado.pisos, rows },
    clas: copias.length
      ? { ...estado.clas, zonasAlmacenamiento: [...zonas, ...copias] }
      : estado.clas,
  };
}

function copiarZona(
  z: ZonaAlmacenamientoRci,
  piso: string,
  id = nuevoIdZona(),
): ZonaAlmacenamientoRci {
  return { ...z, id, piso, zonaBaseId: z.id, personalizada: undefined };
}

function fichas(estado: RciState, clave: string): ZonaAlmacenamientoRci[] {
  return (estado.clas.zonasAlmacenamiento ?? []).filter((z) => z.piso === clave);
}

/** Reconoce copias antiguas solo si coinciden con una ficha original sin sus identificadores. */
function firmaZona(z: ZonaAlmacenamientoRci): string {
  return JSON.stringify(
    Object.entries(z)
      .filter(([k]) => !['id', 'piso', 'zonaBaseId', 'personalizada'].includes(k))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

/** Lleva las fichas de zona del piso base al piso destino cuando cambia el piso o se reactiva el
 *  almacenamiento, conservando las personalizadas y las omitidas. Ej: destino igual al piso base →
 *  devuelve el estado sin tocar. */
function sincronizarZonas(
  estado: RciState,
  fila: PisoRow,
  base: PisoRow | undefined,
  anteriores: ZonaAlmacenamientoRci[],
  cambioDeTipo: boolean,
): RciState {
  const destino = pisoDeZona(fila);
  if (!destino || (base && destino === pisoDeZona(base))) return estado;
  if (!cambioDeTipo && fila.almacen !== 'Sí') return estado;
  const todas = estado.clas.zonasAlmacenamiento ?? [];
  const actuales = fichas(estado, destino);
  const nuevas =
    base?.almacen === 'Sí' && fila.almacen === 'Sí' ? fichas(estado, pisoDeZona(base)) : [];
  const porId = new Map(nuevas.map((z) => [z.id, z]));
  const omitidas = new Set(cambioDeTipo ? [] : fila.zonasOmitidas);
  const usadas = new Set<string>();
  const resultado: ZonaAlmacenamientoRci[] = [];
  for (const z of actuales) {
    const id =
      z.zonaBaseId ??
      (fila.zonasInicializadas && !z.personalizada
        ? anteriores.find((a) => !usadas.has(a.id) && firmaZona(a) === firmaZona(z))?.id
        : undefined);
    if (!id) {
      resultado.push(z);
      continue;
    }
    usadas.add(id);
    const original = cambioDeTipo ? undefined : porId.get(id);
    if (z.personalizada) {
      resultado.push(original ? z : { ...z, zonaBaseId: undefined });
    } else if (original && !omitidas.has(id)) {
      resultado.push(copiarZona(original, destino, z.id));
    }
  }
  for (const z of nuevas) {
    if ((cambioDeTipo || !usadas.has(z.id)) && !omitidas.has(z.id)) {
      resultado.push(copiarZona(z, destino));
    }
  }
  if (!actuales.length && !resultado.length) return estado;
  return {
    ...estado,
    pisos: {
      ...estado.pisos,
      rows: estado.pisos.rows.map((p) => (p === fila ? { ...p, zonasInicializadas: true } : p)),
    },
    clas: {
      ...estado.clas,
      zonasAlmacenamiento: [...todas.filter((z) => z.piso !== destino), ...resultado],
    },
  };
}

/** Al reactivar almacenamiento, trae las fichas vigentes sin perder los cambios locales. */
export function reactivarZonasDeTipo(estado: RciState, i: number): RciState {
  const fila = estado.pisos.rows[i];
  const tipo = normalizarTipo(fila?.pisoTipo);
  const nombre = repDeTipo(estado, tipo);
  const base = estado.pisos.rows.find(
    (p) => p.nombre === nombre && normalizarTipo(p.pisoTipo) === tipo,
  );
  if (!fila || !base || base === fila || base.almacen !== 'Sí') return estado;
  return sincronizarZonas(estado, fila, base, fichas(estado, pisoDeZona(base)), false);
}

/** Propaga una edición del piso base sin modificar campos locales que no cambiaron en el base. */
export function propagarCambioDeBase(antes: RciState, despues: RciState, i: number): RciState {
  if (!esRepDeTipo(despues, i)) return despues;
  const base = despues.pisos.rows[i];
  const previa = antes.pisos.rows[i];
  const tipo = normalizarTipo(base.pisoTipo);
  const claves = CRITERIOS_TIPO.filter((k) => previa?.[k] !== base[k]);
  const anteriores = fichas(antes, pisoDeZona(base));
  const nuevas = fichas(despues, pisoDeZona(base));
  const cambiaronZonas =
    claves.includes('almacen') ||
    anteriores.length !== nuevas.length ||
    anteriores.some((z, j) => z !== nuevas[j]);
  if (!claves.length && !cambiaronZonas) return despues;
  const rows = despues.pisos.rows.map((p, j) => {
    if (j === i || normalizarTipo(p.pisoTipo) !== tipo) return p;
    return { ...p, ...Object.fromEntries(claves.map((k) => [k, base[k]])) };
  });
  const estado = { ...despues, pisos: { ...despues.pisos, rows } };
  return cambiaronZonas
    ? rows.reduce(
        (e, p, j) =>
          j !== i && normalizarTipo(p.pisoTipo) === tipo
            ? sincronizarZonas(e, p, base, anteriores, false)
            : e,
        estado,
      )
    : estado;
}

/** Tipos existentes con su ★ y cuántos pisos tienen, para el desplegable de Asignación. */
export function tiposDe(estado: RciState): { tipo: string; rep: string; count: number }[] {
  const tipos = new Map<string, { tipo: string; rep: string; count: number }>();
  for (const p of estado.pisos.rows) {
    const t = normalizarTipo(p.pisoTipo);
    if (!t) continue;
    const actual = tipos.get(t) || { tipo: t, rep: repDeTipo(estado, t), count: 0 };
    actual.count += 1;
    tipos.set(t, actual);
  }
  return [...tipos.values()].sort((a, b) => a.tipo.localeCompare(b.tipo, 'es'));
}

/** Copia los campos editables del piso ★ y conserva nombre, cota, plano y fichas propias. */
export function copiarCriterios(dest: PisoRow, src: PisoRow): PisoRow {
  const copia: Record<string, unknown> = { ...dest };
  const origen = src as unknown as Record<string, unknown>;
  for (const k of CRITERIOS_TIPO) copia[k] = origen[k];
  return copia as unknown as PisoRow;
}

/** Reconstruye `tipoRep` para que cada tipo apunte a un piso vivo (y poda tipos huérfanos). */
function normalizarRep(
  rows: PisoRow[],
  tipoRep: Record<string, string> | undefined,
): Record<string, string> {
  const salida: Record<string, string> = {};
  const tipos = new Set(rows.map((p) => normalizarTipo(p.pisoTipo)).filter(Boolean));
  for (const t of tipos) {
    const guardado = String(tipoRep?.[t] || '').trim();
    const filas = rows.filter((p) => normalizarTipo(p.pisoTipo) === t);
    salida[t] = filas.find((p) => p.nombre === guardado)?.nombre || filas[0]?.nombre || '';
  }
  return salida;
}

/**
 * Asigna (o quita) el nivel tipo de un piso. Al asignar un tipo ya existente se COPIAN los
 * criterios del ★; al crear uno nuevo el piso pasa a ser el ★. Reasignar el mismo tipo
 * resincroniza la copia con el ★. Ej: asignarTipo(estado, 2, 'A') copia riesgo/S/L de Piso 1.
 */
export function asignarTipo(estado: RciState, i: number, tipoRaw: string): RciState {
  const tipo = normalizarTipo(tipoRaw);
  const fila = estado.pisos.rows[i];
  if (!fila) return estado;
  const repPrevio = repDeTipo(estado, tipo);
  const origen = estado.pisos.rows.find(
    (p) => p.nombre === repPrevio && normalizarTipo(p.pisoTipo) === tipo,
  );
  const tipoAnterior = normalizarTipo(fila.pisoTipo);
  const repAnterior = repDeTipo(estado, tipoAnterior);
  const baseAnterior = estado.pisos.rows.find(
    (p) => p.nombre === repAnterior && normalizarTipo(p.pisoTipo) === tipoAnterior,
  );
  const cambioDeTipo = tipo !== tipoAnterior;
  const rows = estado.pisos.rows.map((p, j) => {
    if (j !== i) return p;
    /* `tip` es el forzado legado T1/T2: NO se toca. El motor lo ignora mientras haya
       `pisoTipo`, y al quitar el tipo queda exactamente el estado anterior del piso. */
    const base: PisoRow = { ...p };
    if (!tipo) return { ...base, pisoTipo: '' };
    return copiarCriterios(
      {
        ...base,
        pisoTipo: tipo,
        ...(cambioDeTipo && base.zonasOmitidas ? { zonasOmitidas: undefined } : {}),
      },
      origen || base,
    );
  });
  const guardado = { ...(estado.pisos.tipoRep || {}) };
  if (tipo && !repPrevio) guardado[tipo] = fila.nombre || '';
  const siguiente = {
    ...estado,
    pisos: { ...estado.pisos, rows, tipoRep: normalizarRep(rows, guardado) },
  };
  if (origen && origen !== fila) {
    const anterior = baseAnterior && baseAnterior !== fila ? baseAnterior : undefined;
    return sincronizarZonas(
      siguiente,
      rows[i],
      origen,
      anterior ? fichas(estado, pisoDeZona(anterior)) : [],
      cambioDeTipo,
    );
  }
  if (cambioDeTipo && baseAnterior && baseAnterior !== fila && tipo) {
    return sincronizarZonas(
      siguiente,
      rows[i],
      undefined,
      fichas(estado, pisoDeZona(baseAnterior)),
      true,
    );
  }
  return siguiente;
}

/**
 * Renombra un nivel tipo en TODOS sus pisos (variantes incluidas) y traslada su ★.
 * Devuelve null si el nombre ya existe: fusionar tipos con criterios distintos sería ambiguo.
 * Ej: renombrarTipo(estado, 'A', 'OFICINAS') deja los 3 pisos «A» como «OFICINAS».
 */
export function renombrarTipo(
  estado: RciState,
  viejoRaw: string,
  nuevoRaw: string,
): RciState | null {
  const viejo = normalizarTipo(viejoRaw);
  const nuevo = normalizarTipo(nuevoRaw);
  if (!viejo || !nuevo || viejo === nuevo) return estado;
  if (estado.pisos.rows.some((p) => normalizarTipo(p.pisoTipo) === nuevo)) return null;
  const rows = estado.pisos.rows.map((p) =>
    normalizarTipo(p.pisoTipo) === viejo ? { ...p, pisoTipo: nuevo } : p,
  );
  const guardado = { ...(estado.pisos.tipoRep || {}) };
  if (guardado[viejo]) {
    guardado[nuevo] = guardado[viejo];
    delete guardado[viejo];
  }
  return { ...estado, pisos: { ...estado.pisos, rows, tipoRep: normalizarRep(rows, guardado) } };
}
