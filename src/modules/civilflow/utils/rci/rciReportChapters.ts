/**
 * Capítulos de la memoria RCI (Red Contra Incendio) dentro de la pestaña general de Informes:
 * doce secciones seleccionables en el mismo orden del HTML, todas derivadas de la MISMA
 * corrida del motor (y del mismo cálculo de cantidades de la página de obra).
 * Ej: el capítulo «cant» reutiliza calcularCantidadesRci, sin recalcular nada por su cuenta.
 */
import { num } from '../../lib/rci/hydraulics.ts';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
import type { RciResult, RciState } from '../../lib/rci/types.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import type { MemoriaTable } from '../reportExportShared.ts';
import { calcularCantidadesRci } from './rciQuantities.ts';
import { sismoConteo } from './seismicRows.ts';
import { requiereSismo, valorPaisEfectivo } from '../../constants/rciCountryStandards.ts';

/** Un capítulo de la memoria RCI: id del HTML, título, si el usuario lo incluye y sus tablas. */
export interface CapituloRci {
  id: string;
  titulo: string;
  incluido: boolean;
  tables: MemoriaTable[];
}

/** Orden INF_SECS del HTML (los 12 capítulos de la memoria RCI). */
export const INF_SECS: { id: string; titulo: string }[] = [
  { id: 'norm', titulo: 'Normativa' },
  { id: 'crit', titulo: 'Criterios de rociadores' },
  { id: 'hid', titulo: 'Cálculo hidráulico' },
  { id: 'mont', titulo: 'Montantes y siamesa' },
  { id: 'perf', titulo: 'Perfil de presiones' },
  { id: 'bomba', titulo: 'Bomba, jockey y tanque' },
  { id: 'sis', titulo: 'Soportes' },
  { id: 'ver', titulo: 'Verificaciones' },
  { id: 'cant', titulo: 'Cantidades de obra' },
  { id: 'fich', titulo: 'Fichas de equipos' },
  { id: 'prue', titulo: 'Pruebas y puesta en marcha' },
  { id: 'firma', titulo: 'Firma y revisiones' },
];

const f2 = (n: unknown): string => fmtEs(num(n) ?? NaN);
const fila = (l: string, v: string | number): (string | number)[] => [l, v];
const tabla = (title: string, headers: string[], rows: (string | number)[][]): MemoriaTable => ({
  title,
  headers,
  rows,
});

/** Selección guardada por capítulo (st.inf.secs.rci): ausente = incluido. */
export function seleccionRci(st: RciState): Record<string, unknown> {
  const s = (st.inf?.secs as Record<string, unknown> | undefined)?.rci;
  return s && typeof s === 'object' ? (s as Record<string, unknown>) : {};
}

/** Resumen ejecutivo del proyecto RCI: lo principal en una sola tabla corta. */
export function resumenRci(st: RciState, R: RciResult): MemoriaTable {
  const E = R.edif;
  const b = R.bomba;
  return tabla(
    'Resumen ejecutivo RCI',
    ['Concepto', 'Valor'],
    [
      fila('Proyecto', st.meta.proyecto || '—'),
      fila(
        'Criterios',
        `${st.clas.riesgo || '—'} · ${st.clas.sistema || 'Húmedo'} · K ${f2(R.roc.K)}`,
      ),
      fila('Demanda D1 (rociadores + mangueras)', `${f2(b.D1.Q)} gpm @ ${f2(b.D1.P)} psi netos`),
      fila(
        'Demanda D2 (montantes)',
        b.D2 ? `${f2(b.D2.Q)} gpm @ ${f2(b.D2.P)} psi netos` : 'No aplica',
      ),
      fila('Piso que gobierna', E.gov ? E.gov.f.nombre : '—'),
      fila('Bomba seleccionada', `${f2(b.Qnom)} gpm @ ${f2(b.Pnom)} psi · ${f2(b.HPmot)} HP`),
      fila('Reserva contra incendio', `${f2(R.tanque.Vincendio)} m³ · ${f2(R.tanque.dur)} min`),
      fila(
        'Verificaciones',
        `${R.checks.filter((c) => c.st === 'CUMPLE').length} de ${R.checks.length} CUMPLE`,
      ),
      fila(
        'Pendientes / no cumplen',
        R.checks
          .filter((c) => c.st !== 'CUMPLE')
          .map((c) => c.lab)
          .join('; ') || 'Ninguno',
      ),
    ],
  );
}

/** Los 12 capítulos con su contenido, filtrado el «incluido» desde st.inf.secs.rci. */
export function capitulosRci(st: RciState, R: RciResult, plans: PlanItem[]): CapituloRci[] {
  const E = R.edif;
  const b = R.bomba;
  const sel = seleccionRci(st);
  const cap = (id: string, tables: MemoriaTable[]): CapituloRci => {
    const def = INF_SECS.find((x) => x.id === id)!;
    return { id, titulo: def.titulo, incluido: sel[id] !== false, tables };
  };
  const tablaVerif: MemoriaTable = tabla(
    'Verificaciones del motor',
    ['Verificación', 'Estado', 'Valor', 'Norma'],
    R.checks.map((c) => [c.lab, c.st, c.val, c.nor]),
  );
  const K = sismoConteo(E, st.pisos.rows, st.sp, st.local, st.redes);
  const cant = calcularCantidadesRci(st, R, plans);
  return [
    cap('norm', [
      tabla(
        'Normativa y datos del proyecto',
        ['Dato', 'Valor'],
        [
          fila('Proyecto', st.meta.proyecto || '—'),
          fila('País / ciudad', `${st.meta.pais || '—'} · ${st.meta.ciudad || '—'}`),
          fila('Código local', st.local.codLocal || '—'),
          fila('Ocupación local', st.local.ocupLocal || '—'),
          fila('Rociadores exigidos', valorPaisEfectivo(st, 'exigeRoc')),
          fila('Montantes exigidos', valorPaisEfectivo(st, 'exigeSP')),
          fila('Diseño sísmico', valorPaisEfectivo(st, 'reqSismo')),
          fila('Norma sísmica', st.local.normSis || '—'),
          fila('Zona sísmica', st.local.zonaSis || 'Auto'),
          fila('Cp sísmico', st.local.cp || '0,50'),
          fila('Norma eléctrica', st.local.normElec || '—'),
        ],
      ),
    ]),
    cap('crit', [
      tabla(
        'Criterios de diseño NFPA 13',
        ['Criterio', 'Valor'],
        [
          fila('Riesgo', st.clas.riesgo || '—'),
          fila('Sistema', st.clas.sistema || 'Húmedo'),
          fila('K del rociador (gpm/psi½)', f2(R.roc.K)),
          fila('Presión mínima del rociador (psi)', f2(R.roc.Pmin)),
          fila('Cobertura S × L (m)', `${f2(R.roc.S)} × ${f2(R.roc.L)}`),
          fila('Distancia máxima a muro (m)', f2(R.roc.Dmuro)),
          fila('Área de diseño (ft²)', f2(R.roc.Adis)),
          fila('Rociadores en el área (Nreq)', f2(R.roc.Nreq)),
          fila('Ramales en cálculo', f2(R.roc.Nramales)),
          fila('Caudal teórico del área (gpm)', f2(R.roc.Qteo)),
          fila('Presión del rociador más remoto (psi)', f2(R.roc.Prem)),
        ],
      ),
    ]),
    cap('hid', [
      tabla(
        'Red por tipología',
        ['Tipología', 'Pisos', 'Derivación Q (gpm)', 'Derivación P (psi)', 'Estado'],
        E.groups.map((g) => {
          const t = E.typ[g.id];
          return [
            g.tipo || g.id,
            g.pisos.map((i) => st.pisos.rows[i]?.nombre || `P${i + 1}`).join(', '),
            t?.Q !== null && t?.Q !== undefined ? f2(t.Q) : '—',
            t?.P !== null && t?.P !== undefined ? f2(t.P) : '—',
            t?.ok ? 'Calculada' : t?.pend ? 'Sin red' : 'Incompleta',
          ];
        }),
      ),
    ]),
    cap('mont', [
      tabla(
        'Montante y siamesa',
        ['Concepto', 'Valor'],
        [
          fila('Montante', `${st.mont.mat || '—'} DN ${E.dnM || '—'}`),
          fila('Caudal requerido en montantes (gpm)', f2(R.sp.Qreq)),
          fila('Presión requerida en la salida (psi)', f2(R.sp.Preq)),
          fila('Salidas activas', `${E.outs.length} piso(s)`),
          fila('Duración (min)', f2(R.sp.dur)),
          fila(
            'Brida de gabinetes',
            R.gab ? `${f2(R.gab.Qend)} gpm @ ${f2(R.gab.Pend)} psi` : 'No aplica',
          ),
          fila(
            'Siamesa (entradas)',
            R.sia ? `${f2(R.sia.Q)} gpm @ ${f2(R.sia.P)} psi` : 'No aplica',
          ),
        ],
      ),
    ]),
    cap('perf', [
      tabla(
        'Perfil de presiones por piso',
        [
          'Piso',
          'Tipología',
          'Elev. derivación',
          'Elev. salida',
          'Q (gpm)',
          'P requerida',
          'P disponible',
          'Holgura',
          'P estática',
          'VRP',
          'Ajuste VRP',
          'ΔP VRP',
          'V. reguladora',
          'Estado',
        ],
        E.pf.map((o) => [
          o.f.nombre,
          o.t?.g.tipo || o.tId || '—',
          o.zT !== null ? f2(o.zT) : '—',
          o.zS !== null ? f2(o.zS) : '—',
          o.Q !== undefined ? f2(o.Q) : '—',
          o.Preq !== undefined ? f2(o.Preq) : '—',
          o.disp !== undefined ? f2(o.disp) : '—',
          o.holg !== undefined ? f2(o.holg) : '—',
          o.Pst !== undefined ? f2(o.Pst) : '—',
          o.vrp ? 'Sí' : o.vrpFalta ? 'Falta' : 'No',
          o.vrpSet !== null && o.vrpSet !== undefined ? f2(o.vrpSet) : '—',
          o.vrpDp !== null && o.vrpDp !== undefined
            ? f2(o.vrpDp)
            : o.vrpPendiente
              ? 'Pendiente'
              : '—',
          o.reg ? 'Sí' : o.regFalta ? 'Falta' : 'No',
          o.okH === undefined ? '—' : o.okH ? 'CUMPLE' : 'NO CUMPLE',
        ]),
      ),
    ]),
    cap('bomba', [
      tabla(
        'Bomba, jockey y tanque',
        ['Concepto', 'Valor'],
        [
          fila('Q nominal (gpm)', f2(b.Qnom)),
          fila('P nominal (psi)', f2(b.Pnom)),
          fila('Churn (psi)', f2(b.Pchurn)),
          fila('Presión al 150 % (psi)', f2(b.P150)),
          fila('Motor comercial (HP)', f2(b.HPmot)),
          fila('NPSH disponible (m)', f2(b.NPSHd)),
          fila('Velocidad en succión al 150 % (m/s)', f2(b.Vsuc)),
          fila('Jockey: arranque / parada (psi)', `${f2(b.JkStart)} / ${f2(b.JkStop)}`),
          fila('Bomba principal: arranque (psi)', f2(b.PpStart)),
          fila('Tanque útil (m³)', f2(R.tanque.V)),
          fila('Tanque total (m³)', R.tanque.Vtotal === null ? 'Pendiente' : f2(R.tanque.Vtotal)),
        ],
      ),
    ]),
    cap('sis', [
      tabla(
        'Soportes sísmicos (indicativo)',
        ['Concepto', 'Valor'],
        !requiereSismo(st)
          ? [fila('Diseño sísmico', 'No aplica: el proyecto no lo requiere')]
          : [
              fila('Altura del montante (m)', f2(K?.hM)),
              fila('Montantes', f2(K?.nM)),
              fila('Penetraciones de losa', f2(K?.nPen)),
              fila('Riostras de cuatro vías', f2(K?.four)),
              fila('Acoples flexibles', f2(K?.acop)),
              fila('Riostras laterales del cuarto', f2(K?.latC)),
              fila(
                'Holgura por Ø (mm)',
                (K?.holg ?? []).map((h) => `${h.dn}: ${h.mm}`).join(' · ') || '—',
              ),
            ],
      ),
    ]),
    cap('ver', [tablaVerif]),
    cap(
      'cant',
      cant.tablas
        .filter((t) => t.rows.length)
        .map((t) => ({ ...t, title: `Cantidades · ${t.title}` })),
    ),
    cap('fich', [
      tabla(
        'Fichas de equipos',
        ['Equipo', 'Especificación', 'Unidad'],
        [
          [
            'Bomba principal',
            `${f2(b.Qnom)} gpm @ ${f2(b.Pnom)} psi · ${f2(b.HPmot)} HP · churn ${f2(b.Pchurn)} psi`,
            'un',
          ],
          ['Bomba jockey', `${f2(b.Qjockey)} gpm · ${f2(b.JkStart)}–${f2(b.JkStop)} psi`, 'un'],
          ['Tanque', `${f2(R.tanque.V)} m³ útiles · ${f2(R.tanque.dur)} min`, 'm³'],
          ...E.pf
            .filter((o) => o.vrp)
            .map((o): (string | number)[] => [
              'VRP de derivación',
              `${o.f.nombre} · Ø ${o.rows?.[0]?.dn || '—'} · ajuste ≈ ${o.vrpSet ?? '—'} psi · Leq ${o.vrpLeq ?? 'pendiente'} m`,
              'un',
            ]),
          ...E.pf
            .filter((o) => o.reg)
            .map((o): (string | number)[] => ['Reguladora de manguera', o.f.nombre, 'un']),
          ...(R.sia
            ? ([
                [
                  'Siamesa',
                  `${f2(R.sia.Q)} gpm @ ${f2(R.sia.P)} psi · ${R.sia.S.entradas ?? 2} entradas · ${R.sia.S.dn || '—'}`,
                  'un',
                ],
              ] as (string | number)[][])
            : []),
        ],
      ),
    ]),
    cap('prue', [
      tabla(
        'Pruebas y puesta en marcha',
        ['Prueba', 'Aplica', 'Estado'],
        [
          'Lavado de la red',
          'Sí',
          'No ejecutada en campo',
          'Prueba hidrostática',
          'Sí',
          'No ejecutada en campo',
          'Montantes y gabinetes',
          E.outs.length ? 'Sí' : 'No',
          'No ejecutada en campo',
          'Bomba principal',
          'Sí',
          'No ejecutada en campo',
          'Bomba jockey',
          'Sí',
          'No ejecutada en campo',
          'Drenaje principal',
          'Sí',
          'No ejecutada en campo',
          'Detector de flujo y alarma',
          'Sí',
          'No ejecutada en campo',
          'Válvulas reguladoras',
          E.pf.some((o) => o.reg) ? 'Sí' : 'No',
          'No ejecutada en campo',
          'Siamesa',
          R.sia ? 'Sí' : 'No',
          'No ejecutada en campo',
        ].map((x) => {
          const [prueba, aplica, estado] = Array.isArray(x) ? x : [x, '', ''];
          return [prueba, aplica, estado];
        }),
      ),
    ]),
    cap('firma', [
      tabla(
        'Firma y revisiones',
        ['Campo', 'Valor'],
        [
          fila('Diseñador', st.meta.disenador || '—'),
          fila('Matrícula profesional', st.inf.matricula || 'Editar en Informes'),
          fila('Revisión actual', st.meta.revision || '—'),
          ...(st.inf.revs || []).map((r, i) => {
            const x = (r || {}) as { rev?: unknown; fecha?: unknown; descripcion?: unknown };
            return fila(
              `Historial ${i + 1}`,
              `${String(x.rev ?? '')} · ${String(x.fecha ?? '')} · ${String(x.descripcion ?? '')}`,
            );
          }),
        ],
      ),
    ]),
  ];
}
