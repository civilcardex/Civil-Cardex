/**
 * El bloque RCI (Red Contra Incendio) del Informe corre el motor sobre el estado guardado
 * y lo aplana a una tabla Concepto/Valor. Con el ejemplo de verificación (edificio
 * completo, todo calculable) debe salir la tabla completa: tipologías, derivación, bomba,
 * tanque y el conteo de verificaciones. Con un estado degenerado NO debe tirar la pestaña
 * Informe: null y listo. Ej: bomba «500 gpm @ ... psi · Motor ... HP», reserva en m³.
 */
import { describe, it, expect } from 'vitest';
import { construirInformeRci, type RciInforme } from '../RCIReport.ts';
import { compute, clasificar, type DibujoPiso } from '../../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import { dibujosDeFuentes } from '../dibujoPiso.ts';
import type { PisoRciFuente } from '../extract.ts';
import type { RciState, ZonaAlmacenamientoRci } from '../../../lib/rci/types.ts';

describe('construirInformeRci', () => {
  it('ejemplo de verificación: tabla completa con tipología, bomba y verificaciones', () => {
    const inf = construirInformeRci(ejemploVerificacion());
    expect(inf).not.toBeNull();
    expect(inf!.tabla.title).toBe('Red contra incendio (RCI)');
    expect(inf!.tabla.headers).toEqual(['Concepto', 'Valor']);
    for (const fila of inf!.tabla.rows) expect(fila).toHaveLength(2);

    const valor = (concepto: string): string => {
      const f = inf!.tabla.rows.find((r) => r[0] === concepto);
      expect(f, `fila ${concepto} presente`).toBeTruthy();
      return String(f![1]);
    };
    // Resumen por tipología: T1 agrupa los 3 pisos del ejemplo (misma planta/riesgo).
    expect(valor('Proyecto')).toContain('Ejemplo de verificación');
    expect(valor('Normativa')).toContain('NFPA 101');
    expect(inf!.tabla.rows.some((r) => String(r[0]).startsWith('Tipología T1'))).toBe(true);
    expect(valor('Bomba')).toMatch(/500 gpm @ .* psi · Motor .* HP/);
    expect(valor('Reserva contra incendio')).toMatch(/m³$/);
    expect(valor('Tanque (volumen útil total)')).toMatch(/m³$/);
    expect(valor('Verificaciones')).toMatch(/^\d+ de \d+ CUMPLE$/);
    // Sin zonas ni pisos con almacenamiento no se agrega la tabla de zonas.
    expect(inf!.tablaZonas).toBeNull();
  });

  it('zonas: tabla horizontal por ficha, piso «Sí» sin zonas y huérfanas', () => {
    const base = ejemploVerificacion();
    const fila = base.pisos.rows[0];
    const completa: ZonaAlmacenamientoRci = {
      id: 'z1',
      piso: 'piso-1',
      nombre: 'Archivo',
      tipo: 'Misceláneo',
      mercancia: 'Clase I',
      disposicion: 'Apilado en bloque sobre piso',
      embalaje: 'En cartón',
      estiba: 'Madera',
      arrume: '2',
      recinto: '100',
      area: '50',
      pila: '20',
      unaPila: 'Sí',
    };
    const st: RciState = {
      ...base,
      pisos: {
        ...base.pisos,
        rows: [
          {
            ...fila,
            nombre: 'P1',
            planId: 'piso-1',
            planta: 'A',
            almacen: 'Sí',
            riesgo: 'Riesgo ordinario G2',
            htecho: 4.5,
          },
          {
            ...fila,
            nombre: 'P2',
            planId: 'piso-2',
            planta: 'B',
            almacen: 'Sí',
            riesgo: 'Riesgo ordinario G2',
            htecho: 5,
          },
          {
            ...fila,
            nombre: 'P3',
            planId: 'piso-3',
            planta: 'C',
            almacen: 'No',
            riesgo: 'Riesgo ordinario G2',
            htecho: 6,
          },
        ],
      },
      clas: {
        ...base.clas,
        zonasAlmacenamiento: [
          completa,
          // Formato anterior: el informe la normaliza aunque el blob no haya pasado por load.
          { id: 'z2', piso: 'piso-1', nombre: 'Vieja', pale: 'Sin palé' },
          { id: 'z3', piso: 'piso-borrado', nombre: 'Fantasma' },
        ],
      },
    };
    const inf = construirInformeRci(st)!;
    expect(inf.tablaZonas).not.toBeNull();
    expect(inf.tablaZonas!.headers).toEqual([
      'Piso',
      'Zona',
      'Tipo',
      'Mercancía',
      'Disposición',
      'Estiba',
      'Arrume (m)',
      'Techo (m)',
      'Estado',
    ]);
    const filas = inf.tablaZonas!.rows;
    // P1: sus dos fichas, con el estado de evaluarZona y la estiba normalizada.
    expect(filas.filter((r) => r[0] === 'P1')).toHaveLength(2);
    expect(filas.find((r) => r[1] === 'Archivo')).toEqual([
      'P1',
      'Archivo',
      'Misceláneo',
      'Clase I',
      'Apilado en bloque sobre piso',
      'Madera',
      '2',
      '4.5',
      'Datos completos · requiere revisión técnica',
    ]);
    expect(filas.find((r) => r[1] === 'Vieja')![5]).toBe('Sin estiba');
    // P2 tiene almacenamiento «Sí» pero ninguna ficha: fila con «Sin zonas».
    expect(filas).toContainEqual(['P2', 'Sin zonas', '—', '—', '—', '—', '—', '—', '—']);
    // P3 no tiene almacenamiento ni fichas: no aparece.
    expect(filas.some((r) => r[0] === 'P3')).toBe(false);
    // La ficha cuyo piso ya no existe va al final como huérfana.
    expect(filas.at(-1)!.slice(0, 2)).toEqual(['Huérfana', 'Fantasma']);
  });

  it('estado degenerado (sin pisos): no lanza — y sin nombres de piso inventados', () => {
    const roto = { ...ejemploVerificacion(), pisos: { ...ejemploVerificacion().pisos, rows: [] } };
    // Caja mutable: TS no sigue asignaciones dentro de callbacks (una `let` local quedaría
    // estrechada a null y el acceso posterior saldría `never`).
    const caja: { informe: RciInforme | null } = { informe: null };
    expect(() => {
      caja.informe = construirInformeRci(roto);
    }).not.toThrow();
    // El motor arma la tipología implícita de Entradas: si queda fila de tipología, sus pisos
    // (índices sin row en el estado roto) salen '—' — jamás un nombre inventado.
    for (const r of caja.informe?.tabla.rows ?? [])
      if (String(r[0]).startsWith('Tipología')) expect(String(r[0])).not.toMatch(/P\d/);
  });

  it('capítulos: los 12 del HTML en orden, incluidos por defecto, con resumen y cantidades', () => {
    const inf = construirInformeRci(ejemploVerificacion())!;
    expect(inf.capitulos.map((c) => c.id)).toEqual([
      'norm',
      'crit',
      'hid',
      'mont',
      'perf',
      'bomba',
      'sis',
      'ver',
      'cant',
      'fich',
      'prue',
      'firma',
    ]);
    expect(inf.capitulos.every((c) => c.incluido)).toBe(true);
    expect(inf.resumen.title).toBe('Resumen ejecutivo RCI');
    const cant = inf.capitulos.find((c) => c.id === 'cant')!;
    expect(cant.tables.length).toBeGreaterThan(0);
    expect(cant.tables[0].title.startsWith('Cantidades · ')).toBe(true);
    const firma = inf.capitulos.find((c) => c.id === 'firma')!;
    expect(firma.tables[0].rows.some((r) => r[0] === 'Diseñador')).toBe(true);
  });

  it('un capítulo oculto no silencia los fallos del resumen', () => {
    const st = ejemploVerificacion();
    st.inf = { ...st.inf, secs: { rci: { ver: false } } };
    /* Fuerza incumplimientos reales: margen negativo deja la bomba por debajo de la demanda
     *  (holgura insuficiente en las derivaciones). */
    st.bomba = { ...st.bomba, margen: -0.99 };
    const inf = construirInformeRci(st)!;
    expect(inf.capitulos.find((c) => c.id === 'ver')!.incluido).toBe(false);
    expect(inf.fallos.length).toBeGreaterThan(0);
    expect(String(inf.resumen.rows.find((r) => r[0] === 'Pendientes / no cumplen')![1])).not.toBe(
      'Ninguno',
    );
    /* El modal de detalle recibe TODAS las incidencias (no solo NO CUMPLE) con su norma y
     * destino cuando el motor los da. */
    expect(inf.incidencias.length).toBeGreaterThanOrEqual(inf.fallos.length);
    for (const v of inf.incidencias) expect(v.st).not.toBe('CUMPLE');
  });
});

describe('construirInformeRci · paridad de geometría con el diseño', () => {
  /** Dos colgantes de gravedad a 4,00 m sobre el mismo ramal con Ø 1″ (máx 3,66 m). */
  const colgantesIncumplidos = [
    {
      x: 0,
      y: 0,
      ramalId: 'R1',
      tipo: 'gravedad' as const,
      arco: 1,
      dn: '1"',
      mat: 'Acero SCH 40',
    },
    {
      x: 0,
      y: 0,
      ramalId: 'R1',
      tipo: 'gravedad' as const,
      arco: 5,
      dn: '1"',
      mat: 'Acero SCH 40',
    },
  ];

  it('soportes incumplidos: el MISMO NO CUMPLE en el diseño y en la memoria', () => {
    const st = ejemploVerificacion();
    const dibujo: DibujoPiso = {
      piso: 'P1',
      muros: [],
      ramPts: [],
      colgantes: colgantesIncumplidos,
    };
    const diseno = compute(st, clasificar(st), dibujo).checks.find(
      (c) => c.lab === 'Separación entre colgantes según Ø',
    );
    expect(diseno?.st).toBe('NO CUMPLE');
    const inf = construirInformeRci(st, [], [dibujo])!;
    expect(inf.fallos).toContain('Separación entre colgantes según Ø');
    expect(inf.incidencias.find((v) => v.lab === 'Separación entre colgantes según Ø')?.st).toBe(
      'NO CUMPLE',
    );
  });

  it('un incumplimiento en OTRO piso también alimenta los fallos (con sufijo de piso)', () => {
    const st = ejemploVerificacion();
    // P1 con colgantes conformes: su fila sí se emite con su etiqueta, sin copiar el fallo de P2.
    const piso1: DibujoPiso = {
      piso: 'P1',
      muros: [],
      ramPts: [],
      colgantes: [
        {
          x: 0,
          y: 0,
          ramalId: 'R1',
          tipo: 'gravedad' as const,
          arco: 1,
          dn: '1"',
          mat: 'Acero SCH 40',
        },
        {
          x: 0,
          y: 0,
          ramalId: 'R1',
          tipo: 'gravedad' as const,
          arco: 2,
          dn: '1"',
          mat: 'Acero SCH 40',
        },
      ],
    };
    const piso2: DibujoPiso = {
      piso: 'P2',
      muros: [],
      ramPts: [],
      colgantes: colgantesIncumplidos,
    };
    const inf = construirInformeRci(st, [], [piso1, piso2])!;
    expect(inf.fallos).toContain('Separación entre colgantes según Ø · P2');
    expect(inf.fallos).not.toContain('Separación entre colgantes según Ø · P1');
    // Incidencias solo lleva NO CUMPLE/PENDIENTE/REVISAR: la fila conforme de P1 no aparece en
    // la lista (queda en checks). La aserción confirma que existe como CUMPLE y no está en fallos.
    const todos = compute(st, clasificar(st), [piso1, piso2]).checks;
    expect(todos.find((v) => v.lab === 'Separación entre colgantes según Ø · P1')?.st).toBe(
      'CUMPLE',
    );
  });

  it('la geometría real del doc entra al cálculo (extracto sobre un ramal dibujado)', () => {
    const st = ejemploVerificacion();
    const ramal = {
      id: 'R1',
      net: 'rci',
      tipo: 'ramal',
      diametro: '1"',
      material: 'Acero SCH 40',
      pts: [
        [0, 0],
        [600, 0],
      ],
      accMed: { accMed0: 'Colgante', accMed1: 'Colgante' },
    };
    const fuentes: PisoRciFuente[] = [
      { planId: 'd1', label: 'P1', npt: 0, cotaApoyos: 0, doc: { ramales: [ramal] } },
    ];
    const dibujos = dibujosDeFuentes(fuentes, false, false);
    const inf = construirInformeRci(st, [], dibujos)!;
    expect(dibujos[0].colgantes).toHaveLength(2);
    expect(inf.fallos).toContain('Separación entre colgantes según Ø');
  });

  it('cota ausente: queda PENDIENTE, nunca 0 m inventado', () => {
    const st = ejemploVerificacion();
    const montante = { id: 'M1', net: 'rci', tipo: 'montante', x: 0, y: 0, code: 'M1' };
    const ramal = {
      id: 'R1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [2, 0],
      ],
      accesorioInicio: 'Riostra sísmica de cuatro vías',
    };
    const fuentes: PisoRciFuente[] = [
      {
        planId: '1',
        label: 'P1',
        npt: 0,
        cotaApoyos: null,
        doc: { ramales: [ramal], bajantes: [montante] },
      },
      {
        planId: '2',
        label: 'P2',
        npt: 6,
        cotaApoyos: 6,
        doc: { ramales: [ramal], bajantes: [montante] },
      },
    ];
    const dibujos = dibujosDeFuentes(fuentes, true, true);
    const inf = construirInformeRci(st, [], dibujos)!;
    expect(inf.fallos).not.toContain('Riostras de cuatro vías en montante');
    const pend = inf.incidencias.find((l) =>
      l.lab.startsWith('Riostras de cuatro vías en montante'),
    );
    expect(pend?.st).toBe('PENDIENTE');
  });

  it('montante entre pisos: la riostra de cuatro vías se mide con el contexto compartido', () => {
    const montante = { id: 'M1', net: 'rci', tipo: 'montante', x: 0, y: 0, code: 'M1' };
    const ramal = {
      id: 'R1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [2, 0],
      ],
      accesorioInicio: 'Riostra sísmica de cuatro vías',
    };
    const fuente = (planId: string, label: string, npt: number): PisoRciFuente => ({
      planId,
      label,
      npt,
      cotaApoyos: npt,
      doc: { ramales: [ramal], bajantes: [montante] },
    });
    const dibujos = dibujosDeFuentes([fuente('1', 'P1', 0), fuente('2', 'P2', 10)], true, true);
    const inf = construirInformeRci(ejemploVerificacion(), [], dibujos)!;
    const aviso = inf.fallos.find((l) => l.startsWith('Riostras de cuatro vías en montante'));
    expect(aviso).toBeDefined();
    expect(aviso).toContain('P2');
  });

  it('geometría incompleta: sin Ø/material resoluble queda PENDIENTE, nunca CUMPLE', () => {
    const st = ejemploVerificacion();
    const dibujo: DibujoPiso = {
      piso: 'P1',
      muros: [],
      ramPts: [],
      colgantes: [
        { x: 0, y: 0, ramalId: 'SIN-HOST', tipo: 'gravedad', arco: 1 },
        { x: 0, y: 0, ramalId: 'SIN-HOST', tipo: 'gravedad', arco: 5 },
      ],
    };
    const inf = construirInformeRci(st, [], [dibujo])!;
    const v = inf.incidencias.find((x) => x.lab === 'Separación entre colgantes según Ø');
    expect(v?.st).toBe('PENDIENTE');
    expect(inf.fallos).not.toContain('Separación entre colgantes según Ø');
  });

  it('proyecto conforme: la geometría sin incumplimientos no inventa fallos', () => {
    const st = ejemploVerificacion();
    const base = construirInformeRci(st)!;
    const dibujo: DibujoPiso = {
      piso: 'P1',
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
      rocPts: [{ x: 5, y: 1, tipo: 'colgante', fluye: true, ramalId: 'R1' }],
    };
    const inf = construirInformeRci(st, [], [dibujo])!;
    expect(inf.fallos).toEqual(base.fallos);
  });
});
