/**
 * Test de CARACTERIZACIÓN de RCIInputDefs (RCI — Red Contra Incendio; escrito ANTES del
 * split en inputDefs/): congela el total de defs por sub-pestaña, una def resuelta POR
 * PAÍS (la ayuda lee perfilRciDe) y defs completas — si el split rompe un nombre o un
 * dato, esto grita. Ej: borrar por accidente la fila `sia.h` bajaría el total y el
 * deep-equal falla.
 */
import { describe, it, expect } from 'vitest';
import { GRUPOS, notaDeps, ICONO_SUB, FILAS_CLASE } from '../RCIInputDefs.ts';

/** Ayudas de `local.codLocal` evaluadas por país (la def es la misma; cambia el perfil leído). */
const COD_LOCAL_POR_PAIS: Record<string, string> = {
  Colombia: 'Precargado: NSR-10 Título J (D.926/2010 y mods.)',
  Perú: 'Precargado: RNE A.130 (DS 011-2006, DS 017-2012)',
  Ecuador: 'Precargado: NEC-HS-CI (AM 015-19 · RO 70)',
  Chile: 'Precargado: OGUC Título 4 Cap. III · RIDAA D.S.50/2002',
  Argentina: 'Precargado: Normativa territorial · IRAM 3597 (hidrantes)',
  Bolivia: 'Precargado: DS 2995 (SIPPCI)',
};

/** Ayudas de `local.refRoc` por país (Bolivia cae al fallback «Artículo del código local»). */
const REF_ROC_POR_PAIS: Record<string, string> = {
  Colombia: 'J.2.4-1 / J.4.3.x según uso y grupo de ocupación',
  Perú: 'A.130 arts. 66–70 (vivienda) y 161–162 (diseño con NFPA 13)',
  Ecuador: 'NEC-HS-CI (vigente 29-04-2020; sin umbral verificado)',
  Chile: 'OGUC 4.3.2 (Estudio de Seguridad) / 4.3.9 (red de incendio)',
  Argentina: 'Normativa territorial de incendio; NFPA 13 como diseño (IRAM 3517-2 no es montante)',
  Bolivia: 'DS 2995 art. 26-IV (riesgo alto: rociadores)',
};

const CATEGORIAS = [
  'normativa',
  'clasificacion',
  'tuberia',
  'montantes',
  'siamesa',
  'seleccion',
  'succion',
  'jockey',
  'tanque',
];

/** Ayu de una def resuelta con un estado mínimo (solo lo que la ayuda lee: meta.pais). */
function ayuDe(path: string, pais: string): string {
  const def = GRUPOS.normativa.find((c) => c.path === path);
  expect(def).toBeDefined();
  return (def!.ayu as (r: unknown, e: { meta: { pais?: string } }) => string)(null, {
    meta: { pais },
  });
}

describe('RCIInputDefs — caracterización', () => {
  it('total de defs y conteo por sub-pestaña congelados', () => {
    expect(Object.keys(GRUPOS).sort()).toEqual([...CATEGORIAS].sort());
    const counts = Object.fromEntries(CATEGORIAS.map((k) => [k, GRUPOS[k].length]));
    expect(counts).toEqual({
      normativa: 15,
      clasificacion: 5,
      tuberia: 5,
      montantes: 11,
      siamesa: 14,
      seleccion: 7,
      succion: 15,
      jockey: 1,
      tanque: 2,
    });
    const total = Object.values(counts).reduce((a: number, b: number) => a + b, 0);
    expect(total).toBe(75);
  });

  it('Ø de siamesa y de montante sin opciones menores a 4″ (ped. usuario 2026-12-10)', () => {
    const siaDn = GRUPOS.siamesa.find((c) => c.path === 'sia.dn');
    expect(siaDn?.opts).not.toContain('1/2"');
    expect(siaDn?.opts).toContain('4"');
    const montDn = GRUPOS.montantes.find((c) => c.path === 'mont.dn');
    expect(montDn?.opts).not.toContain('1/2"');
    expect(montDn?.opts).toContain('4"');
  });

  it('cada path aparece UNA vez en todo GRUPOS', () => {
    const paths = CATEGORIAS.flatMap((k) => GRUPOS[k].map((c) => c.path));
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('def de código local congelada por país (perfilRciDe mapea los 6)', () => {
    for (const [pais, esperado] of Object.entries(COD_LOCAL_POR_PAIS)) {
      expect(ayuDe('local.codLocal', pais)).toBe(esperado);
    }
  });

  it('def de artículo ROC congelada por país (con fallback Bolivia)', () => {
    for (const [pais, esperado] of Object.entries(REF_ROC_POR_PAIS)) {
      expect(ayuDe('local.refRoc', pais)).toBe(esperado);
    }
  });

  it('def completa congelada: clas.constr (optsPar valor corto → etiqueta larga)', () => {
    const def = GRUPOS.clasificacion.find((c) => c.path === 'clas.constr');
    expect(def).toEqual({
      path: 'clas.constr',
      lbl: 'Construcción del techo',
      optsPar: [
        ['No combustible / no obstruida', 'No combustible, o combustible sin obstrucción'],
        ['Combustible obstruida', 'Combustible obstruida, elementos a ≥ 0,91 m'],
        ['Combustible, elementos < 0,91 m', 'Combustible, elementos a < 0,91 m entre ejes'],
      ],
      ayu: 'Riesgo leve: cobertura máx. 225 / 168 / 130 ft² según la opción. Ver ayuda en Tipologías',
    });
  });

  it('def completa congelada: sia.h (num + rango) y meta.pais (soloLectura)', () => {
    const siaH = GRUPOS.siamesa.find((c) => c.path === 'sia.h');
    expect({ ...siaH, rango: undefined }).toEqual({
      path: 'sia.h',
      lbl: 'Altura de las entradas sobre el andén',
      num: true,
      uni: 'm',
      ayu: 'NFPA 14: entre 0,46 y 1,22 m (18 y 48 in)',
      dep: 'local.exigeSP',
      rango: undefined,
    });
    // El rango (función) se congela por su salida: NFPA 14 → 0,46 a 1,22 m.
    expect(siaH!.rango!(null as never, null as never)).toEqual({ min: 0.46, max: 1.22 });
    // meta.pais lleva ayu como función: se congela por estructura y por su salida.
    const metaPais = GRUPOS.normativa.find((c) => c.path === 'meta.pais');
    expect({ ...metaPais, ayu: undefined }).toEqual({
      path: 'meta.pais',
      lbl: 'País del proyecto',
      soloLectura: true,
      ayu: undefined,
    });
    const ayuPais = metaPais!.ayu as (r: unknown, e: { meta: { pais?: string } }) => string;
    expect(ayuPais(null, { meta: { pais: 'Chile' } })).toBe('Del país escogido: Chile');
    expect(ayuPais(null, { meta: {} })).toBe('Del país escogido: Colombia');
  });

  it('notaDeps cita la tabla fuente con el formato lista', () => {
    expect(notaDeps(GRUPOS.montantes)).toBe(
      'Requiere «Sí» en «¿Exige montantes / gabinetes?» (Normativa) para habilitar:\n' +
        '• Clase de sistema\n• Número de montantes\n• Diámetro mínimo del montante\n' +
        '• Cota de la salida más baja del edificio',
    );
    expect(notaDeps(GRUPOS.siamesa)).toBe(
      'Requiere «Sí» en «¿Exige montantes / gabinetes?» (Normativa) para habilitar:\n' +
        '• Número de siamesas\n• Entradas de 2½" por siamesa\n• Rosca de las entradas\n' +
        '• NPT del andén frente a la siamesa\n• Altura de las entradas sobre el andén\n' +
        '• Material de la tubería de la siamesa\n• Diámetro de la tubería de la siamesa\n' +
        '• Longitud de la siamesa a la base del montante\n• Codos 90°\n• Tees con giro\n' +
        '• Cheques (válvula de retención)\n• ¿Hay válvula de cierre entre la siamesa y el sistema?\n' +
        '• ¿Drenaje automático entre la siamesa y el cheque?\n• Distancia al hidrante más cercano',
    );
    expect(notaDeps(GRUPOS.jockey)).toBe('');
  });

  it('ICONO_SUB congelado', () => {
    expect(ICONO_SUB).toEqual({
      normativa: '/iconos/normativa_local.webp',
      clasificacion: '/iconos/clasificacion_riesgo.webp',
      montantes: '/iconos/montantes_nfpa14.webp',
      siamesa: '/iconos/siamesa.webp',
      seleccion: '/iconos/seleccion_bomba.webp',
      succion: '/iconos/succion_cavitacion.webp',
      jockey: '/iconos/bomba_jockey.webp',
      tanque: '/iconos/tanque.webp',
      tuberia: '/iconos/tuberia_mangueras.webp',
    });
  });

  it('FILAS_CLASE congeladas (las 3 clases del modal)', () => {
    expect(FILAS_CLASE).toEqual([
      [
        'I',
        'Válvula de 2½" sin manguera',
        'Bomberos',
        '100 psi',
        '500 gpm el primer montante + 250 por cada adicional',
        'Solo conexiones para el cuerpo de bomberos (edificios altos, escaleras protegidas)',
      ],
      [
        'II',
        'Gabinete con manguera de 1½" y boquilla',
        'Ocupantes o brigada',
        '65 psi',
        '100 gpm',
        'Solo gabinetes con manguera para primera respuesta de los ocupantes',
      ],
      [
        'III',
        'Válvula de 2½" y gabinete con manguera de 1½"',
        'Bomberos y ocupantes',
        '100 psi',
        'Como la Clase I',
        'Las dos cosas: conexión para bomberos y gabinete con manguera',
      ],
    ]);
  });
});
