import type { PlanoBajante, PlanoRamal } from '../PlanoState.ts';

/** Ramal de la red indicada, por ejemplo un trazo de dos puntos que termina en otra tubería. */
export function mkRamal(
  id: string,
  net: string,
  pts: number[][],
  extra: Partial<PlanoRamal> = {},
): PlanoRamal {
  return {
    id,
    net,
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 0,
    label: id,
    ini: '',
    fin: '',
    piso: '',
    dz: '',
    uc: 0,
    material: '',
    diametro: '',
    bloqueado: false,
    ...extra,
  } as PlanoRamal;
}

/** Ramal sanitario con etiqueta independiente para probar divisiones y tributarios. */
export function sanRamal(
  id: string,
  label: string,
  pts: number[][],
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    net: 'san',
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 0,
    label,
    ini: '',
    fin: '',
    piso: '',
    dz: '',
    uc: 0,
    labelX: 0,
    labelY: 0,
    labelAngle: 0,
    material: '',
    diametro: '',
    pendiente: 2,
    bloqueado: false,
    ...extra,
  };
}

export const ramalConPendiente = (o: Partial<PlanoRamal>): PlanoRamal =>
  sanRamal(
    'R',
    'R',
    [
      [0, 0],
      [10, 0],
    ],
    { diametro: '2"', ...o },
  ) as PlanoRamal;

export const splitRamal = (o: Partial<PlanoRamal>): PlanoRamal =>
  sanRamal('R', o.id || 'R', [], o) as PlanoRamal;

export const splitTributario = (
  id: string,
  pts: number[][],
  o: Partial<PlanoRamal> = {},
): PlanoRamal =>
  sanRamal(id, id, pts, { tipo: 'tributario', padre: o.padre ?? 'P1', ...o }) as PlanoRamal;

/**
 * Constructor `R(o)` por archivo: los defaults propios de cada suite (id/label/pts/diametro...)
 * se pasan UNA vez y cada llamada solo pisa lo que cambia. La etiqueta sale de `o.label`,
 * o del `label` fijo de los defaults, o del id. Ej: const R = ramalConDefaults({ id: 'RS1', pts: [[0,0],[40,0]], uc: 5 }); R({ id: 'RS2' })
 */
export const ramalConDefaults =
  (def: Partial<PlanoRamal> = {}) =>
  (o: Partial<PlanoRamal> = {}): PlanoRamal => {
    const id = o.id ?? def.id ?? 'R';
    const label = o.label ?? def.label ?? o.id ?? def.id ?? id;
    const rawPts = o.pts ??
      def.pts ?? [
        [0, 0],
        [10, 0],
      ];
    // Sin pts en la llamada, copiar: el array de defaults no debe compartirse entre ramales.
    const pts = o.pts ? rawPts : rawPts.map((p) => [...p]);
    return sanRamal(id, label, pts, { ...def, ...o, id, label, pts }) as PlanoRamal;
  };

/** Ramal san (Sanitaria) con totalL 10 por defecto para casos de asociación a bajantes. Ej: ramalAsociacion({ id: 'RS7', pts: [[0, 0], [100, 0]] }). */
export const ramalAsociacion = ramalConDefaults({ totalL: 10 });

/** Ramal san (Sanitaria) con ini/fin opcionales y etiqueta = id. Ej: makeRamalSan('RS1', [[100, 0], [0, 0]], 'BAN1'). */
export function makeRamalSan(id: string, pts: number[][], fin = '', ini = ''): PlanoRamal {
  return {
    id,
    net: 'san',
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 0,
    label: id,
    ini,
    fin,
    piso: '',
    dz: '',
    uc: 0,
    labelX: 0,
    labelY: 0,
    labelAngle: 0,
    material: '',
    diametro: '',
    pendiente: 0,
    bloqueado: false,
  } as PlanoRamal;
}

/** Bajante san (Sanitaria) en (x, y) sin asociaciones. Ej: makeBajante('BAN1', 0, 0). */
export function makeBajante(id: string, x: number, y: number): PlanoBajante {
  return {
    id,
    code: id,
    net: 'san',
    tipo: 'bajante',
    x,
    y,
    recibeDeIds: [],
    alimentaIds: [],
  } as unknown as PlanoBajante;
}

/** Ramal mínimo san (Sanitaria) con los pts dados; `over` pisa campos. Ej: ramalMinimo('RS1', [[0, 0], [10, 0]]). */
export function ramalMinimo(
  id: string,
  pts: number[][],
  over: Partial<PlanoRamal> = {},
): PlanoRamal {
  return { id, net: 'san', tipo: 'ramal', pts, ...over } as PlanoRamal;
}
