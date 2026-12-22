/**
 * Verificaciones de dibujo contra muros (motor RCI — Red Contra Incendio): distancia
 * mínima rociador–muro (en m) y cruce de tubería con muro. Sin dibujo o sin muros no
 * aparecen filas de muro y el motor puro queda intacto. Ej: rociador a 0,05 m del muro
 * → «Distancia mínima rociador–muro ≥ 0,10 m» NO CUMPLE.
 */
import { describe, it, expect } from 'vitest';
import { checks, type DibujoPiso } from '../../../lib/rci/checks.ts';
import { compute } from '../../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import type { Verificacion } from '../../../lib/rci/types.ts';

const st = ejemploVerificacion();
const R = compute(st);
/* La fila DMR («Distancia de ramales a muros ≤ DMR») ya NO existe aquí (ped. usuario
 * 2026-11-27): ese chequeo vive SOLO en el dibujo (RCIAutoDraw.chequeoMurosTrazo). Quedan
 * la distancia MÍNIMA rociador–muro y el cruce de tubería. */
/** Busca la verificación de distancia mínima por su rótulo exacto (sin rótulo, no existe). */
const checkMin = (L: Verificacion[]) =>
  L.find((v) => v.lab === 'Distancia mínima rociador–muro ≥ 0,10 m');
/** Busca la verificación de cruce con muro por su rótulo exacto. */
const checkCruce = (L: Verificacion[]) =>
  L.find((v) => v.lab === 'Cruce de tubería con muro (criterio de diseño)');
/** Busca la verificación de separación entre colgantes por su rótulo exacto. */
const checkColgantes = (L: Verificacion[]) =>
  L.find((v) => v.lab === 'Separación entre colgantes según Ø');
/** Colgantes de gravedad a 4,00 m de arco sobre el trazo RRCI1, Ø según el caso. */
const colgantesDe = (dn: string, mat: string, ramalId = 'RRCI1') => [
  { x: 1, y: 1, ramalId, tipo: 'gravedad' as const, arco: 1, dn, mat },
  { x: 5, y: 1, ramalId, tipo: 'gravedad' as const, arco: 5, dn, mat },
];
/** Estado con id de trazo al ramal R1 del ejemplo (dn 'auto' en la fila de la red). */
const estadoConRRCI1 = () => {
  const st2 = ejemploVerificacion();
  st2.redes.A.ramales[1].id = 'A|RRCI1';
  return st2;
};

describe('verificación de dibujo: mínimo rociador–muro y cruce (la DMR es solo del dibujo)', () => {
  it('sin dibujo no aparecen las verificaciones (motor puro intacto)', () => {
    expect(checkMin(R.checks)).toBeUndefined();
    expect(R.checks.some((v) => v.lab.includes('muro'))).toBe(false);
  });

  it('sin muros marcados no hay filas de muro', () => {
    const L = checks(st, R, {
      muros: [],
      ramPts: [
        [
          [0, 0],
          [10, 0],
        ],
      ],
    });
    expect(checkMin(L)).toBeUndefined();
    expect(checkCruce(L)).toBeUndefined();
  });

  it('rociador estándar pegado al muro → MÍNIMO NO CUMPLE', () => {
    const dibujo: DibujoPiso = {
      muros: [
        [
          [0, 0],
          [10, 0],
        ],
      ],
      ramPts: [
        [
          [0, 1],
          [10, 1],
        ],
      ],
      rocPts: [{ x: 5, y: 0.05, tipo: 'montante', fluye: true, ramalId: 'RRCI1' }],
    };
    const L = checks(st, R, dibujo);
    expect(checkMin(L)?.st).toBe('NO CUMPLE');
    expect(checkMin(L)?.val).toContain('0,05 m');
  });

  it('MÍNIMO: sin centros reales de rociadores → PENDIENTE (el vértice no es rociador)', () => {
    const dibujo: DibujoPiso = {
      muros: [
        [
          [0, 0],
          [10, 0],
        ],
      ],
      ramPts: [
        [
          [0, 0.05],
          [10, 0.05],
        ],
      ],
    };
    const L = checks(st, R, dibujo);
    const v = checkMin(L);
    expect(v?.st).toBe('PENDIENTE');
    expect(v?.val).toContain('Sin centros reales');
  });

  it('MÍNIMO: ramales a ≥ 0,10 m de todo muro → CUMPLE', () => {
    const dibujo: DibujoPiso = {
      muros: [
        [
          [0, 0],
          [10, 0],
        ],
      ],
      ramPts: [
        [
          [0, 0.15],
          [10, 0.15],
        ],
        [
          [0, 2],
          [10, 2],
        ],
      ],
    };
    const L = checks(st, R, {
      ...dibujo,
      rocPts: [
        { x: 5, y: 0.15, tipo: 'colgante', fluye: true, ramalId: 'r1' },
        { x: 5, y: 2, tipo: 'colgante', fluye: true, ramalId: 'r2' },
      ],
    });
    const v = checkMin(L);
    expect(v?.st).toBe('CUMPLE');
  });

  it('mide la perpendicular desde el CENTRO del rociador', () => {
    const dibujo: DibujoPiso = {
      muros: [
        [
          [0, 2],
          [10, 2],
        ],
      ],
      ramPts: [
        [
          [0, 0],
          [10, 0],
        ],
      ],
      rocPts: [{ x: 5, y: 0.4, tipo: 'colgante', fluye: true, ramalId: 'RRCI1' }],
    };
    const L = checks(st, R, dibujo);
    expect(checkMin(L)?.st).toBe('CUMPLE'); // 0,40 m ≥ 0,10 m
  });

  it('muro que cruza el ramal → SIN fila de cruce (cruzar está permitido)', () => {
    const dibujo: DibujoPiso = {
      muros: [
        [
          [5, -3],
          [5, 3],
        ],
      ],
      ramPts: [
        [
          [0, 0],
          [10, 0],
        ],
      ],
    };
    const L = checks(st, R, dibujo);
    expect(checkMin(L)?.st).toBe('PENDIENTE'); // sin rociadores marcados
    expect(checkCruce(L)).toBeUndefined();
  });

  it('sin fila de cruce aunque el ramal pase cerca del muro', () => {
    const L = checks(st, R, {
      muros: [
        [
          [0, 3],
          [10, 3],
        ],
      ],
      ramPts: [
        [
          [0, 0.2],
          [10, 0.2],
        ],
      ],
    });
    expect(checkCruce(L)).toBeUndefined();
    expect(checkMin(L)?.st).toBe('PENDIENTE');
  });

  it('COLGANTES: Ø Auto del trazo se resuelve con el Ø calculado de la tubería anfitriona', () => {
    /* Ped. usuario: el Ø del símbolo es siempre el de la tubería donde se dibuja. R1 está en
     * Auto en el dibujo: sin anfitriona quedaba PENDIENTE «sin Ø resoluble». */
    const st2 = estadoConRRCI1();
    const R2 = compute(st2);
    const L = checks(st2, R2, {
      planId: 'A',
      muros: [
        [
          [0, 0],
          [10, 0],
        ],
      ],
      ramPts: [
        [
          [0, 1],
          [10, 1],
        ],
      ],
      colgantes: colgantesDe('auto', ''),
    });
    const v = checkColgantes(L);
    expect(v?.st).toBe('CUMPLE');
    expect(v?.val).toContain('1 intervalo');
  });

  it('COLGANTES: el Ø digitado del trazo manda sobre el calculado', () => {
    const st2 = estadoConRRCI1();
    const R2 = compute(st2);
    const L = checks(st2, R2, {
      planId: 'A',
      muros: [
        [
          [0, 0],
          [10, 0],
        ],
      ],
      ramPts: [
        [
          [0, 1],
          [10, 1],
        ],
      ],
      colgantes: colgantesDe('1"', 'Acero SCH 40'),
    });
    const v = checkColgantes(L);
    /* Hueco de 4,00 m con Ø 1″ digitado: máximo 3,66 m. */
    expect(v?.st).toBe('NO CUMPLE');
    expect(v?.val).toContain('3,66');
  });

  it('COLGANTES: sin tubería anfitriona ni Ø digitado sigue PENDIENTE', () => {
    const L = checks(st, R, {
      muros: [
        [
          [0, 0],
          [10, 0],
        ],
      ],
      ramPts: [
        [
          [0, 1],
          [10, 1],
        ],
      ],
      colgantes: colgantesDe('auto', '', 'NO-EXISTE'),
    });
    const v = checkColgantes(L);
    expect(v?.st).toBe('PENDIENTE');
    expect(v?.val).toContain('sin Ø/material resoluble');
  });

  it('COLGANTES: cada intervalo contra su propio límite (4,40 m en 2" no oculta 3,90 m en 1")', () => {
    /* Antes se comparaba solo el mayor hueco absoluto (4,40 m ≤ 4,57 de 2″ → CUMPLE),
     *  ocultando que 3,90 m supera los 3,66 m de 1″. */
    const L = checks(st, R, {
      muros: [],
      ramPts: [],
      colgantes: [
        { x: 0, y: 0, ramalId: 'RRCI9', tipo: 'gravedad', arco: 0, dn: '2"', mat: 'Acero SCH 40' },
        {
          x: 0,
          y: 0,
          ramalId: 'RRCI9',
          tipo: 'gravedad',
          arco: 4.4,
          dn: '2"',
          mat: 'Acero SCH 40',
        },
        {
          x: 0,
          y: 0,
          ramalId: 'RRCI9',
          tipo: 'gravedad',
          arco: 8.3,
          dn: '1"',
          mat: 'Acero SCH 40',
        },
      ],
    });
    const v = checkColgantes(L);
    expect(v?.st).toBe('NO CUMPLE');
    expect(v?.val).toContain('3,90');
  });

  const conSismo = { ...st, local: { ...st.local, reqSismo: 'Sí' } };
  it('sin diseño sísmico no evalúa las riostras', () => {
    const filas = checks(st, R, {
      muros: [],
      ramPts: [],
      colgantes: [{ x: 0, y: 0, ramalId: 'R1', tipo: 'riostraTransversal', arco: 0 }],
    });
    expect(filas.some((f) => f.lab === 'Separación de soportes sísmicos y riostras')).toBe(false);
  });

  it('RIOSTRAS: separación sísmica por tipo con su límite (12,20 m transversal)', () => {
    const L = checks(conSismo, R, {
      muros: [],
      ramPts: [],
      colgantes: [
        {
          x: 0,
          y: 0,
          ramalId: 'RRCI7',
          tipo: 'soporteTransversal',
          arco: 0,
          dn: '2"',
          mat: 'Acero SCH 40',
        },
        {
          x: 0,
          y: 0,
          ramalId: 'RRCI7',
          tipo: 'soporteTransversal',
          arco: 13,
          dn: '2"',
          mat: 'Acero SCH 40',
        },
      ],
    });
    const v = L.find((x) => x.lab === 'Separación de soportes sísmicos y riostras');
    expect(v?.st).toBe('NO CUMPLE');
    expect(v?.val).toContain('12,20');
  });

  it('RIOSTRAS: el soporte y la riostra transversal NO se agrupan entre sí', () => {
    const L = checks(conSismo, R, {
      muros: [],
      ramPts: [],
      colgantes: [
        {
          x: 0,
          y: 0,
          ramalId: 'RRCI8',
          tipo: 'soporteTransversal',
          arco: 0,
          dn: '2"',
          mat: 'Acero SCH 40',
        },
        {
          x: 0,
          y: 0,
          ramalId: 'RRCI8',
          tipo: 'riostraTransversal',
          arco: 10,
          dn: '2"',
          mat: 'Acero SCH 40',
        },
        {
          x: 0,
          y: 0,
          ramalId: 'RRCI8',
          tipo: 'soporteTransversal',
          arco: 20,
          dn: '2"',
          mat: 'Acero SCH 40',
        },
      ],
    });
    const v = L.find((x) => x.lab === 'Separación de soportes sísmicos y riostras');
    /* Agrupados daría dos intervalos de 10 m (cumple); por clase, 20 m entre soportes > 12,20. */
    expect(v?.st).toBe('NO CUMPLE');
  });
});
