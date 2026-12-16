import { ramalConDefaults } from './ramalFixtures.ts';

// Solo constructores de datos frescos: cada llamada crea ramales y pts nuevos,
// nunca comparte objetos mutables entre casos. Sin lógica de propagación.
const R = ramalConDefaults({ id: 'R', label: 'R' });

/** T1 y T2 descargan en T3; caso de herencia simple hacia un receptor tributario. */
export function dosTributariosAlReceptor() {
  const t1 = R({
    id: 'T1',
    tipo: 'tributario',
    label: 'T1',
    pts: [
      [0, -20],
      [0, -10],
    ],
    diametro: '',
  });
  const t2 = R({
    id: 'T2',
    tipo: 'tributario',
    label: 'T2',
    pts: [
      [20, -20],
      [20, -10],
    ],
    diametro: '',
  });
  const t3 = R({
    id: 'T3',
    tipo: 'tributario',
    label: 'T3',
    pts: [
      [0, -10],
      [20, -10],
      [20, 0],
    ],
    diametro: '2"',
  });
  return { t1, t2, t3, ramales: [t1, t2, t3] };
}

/** Tronco partido RS1a|RS1b|RS1c (mergesFrom encadenado) con T1 y T2 llegando a piezas distintas. */
export function cadenaLargaTroncoPartido() {
  const t1 = R({
    id: 'T1',
    tipo: 'tributario',
    label: 'T1',
    pts: [
      [0, -20],
      [0, -10],
    ],
    diametro: '',
  });
  const a = R({
    id: 'RS1a',
    label: 'RS1a',
    pts: [
      [0, -10],
      [10, 0],
    ],
    diametro: '2"',
  });
  const b = R({
    id: 'RS1b',
    label: 'RS1b',
    pts: [
      [10, 0],
      [20, 0],
    ],
    diametro: '2"',
    mergesFrom: ['RS1a', 'OLD'],
  });
  const c = R({
    id: 'RS1c',
    label: 'RS1c',
    pts: [
      [20, 0],
      [30, 0],
    ],
    diametro: '2"',
    mergesFrom: ['RS1b', 'OLD2'],
  });
  const t2 = R({
    id: 'T2',
    tipo: 'tributario',
    label: 'T2',
    pts: [
      [25, -20],
      [25, 0],
    ],
    diametro: '',
  });
  return { t1, a, b, c, t2, ramales: [t1, a, b, c, t2] };
}

/** Subcaso T9/RS10: un ramal nunca alimenta a un tributario receptor. */
export function tributarioReceptorDeRamal() {
  const tR = R({
    id: 'T9',
    tipo: 'tributario',
    label: 'T9',
    pts: [
      [100, -20],
      [100, -10],
    ],
    diametro: '2"',
  });
  const rUp2 = R({
    id: 'RS10',
    label: 'RS10',
    pts: [
      [90, -10],
      [100, -10],
    ],
    diametro: '4"',
  });
  return { tR, rUp2, ramales: [tR, rUp2] };
}

/** RS1 (2") llegando a T1 (3"): el receptor mayor debe conservar su diámetro. */
export function nuncaBajaReceptorMayor() {
  const a = R({
    id: 'RS1',
    label: 'RS1',
    pts: [
      [0, 0],
      [10, 0],
    ],
    diametro: '2"',
  });
  const t1 = R({
    id: 'T1',
    tipo: 'tributario',
    label: 'T1',
    pts: [
      [10, 0],
      [20, 0],
    ],
    diametro: '3"',
  });
  return { a, t1, ramales: [a, t1] };
}

/** RS1 (4") y RS2 (2") llegan a la unión; RS3 (receptor) sin diámetro. */
export function receptorVacioLlegadores() {
  const rs1 = R({
    id: 'RS1',
    label: 'RS1',
    pts: [
      [-50, 0],
      [0, 0],
    ],
    diametro: '4"',
  });
  const rs2 = R({
    id: 'RS2',
    tipo: 'tributario',
    label: 'T1RS1',
    pts: [
      [30, 30],
      [0, 0],
    ],
    diametro: '2"',
  });
  const rs3 = R({
    id: 'RS3',
    label: 'RS3',
    pts: [
      [0, 0],
      [50, 0],
    ],
    diametro: '',
  });
  return { rs1, rs2, rs3, ramales: [rs1, rs2, rs3] };
}

/** Payload persistido RS1/RS2/RS3 sin diámetros, para escribir desde la tabla de diseño. */
export function datosStorageRS() {
  return {
    ramales: [
      {
        id: 'RS1',
        net: 'san',
        tipo: 'ramal',
        pts: [
          [-50, 0],
          [0, 0],
        ],
        diametro: '',
      },
      {
        id: 'RS2',
        net: 'san',
        tipo: 'tributario',
        padre: 'RS1',
        pts: [
          [30, 30],
          [0, 0],
        ],
        diametro: '',
      },
      {
        id: 'RS3',
        net: 'san',
        tipo: 'ramal',
        pts: [
          [0, 0],
          [50, 0],
        ],
        diametro: '',
      },
    ],
    bajantes: [],
  };
}

/** Volcado real: RS1.fin="RS2", RS2.fin="RS1", RS3 nace en la unión con mergesFrom [RS1, RS2]. */
export function datosRealesRS1RS2RS3() {
  const rs1 = R({
    id: 'RS1',
    label: 'RS1',
    fin: 'RS2',
    ini: 'CSUB',
    diametro: '4"',
    pts: [
      [569.6, 1058.9],
      [636.4, 1058.9],
    ],
  });
  const rs2 = R({
    id: 'RS2',
    label: 'RS2',
    tipo: 'ramal',
    fin: 'RS1',
    ini: 'SIF',
    diametro: '2"',
    pts: [
      [590.2, 1105.1],
      [636.4, 1058.9],
    ],
  });
  const rs3 = R({
    id: 'RS3',
    label: 'RS3',
    ini: 'RS1',
    diametro: '',
    mergesFrom: ['RS1', 'RS2'],
    pts: [
      [636.4, 1058.9],
      [691.6, 1058.9],
    ],
  });
  return { rs1, rs2, rs3, ramales: [rs1, rs2, rs3] };
}

/** Misma topología real sobre tributarios, con fin cruzados y SIN mergesFrom. */
export function tribReceptorCruzadoSinMerges() {
  const t1 = R({
    id: 'T1',
    label: 'T1RS1',
    tipo: 'tributario',
    fin: 'T2RS1',
    ini: 'CSUB',
    diametro: '4"',
    pts: [
      [0, -20],
      [10, -10],
    ],
  });
  const t2 = R({
    id: 'T2RS1',
    label: 'T2RS1',
    tipo: 'tributario',
    fin: 'T1',
    ini: 'SIF',
    diametro: '2"',
    pts: [
      [20, -20],
      [10, -10],
    ],
  });
  const t3 = R({
    id: 'T3RS1',
    label: 'T3RS1',
    tipo: 'tributario',
    ini: 'T1',
    diametro: '',
    pts: [
      [10, -10],
      [20, 0],
    ],
  });
  return { t1, t2, t3, ramales: [t1, t2, t3] };
}

/** Ramal receptor con llegadores trib+ramal y fin cruzados sin mergesFrom. */
export function ramalReceptorCruzadoSinMerges() {
  const rs1 = R({
    id: 'RS1',
    label: 'RS1',
    fin: 'T1RS1',
    ini: 'CSUB',
    diametro: '4"',
    pts: [
      [-50, 0],
      [0, 0],
    ],
  });
  const t1 = R({
    id: 'T1RS1',
    label: 'T1RS1',
    tipo: 'tributario',
    fin: 'RS1',
    ini: 'SIF',
    diametro: '2"',
    pts: [
      [30, 30],
      [0, 0],
    ],
  });
  const rs3 = R({
    id: 'RS3',
    label: 'RS3',
    ini: 'RS1',
    diametro: '',
    pts: [
      [0, 0],
      [50, 0],
    ],
  });
  return { rs1, t1, rs3, ramales: [rs1, t1, rs3] };
}

/** T1 declara fin hacia RS9, que está en otro lugar: su descarga no es para T2. */
export function finRemotoExcluye() {
  const t1 = R({
    id: 'T1',
    label: 'T1',
    tipo: 'tributario',
    fin: 'RS9',
    diametro: '4"',
    pts: [
      [0, -20],
      [10, -10],
    ],
  });
  const t2 = R({
    id: 'T2',
    label: 'T2',
    tipo: 'tributario',
    diametro: '2"',
    pts: [
      [10, -10],
      [20, 0],
    ],
  });
  const rs9 = R({
    id: 'RS9',
    label: 'RS9',
    diametro: '2"',
    pts: [
      [200, 200],
      [300, 200],
    ],
  });
  return { t1, t2, rs9, ramales: [t1, t2, rs9] };
}

/** Cadena vertical real volcada (RS8): T7/T9 llegan a T1, T6 sin diámetro llega a la unión T1/T2. */
export function cadenaRS8Real() {
  const t7 = R({
    id: 'T7',
    tipo: 'tributario',
    fin: 'T7',
    diametro: '2"',
    pts: [
      [572.3, 716.9],
      [572.3, 769.3],
    ],
  });
  const t9 = R({
    id: 'T9',
    tipo: 'tributario',
    fin: 'T9',
    diametro: '2"',
    pts: [
      [534.8, 731.8],
      [572.3, 769.3],
    ],
  });
  const t6 = R({
    id: 'T6',
    tipo: 'tributario',
    fin: 'T6',
    diametro: '',
    pts: [
      [594.9, 680.2],
      [594.9, 791.9],
    ],
  });
  const t1 = R({
    id: 'T1',
    tipo: 'tributario',
    fin: 'T1',
    diametro: '',
    pts: [
      [572.3, 769.3],
      [594.9, 791.9],
    ],
  });
  const t2 = R({
    id: 'T2',
    tipo: 'tributario',
    fin: 'T2',
    diametro: '',
    pts: [
      [594.9, 791.9],
      [594.9, 857.6],
    ],
  });
  const t4 = R({
    id: 'T4',
    tipo: 'tributario',
    fin: 'RS8',
    diametro: '',
    pts: [
      [594.9, 857.6],
      [594.9, 915.9],
    ],
  });
  const rs9 = R({
    id: 'RS9',
    label: 'RS9',
    diametro: '4"',
    pts: [
      [460.1, 781.1],
      [594.9, 915.9],
    ],
  });
  const rs8 = R({
    id: 'RS8',
    label: 'RS8',
    diametro: '',
    ini: 'RS9',
    pts: [
      [594.9, 915.9],
      [634.0, 955.0],
      [634.0, 1168.7],
    ],
  });
  return { t7, t9, t6, t1, t2, t4, rs9, rs8, ramales: [t7, t9, t6, t1, t2, t4, rs9, rs8] };
}

/** Ciclo T1↔T2 entre tributarios: debe converger sin colgarse ni alternar. */
export function cicloTribTrib() {
  const t1 = R({
    id: 'T1',
    tipo: 'tributario',
    label: 'T1',
    pts: [
      [0, 0],
      [10, 0],
    ],
    diametro: '4"',
  });
  const t2 = R({
    id: 'T2',
    tipo: 'tributario',
    label: 'T2',
    pts: [
      [10, 0],
      [0, 0],
    ],
    diametro: '2"',
  });
  return { t1, t2, ramales: [t1, t2] };
}
