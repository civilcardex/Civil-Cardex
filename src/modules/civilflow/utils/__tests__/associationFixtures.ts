import { makeEngine } from '../../../../test/engineFixture.ts';
import { APARATOS_BY_TRAMO_KEY, TRAZOS_PREFIX } from '../../constants/storage-keys.ts';

/** Motor en el segundo piso que refleja los cambios en sus elementos vivos, por ejemplo al asociar dos bajantes. */
export function associationEngine(loadedPlanId: string, activeNet: 'af' | 'san') {
  const engine = makeEngine({
    activeNet,
    _loadedPlanId: loadedPlanId,
    nivelActual: { label: 'P2', n: 1, npt: 320 },
  });
  engine.updateElementById = (id, fields) => {
    const el = [...engine.bajantes, ...engine.ramales].find((x) => x.id === id);
    if (el) Object.assign(el, fields);
  };
  return engine;
}

/** Prepara dos pisos con aparatos propios para comprobar la herencia al asociar sus bajantes. */
export function seedStorage() {
  // Piso superior (plan 2): BAN1 con ramal RS4 (inodoro = 1 UD san)
  localStorage.setItem(
    'civilflow_' + TRAZOS_PREFIX + '2',
    JSON.stringify({
      ramales: [
        {
          id: 'RS4',
          net: 'san',
          tipo: 'ramal',
          pts: [
            [100, 0],
            [0, 0],
          ],
          aparatoInicio: 'san',
          diametro: '4"',
          label: 'RS4',
        },
      ],
      bajantes: [
        {
          id: 'BAN1',
          net: 'san',
          tipo: 'bajante',
          x: 0,
          y: 0,
          recibeDeIds: ['RS4'],
          dNominal: '4"',
        },
      ],
    }),
  );
  // Piso inferior (plan 1): bajante BAN2 con un ramal RS1 propio
  localStorage.setItem(
    'civilflow_' + TRAZOS_PREFIX + '1',
    JSON.stringify({
      ramales: [
        {
          id: 'RS1',
          net: 'san',
          tipo: 'ramal',
          pts: [
            [50, 50],
            [30, 30],
          ],
          label: 'RS1',
          diametro: '2"',
        },
      ],
      bajantes: [
        {
          id: 'BAN2',
          net: 'san',
          tipo: 'bajante',
          x: 30,
          y: 30,
          recibeDeIds: ['RS1'],
          dNominal: '4"',
        },
      ],
    }),
  );
  localStorage.setItem(
    'civilflow_' + APARATOS_BY_TRAMO_KEY,
    JSON.stringify({ san_RS4_2: { san: 1 }, san_RS1_1: { lav: 1 } }),
  );
}

/** Documento de trazos de un piso tal como quedó en el localStorage. Ej: doc('1').bajantes[0].origenId */
export function doc(planId: string): {
  bajantes?: Array<Record<string, unknown>>;
  ramales?: Array<Record<string, unknown>>;
  crossFloorGhosts?: Array<Record<string, unknown>>;
} {
  return JSON.parse(localStorage.getItem('civilflow_' + TRAZOS_PREFIX + planId) || '{}');
}

/** Extremos independientes por suite para conectar el montante del segundo piso con el del primero. */
export function montantePair() {
  const SRC = {
    planId: '2',
    id: 'MAF1',
    x: 0,
    y: 0,
    net: 'af',
    dNominal: '3/4"',
    code: 'MAF1',
    nivelN: 1,
    npt: 320,
    tipo: 'montante',
  };
  const TGT = {
    planId: '1',
    id: 'MAF2',
    x: 30,
    y: 30,
    net: 'af',
    dNominal: '3/4"',
    code: 'MAF2',
    nivelN: 0,
    npt: 0,
    tipo: 'montante',
  };
  return { SRC, TGT };
}
