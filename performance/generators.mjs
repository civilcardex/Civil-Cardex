// Generador determinista de redes sintéticas para benchmarks (sin DOM ni BD).
// Misma semilla + mismo perfil => misma red, byte a byte en los valores generados.

/** Perfiles de tamaño: pisos, tramos y aparatos por red sintética. */
export const PERFILES = Object.freeze({
  XS: Object.freeze({ pisos: 1, tramos: 25, aparatos: 10 }),
  S: Object.freeze({ pisos: 3, tramos: 100, aparatos: 50 }),
  M: Object.freeze({ pisos: 10, tramos: 500, aparatos: 250 }),
  L: Object.freeze({ pisos: 25, tramos: 2000, aparatos: 1000 }),
  XL: Object.freeze({ pisos: 50, tramos: 5000, aparatos: 2500 }),
  XXL: Object.freeze({ pisos: 100, tramos: 10000, aparatos: 5000 }),
});

/** Orden XS<S<M<L<XL<XXL, para comparar perfiles (p. ej. --max-perfil). */
export const ORDEN_PERFILES = Object.freeze(Object.keys(PERFILES));

// UC (Unidades de Consumo): carga de agua fría/caliente del aparato.
// UD (Unidades de Desagüe): carga de aguas residuales del aparato.
const TIPOS_APARATO = [
  { tipo: 'lavamanos', uc: 1, ud: 2 },
  { tipo: 'sanitario', uc: 5, ud: 4 },
  { tipo: 'ducha', uc: 2, ud: 2 },
  { tipo: 'lavaplatos', uc: 2, ud: 2 },
  { tipo: 'lavadora', uc: 4, ud: 4 },
  { tipo: 'grifo', uc: 1, ud: 1 },
];

// Diámetros nominales plausibles en mm (de ramal chico a colector grande).
const DIAMETROS_MM = [20, 25, 32, 40, 50, 65, 75, 100, 125, 150];

function semillaEntera(semilla) {
  if (typeof semilla === 'string') {
    let h = 2166136261;
    for (let i = 0; i < semilla.length; i++) {
      h = Math.imul(h ^ semilla.charCodeAt(i), 16777619);
    }
    return h >>> 0;
  }
  return Math.floor(Number(semilla) || 0) >>> 0;
}

/**
 * PRNG (generador pseudoaleatorio) determinista mulberry32.
 * Misma semilla => misma secuencia. Devuelve floats en [0, 1).
 * @param {number|string} semilla - semilla entera (o texto, se hashea FNV-1a).
 * @returns {() => number}
 */
export function mulberry32(semilla) {
  let estado = semillaEntera(semilla);
  return function aleatorio() {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function enteroEnRango(aleatorio, min, max) {
  return min + Math.floor(aleatorio() * (max - min + 1));
}

function elegir(aleatorio, lista) {
  return lista[Math.floor(aleatorio() * lista.length)];
}

function idEstable(prefijo, indice) {
  return `${prefijo}-${String(indice + 1).padStart(6, '0')}`;
}

/**
 * Red sintética plana y reproducible: aparatos asignados en orden a tramos
 * contiguos (tramoId), con piso, largo/diámetro/pendiente plausibles.
 * @param {string} perfil - 'XS'|'S'|'M'|'L'|'XL'|'XXL'.
 * @param {number|string} [semilla=12345] - semilla del PRNG.
 * @returns {{perfil: string, semilla: (number|string), pisos: number, aparatos: object[], tramos: object[]}}
 */
export function generarRedDeterminista(perfil, semilla = 12345) {
  const def = PERFILES[perfil];
  if (!def) {
    throw new Error(`perfil desconocido: ${perfil}. Válidos: ${ORDEN_PERFILES.join(', ')}`);
  }
  const aleatorio = mulberry32(semilla);
  const copiaSemilla = typeof semilla === 'string' ? semilla : semillaEntera(semilla);

  const tramos = Array.from({ length: def.tramos }, (_, i) => ({
    id: idEstable('TR', i),
    indice: i,
    piso: enteroEnRango(aleatorio, 1, def.pisos),
    largoM: Math.round((0.5 + aleatorio() * 7.5) * 100) / 100,
    diametroMm: elegir(aleatorio, DIAMETROS_MM),
    pendiente: Math.round((0.005 + aleatorio() * 0.025) * 10000) / 10000,
  }));

  const aparatos = Array.from({ length: def.aparatos }, (_, i) => {
    const tipo = elegir(aleatorio, TIPOS_APARATO);
    const indiceTramo = Math.min(def.tramos - 1, Math.floor((i * def.tramos) / def.aparatos));
    return {
      id: idEstable('AP', i),
      indice: i,
      piso: enteroEnRango(aleatorio, 1, def.pisos),
      tipo: tipo.tipo,
      uc: tipo.uc,
      ud: tipo.ud,
      tramoId: tramos[indiceTramo].id,
    };
  });

  return { perfil, semilla: copiaSemilla, pisos: def.pisos, aparatos, tramos };
}
