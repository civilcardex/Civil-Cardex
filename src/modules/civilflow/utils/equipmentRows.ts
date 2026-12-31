// Memoria de equipos para la exportación (split bomba/ep): Bomba AR vive en bombaMemoria.ts.
// La memoria EPC replica las secciones de la memoria de cálculo del HTML de referencia
// (CIVILFLOW_EPC_Modulo V24) leyendo SIEMPRE el motor único (calcEpc / epEngine).
import type { MemoriaTable } from './exportReportFinal.ts';
import { loadFromStorage } from '../services/storageService.ts';
import { EP_DEFAULTS, type EPData } from '../components/ep/EPShared';
import { calcEpc, type EpCalc } from '../components/ep/epAdapter.ts';
import { EP_MATS, EP_USO_CAT } from '../components/ep/epCatalog.ts';
import { apLim } from '../components/ep/epAparatos.ts';
import { simbDe } from '../components/ep/epSymbols.ts';
import { tablaDiametrosSugeridos } from './pressureEquipmentTables.ts';

export { computeBombaTables, bombaAlertas } from './pumpReport.ts';

/** Número de tabla: punto decimal y dígitos fijos como el F() del HTML V24. */
const F = (n: number, d = 2): string => (Number.isFinite(n) ? n.toFixed(d) : '—');
/** Los textos de alerta pueden traer <b>…</b> (VRP); las celdas de memoria son texto plano. */
const sinHtml = (s: string): string => String(s ?? '').replace(/<\/?b>/g, '');

/** Física ep: UN solo motor (calcEpc/epEngine — el de la pestaña). Sin cálculo paralelo:
 *  pantalla, verificaciones, resumen y memoria leen el mismo resultado. */
function epCalc(ep: EPData): EpCalc {
  return calcEpc({ ...EP_DEFAULTS, ...ep });
}

/** Notas de la cisterna del HTML V24: [1 = atención, 0 = recomendación, texto]. */
function notasCis(c: EpCalc): Array<[number, string]> {
  const cis = c.cis;
  if (!cis) return [];
  const n: Array<[number, string]> = [];
  if (c.vincendio > 0) {
    n.push([
      1,
      'Reserva contra incendio compartida: queda bajo la toma doméstica y las bombas domésticas no la consumen. Verifique que la norma del proyecto (p. ej. NFPA 22 o la norma local) admita el tanque compartido y que la succión contra incendio cumpla su propia sumergencia.',
    ]);
    if (cis.nC === 2)
      n.push([
        1,
        `Con dos compartimentos, durante el lavado solo queda disponible el 50 % de la reserva. Programe lavados cortos y en periodos de bajo riesgo. Si la norma exige la reserva completa siempre, use un tanque contra incendio independiente o la reserva completa en cada compartimento (+ ${F(c.vincendio / 1000, 1)} m³).`,
      ]);
    else
      n.push([
        0,
        'Con un solo compartimento, el lavado deja la edificación sin reserva ni abastecimiento: considere dos compartimentos o un tanque contra incendio independiente.',
      ]);
  } else if (cis.nC === 1)
    n.push([
      0,
      'Con un solo compartimento el lavado obliga a suspender el servicio: considere dos compartimentos.',
    ]);
  if (cis.repOk === false)
    n.push([
      1,
      `La acometida no repone el consumo diario en ${F(cis.hsum, 0)} h: se requieren ${F(cis.qrep, 2)} L/s.`,
    ]);
  n.push([
    0,
    'Desagüe y rebose a caja de descarga libre (brecha de aire ≥ 2 Ø) y sifón: sin conexión directa con la red de desagüe.',
  ]);
  n.push([
    0,
    'Fondo con pendiente ≥ 1 % hacia el sumidero de lodos; tapas ≥ 0,60 × 0,60 m con cierre y borde elevado; ventilación con malla; acabado interior apto para agua potable; lavado y desinfección antes de la puesta en servicio.',
  ]);
  n.push([
    0,
    'Dimensiones internas libres. Espesores, refuerzo e impermeabilización según el diseño estructural.',
  ]);
  return n;
}

/** Tablas de la memoria EPC: lee el ep guardado y arma las secciones de la memoria de
 *  cálculo del HTML V24 (1–12) a partir del motor único. Ej: red → 10. Equipo sugerido;
 *  cisterna → 10. Cisterna de almacenamiento y 11. Equipo sugerido. */
export function computeEpTables(_pais?: string): MemoriaTable[] {
  const ep = loadFromStorage<EPData | null>('ep', null);
  if (!ep) return [];
  const c = epCalc(ep);
  const red = c.isRed;
  const mat = EP_MATS[c.mat] ?? EP_MATS.pvc40;
  const lim = apLim(c.apIdx);
  const hoy = new Date().toLocaleDateString('es-CO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const tablas: MemoriaTable[] = [];

  // ── Encabezado ──
  tablas.push({
    title: 'Memoria EPC · Datos generales',
    headers: ['Parámetro', 'Valor'],
    rows: [
      ['Proyecto', ep.proyecto || '—'],
      ['Elaborado por', ep.elaborado || '—'],
      [
        'Normas aplicables',
        'Norma de instalaciones hidrosanitarias del país del proyecto · Hydraulic Institute (ANSI/HI) · recomendaciones del fabricante del equipo',
      ],
      ['Fecha', hoy],
      ['Software', 'CIVILFLOW 2026 · Módulo EPC'],
      ['Succión', red ? 'Directa desde la red pública (Pred)' : 'Desde cisterna de almacenamiento'],
    ],
  });

  // ── Simbología (filtrada por montaje) ──
  tablas.push({
    title: 'Memoria EPC · Simbología',
    headers: ['Símbolo', 'Significado', 'Unidad'],
    rows: simbDe(red ? 'red' : 'cis').map(([, sim, sig, uni]) => [sim, sig, uni]),
  });

  // ── Alertas (er/wa; las recomendaciones 'in' van al final) ──
  const alertasCalc = c.alertas.filter((a) => a.tipo !== 'in');
  if (alertasCalc.length) {
    tablas.push({
      title: 'Memoria EPC · Alertas del cálculo',
      headers: ['Tipo', 'Alerta', 'Cómo resolverlo'],
      rows: alertasCalc.map((a) => [
        a.tipo === 'er' ? '✗ No cumple' : '⚠ Advertencia',
        sinHtml(a.msg),
        a.h.map(sinHtml).join(' '),
      ]),
    });
  }

  // ── 1. Parámetros de diseño a garantizar ──
  tablas.push({
    title: '1. Parámetros de diseño a garantizar',
    headers: ['Parámetro', 'Valor', 'Observación'],
    rows: [
      [
        'Caudal de diseño (Qd)',
        `${F(c.qd, 3)} L/s`,
        `${F(c.qd * 3.6, 2)} m³/h · ${F(c.qd * 15.85, 1)} GPM`,
      ],
      [
        'Presión mínima en la descarga del equipo, con Qd',
        `${F(c.pdesc, 2)} m.c.a.`,
        `${F(c.pdesc * 0.0980665, 2)} bar · ${F(c.pdesc * 1.42197, 0)} psi · cota de la descarga ${F(c.zbomba, 2)} m`,
      ],
      [
        'Presión máxima de parada',
        c.poffmax == null ? '—' : `${F(c.poffmax, 2)} m.c.a.`,
        'Por resistencia de tubería y estática máxima en aparatos (Perfil de presiones)',
      ],
      [
        red ? 'Presión mínima en la succión' : 'Nivel mínimo de la cisterna (NAM)',
        red ? `${F(c.pred, 2)} m.c.a.` : `${F(c.zcis, 2)} m`,
        `NPSH disponible ${F(c.npshd, 2)} m.c.a. = ${
          red
            ? 'Patm + Pred − Hf_cuarto,suc − Pv'
            : 'Patm + (z_cis − z_bomba) − Hf_suc − Hf_cuarto,suc − Pv'
        } (debe superar el NPSHr + 0,5 m)`,
      ],
      [
        'Presión máxima del sistema (estática en aparatos)',
        `${F(c.pmax, 2)} m.c.a.`,
        'Norma del país del proyecto',
      ],
      [
        'Bombas de reserva',
        `≥ ${Math.max(1, c.nr)}`,
        'Con arranque automático por falla y alternancia',
      ],
      ...(c.paMin != null
        ? [
            [
              'Presión máxima en la descarga a caudal cero y velocidad máxima',
              `≤ ${F(c.paMin, 1)} m.c.a.`,
              `Altura de la bomba a caudal cero ${red ? '+ Pred' : '− (z_bomba − z_cis)'}; no debe superar la presión admisible de la tubería ${c.matNombre} (o la PSV debe aliviar por debajo de ese valor)`,
            ] as [string, string, string],
          ]
        : []),
      [
        'Nota',
        'El proveedor puede optimizar configuración, número y tipo de bombas, potencia, tanque, control y montaje, siempre que garantice estos parámetros.',
        'Los numerales siguientes desarrollan el cálculo y un equipo sugerido referencial',
      ],
    ],
  });

  // ── 2. Datos de entrada ──
  tablas.push({
    title: '2. Datos de entrada',
    headers: ['Parámetro', 'Símbolo', 'Valor', 'Unidad', 'Fuente'],
    rows: [
      [
        'Caudal diseño agua fría',
        'Qac',
        F(c.qac, 3),
        'L/s',
        'Digitado · Hunter modificado sobre Σ UC totales',
      ],
      [
        'Pérdidas red AC: descarga → aparato crítico',
        'Hf_ac',
        F(c.hfac, 2),
        'm.c.a.',
        'Digitado · pérdidas de la red de distribución',
      ],
      [
        'Pérdidas del cuarto de bombas',
        'Hf_otros',
        F(c.hfotros, 2),
        'm.c.a.',
        'Múltiple, cheques, válvulas, filtros',
      ],
      ...(red
        ? ([
            [
              'Presión en la succión (red pública)',
              'Pred',
              F(c.pred, 2),
              'm.c.a.',
              'Empresa de servicios / medición',
            ],
          ] as [string, string, string, string, string][])
        : ([
            ['Nivel mínimo de la cisterna', 'z_cis', F(c.zcis, 2), 'm', 'NAM'],
            ['Pérdidas en la succión', 'Hf_suc', F(c.hfcis, 2), 'm.c.a.', 'Ramal de succión'],
          ] as [string, string, string, string, string][])),
      [
        `Presión mínima punto crítico (${c.apcrit || 'aparato más desfavorable'})`,
        'Pmin',
        F(c.pmin, 2),
        'm.c.a.',
        'Digitado · tabla de presiones en aparatos',
      ],
      ...(lim
        ? [
            [
              `Rango de referencia · ${lim.nombre}`,
              '—',
              `${F(lim.min, 2)} · ${F(lim.confort, 2)} · ${F(lim.max, 2)}`,
              'm.c.a.',
              'Mínima · confort · máxima (presiones en aparatos)',
            ] as [string, string, string, string, string],
          ]
        : []),
      [
        'Presión máxima del sistema (estática en aparatos)',
        'Pmáx',
        F(c.pmax, 2),
        'm.c.a.',
        'Digitado · norma del país',
      ],
      ['Cota de la descarga del equipo', 'z_bomba', F(c.zbomba, 2), 'm', 'Digitado · planos'],
      [
        'Cota del punto más desfavorable',
        'z_top',
        F(c.ztop, 2),
        'm',
        'Digitado · NPT del piso crítico + altura de la salida',
      ],
      [
        'Presión de parada máxima admisible',
        'P_par,máx',
        c.poffmax == null ? '—' : F(c.poffmax, 2),
        'm.c.a.',
        'Digitado · resistencia de tubería y estática',
      ],
      ['Altitud del proyecto', 'h', F(c.altitud, 0), 'm s.n.m.', `Patm = ${F(c.patm, 2)} m.c.a.`],
    ],
  });

  // ── 3. Configuración sugerida del equipo ──
  tablas.push({
    title: '3. Configuración sugerida del equipo',
    headers: ['Parámetro', 'Valor', 'Unidad', 'Criterio'],
    rows: [
      [
        'Bombas en trabajo (Nt) + reserva (Nr)',
        `${c.nt} + ${c.nr} = ${c.ntot}`,
        'ud',
        'Reserva con arranque automático por falla',
      ],
      [
        'Eficiencias η_b · η_m',
        `${F(c.etab, 2)} · ${F(c.etam, 2)}`,
        'dec',
        'Verificar en la curva del fabricante',
      ],
      ['Factor de seguridad de potencia', F(c.fs, 2), 'dec', 'Sobre P_freno'],
      [
        'Serie comercial del motor',
        c.potSerie === 'iec' ? 'IEC · placa en kW' : 'NEMA · placa en HP',
        '—',
        'Adición del proyecto',
      ],
      [
        'Control',
        'Variador de frecuencia',
        '—',
        'Presión constante con transductor en la descarga',
      ],
      [
        'Margen sobre P mín. · banda de control',
        `${F(c.margen, 1)} · ${F(c.dif, 1)}`,
        'm.c.a.',
        'Ajuste del variador',
      ],
      [
        'Caudal mínimo de parada · arranques/h',
        `${F(c.qminp, 0)} % Qb · ${F(c.ciclos, 0)}`,
        '— · arr/h',
        'Parada por bajo caudal',
      ],
    ],
  });

  // ── 4. Caudal de diseño ──
  tablas.push({
    title: '4. Caudal de diseño',
    headers: ['Fórmula', 'Resultado'],
    rows: [
      [
        `Qd = Qac = ${F(c.qd, 3)} L/s = ${F(c.qd * 3.6, 2)} m³/h = ${F(c.qd * 15.85, 1)} GPM`,
        `${F(c.qd, 3)} L/s`,
      ],
      [`Qb = Qd / Nt = ${F(c.qd, 3)} / ${c.nt} = ${F(c.qb, 3)} L/s por bomba`, `${F(c.qb, 3)} L/s`],
    ],
  });

  // ── 5. Presión en la descarga y ajustes del variador (sugeridos) ──
  tablas.push({
    title: '5. Presión en la descarga y ajustes del variador (sugeridos)',
    headers: ['Fórmula', 'Resultado'],
    rows: [
      [`Hg = z_top − z_bomba = ${F(c.ztop, 2)} − (${F(c.zbomba, 2)})`, `${F(c.hg, 2)} m`],
      [
        `P mínima en la descarga = Hg + Hf_ac + Pmin = ${F(c.hg, 2)} + ${F(c.hfac, 2)} + ${F(c.pmin, 2)}`,
        `${F(c.pdesc, 2)} m.c.a.`,
      ],
      [
        `Arranque = P mín. descarga + margen = ${F(c.pdesc, 2)} + ${F(c.margen, 2)}, redondeado hacia arriba a 1 m.c.a.`,
        `${F(c.ponMca, 1)} m.c.a. = ${F(c.ponBar, 2)} bar = ${F(c.ponMca * 1.42197, 0)} psi`,
      ],
      [
        `P objetivo = arranque + banda / 2 = ${F(c.ponMca, 1)} + ${F(c.dif, 1)} / 2`,
        `${F(c.pset, 1)} m.c.a.`,
      ],
      [
        `Parada = arranque + banda = ${F(c.ponMca, 1)} + ${F(c.dif, 1)}`,
        `${F(c.poffMca, 1)} m.c.a. = ${F(c.poffBar, 2)} bar = ${F(c.poffMca * 1.42197, 0)} psi`,
      ],
      c.poffmax == null
        ? [
            'Presión de parada máxima admisible: sin dato del Perfil',
            'Verificar estática en aparatos y tubería',
          ]
        : c.poffMca > c.poffmax + 1e-6
          ? [
              `ℹ La parada (${F(c.poffMca, 1)}) supera la máxima admisible del Perfil (${F(c.poffmax, 1)} m.c.a.)`,
              'El equipo cumple; la red requiere VRP en los pisos bajos',
            ]
          : [
              `✓ Parada (${F(c.poffMca, 1)}) ≤ máxima admisible (${F(c.poffmax, 1)} m.c.a.)`,
              'Cumple',
            ],
    ],
  });

  // ── 6. Altura manométrica (HMT) sugerida ──
  tablas.push({
    title: '6. Altura manométrica (HMT) sugerida',
    headers: ['Fórmula / concepto', 'Resultado'],
    rows: [
      [c.hmtDesc, `${F(c.hmt, 2)} m`],
      red
        ? [
            `HMT = P objetivo + Hf_otros − Pred = ${F(c.pset, 2)} + ${F(c.hfotros, 2)} − ${F(c.pred, 2)}`,
            `${F(c.hmt, 2)} m`,
          ]
        : [
            `HMT = P objetivo + Hf_otros + (z_bomba − z_cis) + Hf_suc = ${F(c.pset, 2)} + ${F(c.hfotros, 2)} + (${F(c.zbomba, 2)} − (${F(c.zcis, 2)})) + ${F(c.hfcis, 2)}`,
            `${F(c.hmt, 2)} m`,
          ],
      [
        red
          ? 'Altura a velocidad máxima y caudal cero ≥ parada − Pred'
          : 'Altura a velocidad máxima y caudal cero ≥ parada + (z_bomba − z_cis)',
        `${F(c.hcero, 2)} m`,
      ],
      [
        `Hf_otros ${c.hfauto ? 'calculadas con los accesorios del esquema (método K, +10 %)' : 'digitadas'}: ${c.HC.p.map(([n, v]) => `${n} ${F(v, 2)} m`).join(' · ')}`,
        `${F(c.hfotros, 2)} m`,
      ],
      [
        `Punto de selección por bomba: Qb = ${F(c.qb, 3)} L/s @ HMT = ${F(c.hmt, 2)} m.c.a.`,
        c.hmt <= 0
          ? '⚠ La presión de la red basta: revisar si se requiere equipo'
          : `· la curva debe alcanzar ${F(c.hcero, 1)} m.c.a. a caudal cero para llegar al paro`,
      ],
    ],
  });

  // ── 7. Potencia por bomba sugerida ──
  tablas.push({
    title: '7. Potencia por bomba sugerida',
    headers: ['Fórmula', 'Resultado'],
    rows: [
      [`P_hid = 1000 × 9,81 × (${F(c.qb, 3)}/1000) × ${F(c.hmt, 2)}`, `${F(c.phid, 1)} W`],
      [
        `P_freno = P_hid / (η_b × η_m) = ${F(c.phid, 1)} / (${F(c.etab, 2)} × ${F(c.etam, 2)})`,
        `${F(c.pb, 1)} W = ${F(c.pbhp, 3)} HP`,
      ],
      [
        `P_instalada = P_freno × F.S. = ${F(c.pbhp, 3)} × ${F(c.fs, 2)}`,
        `${F(c.pins, 2)} HP = ${F(c.pinkw, 2)} kW por bomba`,
      ],
      [
        `Motor comercial seleccionado (${c.potSerie === 'iec' ? 'IEC' : 'NEMA'})`,
        `${c.potSerie === 'iec' ? `${F(c.potComKw, 2)} kW` : `${F(c.nemaSel, 2)} HP`} = ${F(c.potComKw, 2)} kW · Origen: ${c.potOrigen === 'manual' ? 'Manual' : 'Automática'}`,
      ],
    ],
  });

  // ── 8. Tanque hidroneumático sugerido ──
  const factorPrecarga = c.ponMca ? c.pn2Mca / c.ponMca : 0.9;
  tablas.push({
    title: '8. Tanque hidroneumático sugerido (equipo con variador)',
    headers: ['Fórmula / parámetro', 'Resultado'],
    rows: [
      [`Patm = 10,33·(1 − 2,2557·10⁻⁵·${F(c.altitud, 0)})^5,2559`, `${F(c.patm, 2)} m.c.a.`],
      [
        `β = (P₀ + Patm)/(P_arr + Patm) − (P₀ + Patm)/(P_par + Patm) = ${F(c.pn2Mca + c.patm, 2)}/${F(c.ponMca + c.patm, 2)} − ${F(c.pn2Mca + c.patm, 2)}/${F(c.poffMca + c.patm, 2)}`,
        `${F(c.alfa, 4)}`,
      ],
      [
        `Qmín = ${F(c.qminp, 0)} % × Qb = ${F(c.qmin, 3)} L/s · Tc = 3600 / ${F(c.ciclos, 0)} = ${F(c.tc, 0)} s · Vu = Qmín · Tc / 4`,
        `${F(c.vu, 0)} L`,
      ],
      [
        `Vt = Vu / β = ${F(c.vu, 0)} / ${F(c.alfa, 4)}`,
        `${c.alfa > 0 ? F(c.vtk, 0) : '—'} L · Precarga N₂ = ${F(factorPrecarga * 100, 0)} % × arranque = ${F(c.pn2Bar, 2)} bar`,
      ],
    ],
  });

  // ── 9. Diámetros sugeridos + material ──
  tablas.push(tablaDiametrosSugeridos(c));
  tablas.push({
    title: '9.1 Diámetros sugeridos · material y presión admisible',
    headers: [
      'Material',
      'Presión admisible (m.c.a.)',
      'Presión de parada (m.c.a.)',
      'Verificación',
      'Referencia',
    ],
    rows: [
      [
        mat.nombre,
        c.paMin == null ? 'según las uniones' : F(c.paMin, 1),
        F(c.poffMca, 1),
        c.paMin == null
          ? 'Verificar con el fabricante'
          : c.poffMca <= c.paMin
            ? '✓ cumple'
            : '⚠ NO CUMPLE',
        mat.ref,
      ],
    ],
  });

  // ── 10. Cisterna de almacenamiento (solo succión desde cisterna) ──
  if (!red) {
    const cis = c.cis;
    if (!cis) {
      tablas.push({
        title: '10. Cisterna de almacenamiento',
        headers: ['Parámetro', 'Valor'],
        rows: [['Cisterna', 'Sin geometría calculable: faltan datos de usos o autonomía']],
      });
    } else {
      tablas.push({
        title: '10. Cisterna · usos y consumo',
        headers: ['Uso', 'Cantidad', 'Dotación', 'Consumo (L/d)', '%'],
        rows: [
          ...c.usos.map((u) => {
            const cat = EP_USO_CAT[u.k] ?? ['Otro', 'ud', 1];
            const q = u.c * u.d;
            return [
              cat[0],
              `${F(u.c, u.c % 1 ? 1 : 0)} ${cat[1]}`,
              `${F(u.d, u.d % 1 ? 1 : 0)} L/${cat[1]}·d`,
              F(q, 0),
              c.cdia ? F((100 * q) / c.cdia, 0) : '—',
            ];
          }),
          [
            `Consumo diario (caudal medio ${F(c.cdia / 86400, 3)} L/s)`,
            '',
            '',
            F(c.cdia, 0),
            '100',
          ],
        ],
      });
      tablas.push({
        title: '10. Cisterna · geometría y reposición',
        headers: ['Parámetro', 'Valor', 'Unidad'],
        rows: [
          [
            'Volumen de consumo = consumo diario × días de autonomía',
            `${F(c.cdia, 0)} × ${F(c.diasauto, 1)} = ${F(c.vcisCons, 0)}`,
            'L',
          ],
          ['Reserva contra incendio', F(c.vincendio, 0), 'L'],
          ['Volumen de almacenamiento (útil + reserva RCI)', F(c.vcisTot / 1000, 2), 'm³'],
          [
            `Área necesaria = V útil / h útil = ${F(c.vcisCons / 1000, 2)} / ${F(cis.hu, 2)}`,
            F(cis.An, 2),
            'm²',
          ],
          [
            `Dimensiones internas ${cis.nC === 2 ? '(2 compartimentos de 50 %, relación 2:1 en el sentido del flujo)' : '(relación 2:1)'} · redondeo a 0,05 m`,
            `${cis.nC === 2 ? '2 × ' : ''}${F(cis.lC, 2)} × ${F(cis.bC, 2)}`,
            'm',
          ],
          [
            'Área en planta adoptada · volumen útil real',
            `${F(cis.A, 2)} · ${F(cis.vuR, 2)}`,
            'm² · m³',
          ],
          ['Sedimentos', F(cis.hs, 2), 'm'],
          ...(c.vincendio > 0
            ? ([
                [
                  'Reserva RCI = V RCI / A (bajo la toma doméstica; las bombas domésticas no la consumen)',
                  F(cis.hrci, 2),
                  'm',
                ],
              ] as [string, string, string][])
            : []),
          [
            `Sumergencia S = D·(1 + 2,3·Fr), Fr = V/√(g·D) · ANSI/HI 9.8 · D ${F(cis.dS * 1000, 0)} mm, V ${F(cis.vS, 2)} m/s, Fr ${F(cis.frS, 2)}`,
            F(cis.subS, 2),
            'm',
          ],
          ['Altura útil (NAM → NAV)', F(cis.hu, 2), 'm'],
          ['Borde libre (NAV → losa; rebose en el NAV)', F(cis.hbl, 2), 'm'],
          ['Altura interna total', F(cis.hTot, 2), 'm'],
          ['Volumen muerto (sedimentos + sumergencia)', F(cis.vmuerto, 2), 'm³'],
          ['Volumen construido = A × H', F(cis.vgeo, 2), 'm³'],
          [
            'Cotas: fondo · toma · NAM · NAV · losa',
            `${F(cis.zFondo, 2)} · ${F(cis.zToma, 2)} · ${F(c.zcis, 2)} · ${F(cis.zNAV, 2)} · ${F(cis.zLosa, 2)}`,
            'm',
          ],
          [`Q reposición = consumo diario / (${F(cis.hsum, 0)} h × 3600)`, F(cis.qrep, 3), 'L/s'],
          ['Q acometida', cis.qa == null ? 'sin dato' : F(cis.qa, 2), 'L/s'],
          [
            'Verificación Q acometida ≥ Q reposición',
            cis.repOk == null ? 'Sin verificar' : cis.repOk ? 'CUMPLE' : 'NO CUMPLE',
            cis.tLlen != null ? `llenado ${F(cis.tLlen, 1)} h` : '',
          ],
        ],
      });
      if (cis.nC === 2) {
        tablas.push({
          title: '10. Cisterna · válvulas de operación',
          headers: ['Válvula', 'Función', 'Operación normal', 'Lavado de A', 'Lavado de B'],
          rows: (
            [
              ['VC-1A', 'Llenado de A', 'A', 'C', 'A'],
              ['VC-1B', 'Llenado de B', 'A', 'A', 'C'],
              ['VC-2A', 'Succión de A', 'A', 'C', 'A'],
              ['VC-2B', 'Succión de B', 'A', 'A', 'C'],
              ['VD-A', 'Desagüe de A', 'C', 'A', 'C'],
              ['VD-B', 'Desagüe de B', 'C', 'C', 'A'],
            ] as Array<[string, string, string, string, string]>
          ).map((v) => [v[0], v[1], ...v.slice(2).map((x) => (x === 'A' ? 'Abierta' : 'Cerrada'))]),
        });
      }
      tablas.push({
        title: '10. Cisterna · notas y recomendaciones',
        headers: ['Tipo', 'Nota'],
        rows: [
          ...notasCis(c).map(([atencion, texto]) => [
            atencion ? '⚠ Atención' : 'ℹ Recomendación',
            texto,
          ]),
          [
            'ℹ Recomendación',
            'Dotaciones referenciales: se ajustan a la norma vigente del país del proyecto.',
          ],
        ],
      });
    }
  }

  // ── 10/11. Equipo sugerido (referencial) ──
  tablas.push({
    title: `${red ? '10' : '11'}. Equipo sugerido (referencial)`,
    headers: ['Parámetro', 'Valor'],
    rows: [
      [
        'Caudal del equipo (Qd)',
        `${F(c.qd, 3)} L/s · ${F(c.qd * 3.6, 2)} m³/h · ${F(c.qd * 15.85, 1)} GPM`,
      ],
      ['Bombas', `${c.ntot}: ${c.nt} en trabajo + ${c.nr} en reserva · Qb = ${F(c.qb, 3)} L/s c/u`],
      [
        'Punto de selección por bomba',
        `${F(c.qb, 3)} L/s @ ${F(c.hmt, 2)} m.c.a. · a caudal cero ≥ ${F(c.hcero, 1)} m.c.a.`,
      ],
      [
        'Potencia por bomba',
        `${F(c.nemaSel, 2)} HP · ${F(c.potComKw, 2)} kW (calculada ${F(c.pins, 2)} HP)`,
      ],
      [
        'Variador: arranque · P objetivo · parada',
        `${F(c.ponMca, 1)} · ${F(c.pset, 1)} · ${F(c.poffMca, 1)} m.c.a. = ${F(c.ponBar, 2)} · ${F(c.pset * 0.0980665, 2)} · ${F(c.poffBar, 2)} bar`,
      ],
      [
        'Tanque hidroneumático',
        `Vt ≥ ${c.alfa > 0 ? F(c.vtk, 0) : '—'} L · precarga N₂ ${F(c.pn2Bar, 2)} bar`,
      ],
      ['Colector de succión', `DN ${c.dnSuc.dn} · ${mat.corto}`],
      ['Colector de impulsión', `DN ${c.dnImp.dn}`],
      [
        'Válvula de alivio (PSV)',
        `Tarado ≈ ${F(c.psv, 1)} m.c.a. (${F(c.psv * 0.0980665, 2)} bar) · ≥ 1,1 × parada${c.paMin != null ? ` y ≤ ${F(c.paMin, 1)} m.c.a. de la tubería` : ' · verificar contra la clase de la tubería'}`,
      ],
      [
        'Accesorios por bomba',
        'Succión: VC + junta antivibratoria + reducción excéntrica (plana arriba) · Descarga: reducción concéntrica + junta antivibratoria + cheque + VC',
      ],
      [
        'Control',
        'Variador de frecuencia por bomba · transductor 4–20 mA en la descarga · alternancia automática · protección contra marcha en seco',
      ],
    ],
  });

  // ── 11/12. Recomendaciones para la red (solo avisos 'in' del motor) ──
  const recomendaciones = c.alertas.filter((a) => a.tipo === 'in');
  if (recomendaciones.length) {
    tablas.push({
      title: `${red ? '11' : '12'}. Recomendaciones para la red`,
      headers: ['Recomendación', 'Cómo implementarla'],
      rows: [
        [
          'El equipo cumple los parámetros del numeral 1. Para que la red cumpla también, se requiere:',
          '',
        ],
        ...recomendaciones.map((a) => [sinHtml(a.msg), a.h.map(sinHtml).join(' ')]),
      ],
    });
  }

  return tablas;
}

/** Alertas ep (Equipo de Presion) del resumen: los ERRORES BLOQUEANTES del motor único
 *  (los mismos que ve la pantalla). Las advertencias y recomendaciones NO impiden emitir.
 *  Ej: NPSH insuficiente → ['NPSH disponible …']. */
export function epAlertas(): string[] | null {
  const ep = loadFromStorage<EPData | null>('ep', null);
  if (!ep) return null;
  return epCalc(ep)
    .alertas.filter((a) => a.tipo === 'er')
    .map((a) => a.msg);
}

/** Avisos del motor EPC para el chip «EQUIPO PRESIÓN» de la pestaña Informes: TODOS los
 *  diagnósticos (errores, advertencias y recomendaciones) con el mismo texto que tenía el
 *  banner retirado de la pantalla EPC. No gatea la descarga (eso lo hace epAlertas, solo er).
 *  Ej: ['✗ No cumple: Faltan datos para calcular: …', '⚠ Advertencia: …']. */
export function epAvisos(): string[] | null {
  const ep = loadFromStorage<EPData | null>('ep', null);
  if (!ep) return null;
  return epCalc(ep).alertas.map((a) => {
    const pre =
      a.tipo === 'er' ? '✗ No cumple' : a.tipo === 'wa' ? '⚠ Advertencia' : 'ℹ Recomendación';
    return `${pre}: ${a.msg}${a.h.length ? ' ' + a.h.join(' ') : ''}`;
  });
}
