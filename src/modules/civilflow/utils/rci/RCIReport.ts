/**
 * Bloque RCI (Red Contra Incendio) para la memoria de cálculo del Informe: corre el motor
 * sobre el estado guardado y lo aplana a una tabla compacta de 2 columnas (Concepto/Valor) —
 * misma forma en que gas agrega su tabla y ep la suya.
 */
import { clasificar, compute, num } from '../../lib/rci/index.ts';
import type { DibujoPiso } from '../../lib/rci/index.ts';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
import type {
  PisoRow,
  RciState,
  Verificacion,
  ZonaAlmacenamientoRci,
} from '../../lib/rci/types.ts';
import {
  evaluarZona,
  normalizarZonaAlmacenamiento,
  pisoDeZona,
} from '../../lib/rci/storageZones.ts';
import { devError } from '../../../../utils/devError.ts';
import type { MemoriaTable } from '../exportReportFinal.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { capitulosRci, resumenRci, type CapituloRci } from './rciReportChapters.ts';

/** Lo que el Informe consume del bloque RCI: las tablas de la memoria (resumen compacto +
 *  zonas de almacenamiento por piso), el resumen ejecutivo, los 12 capítulos seleccionables
 *  y los fallos (labs de las verificaciones NO CUMPLE) para los chips del resumen. */
export interface RciInforme {
  tabla: MemoriaTable;
  /** Tabla HORIZONTAL de zonas por piso; null si no hay pisos con almacenamiento ni fichas. */
  tablaZonas: MemoriaTable | null;
  fallos: string[];
  /** Resumen ejecutivo (proyecto, demandas, bomba, reserva, estados). */
  resumen: MemoriaTable;
  /** Los 12 capítulos con su contenido y si el usuario los incluye (st.inf.secs.rci). */
  capitulos: CapituloRci[];
  /** Datos editables del bloque de firma (matrícula e historial persistidos en st.inf). */
  firma: { matricula: string; revs: unknown[] };
  /** Incidencias completas (NO CUMPLE / REVISAR / PENDIENTE) con su norma, guía y destino,
   *  para el modal de detalle por red. `fallos` sigue siendo solo NO CUMPLE (candado). */
  incidencias: Verificacion[];
}

/** Num con 2 decimales o '—' cuando el dato no llegó (0 legítimo se muestra como 0,00). */
const f2 = (n: number | null | undefined): string => fmtEs(n);

/** Entero o '—'. Ej: gpm de la bomba cuando el estado aún no cierra la hidráulica. */
const f0 = (n: number | null | undefined): string =>
  typeof n === 'number' && isFinite(n) ? String(Math.round(n)) : '—';

/** Encabezados de la tabla horizontal de zonas (una fila por ficha). */
const ZONAS_HEADERS = [
  'Piso',
  'Zona',
  'Tipo',
  'Mercancía',
  'Disposición',
  'Estiba',
  'Arrume (m)',
  'Techo (m)',
  'Estado',
];

/** Fila de la tabla de zonas: datos de la ficha + estado de evaluarZona (fuente única).
 *  Ej: ['P1', 'Archivo', 'Misceláneo', 'Clase I', …, '3.5', '5', 'Datos completos…']. */
function filaZona(
  piso: string,
  z: ZonaAlmacenamientoRci,
  fila: PisoRow | undefined,
): (string | number)[] {
  const r = evaluarZona(z, fila);
  return [
    piso,
    z.nombre || '—',
    z.tipo || '—',
    z.mercancia || '—',
    z.disposicion || '—',
    z.estiba || '—',
    r.arrume !== null ? String(r.arrume) : '—',
    r.techo !== null ? String(r.techo) : '—',
    r.estado,
  ];
}

/** Tabla horizontal de zonas de almacenamiento por piso (o null si no hay nada que mostrar):
 *  una fila por ficha; pisos con almacenamiento «Sí» sin fichas salen «Sin zonas» y las fichas
 *  huérfanas al final. Ej: 3 pisos con almacenamiento y 2 fichas → 5 filas. */
function tablaZonasDe(st: RciState): MemoriaTable | null {
  const zonas = (st.clas.zonasAlmacenamiento ?? []).map(normalizarZonaAlmacenamiento);
  // Fichas pendientes por clave de piso: el primer piso que reclama una clave se queda con
  // ellas (claves repetidas no duplican fichas).
  const pendientes = new Map<string, ZonaAlmacenamientoRci[]>();
  for (const z of zonas) {
    const lista = pendientes.get(z.piso) ?? [];
    lista.push(z);
    pendientes.set(z.piso, lista);
  }

  const filas: (string | number)[][] = [];
  st.pisos.rows.forEach((fila, i) => {
    const nombre = fila.nombre || `P${i + 1}`;
    const clave = pisoDeZona(fila);
    const propias = pendientes.get(clave) ?? [];
    pendientes.delete(clave);
    if (fila.almacen !== 'Sí' && propias.length === 0) return;
    if (propias.length === 0) {
      filas.push([nombre, 'Sin zonas', '—', '—', '—', '—', '—', '—', '—']);
      return;
    }
    for (const z of propias) filas.push(filaZona(nombre, z, fila));
  });
  for (const restantes of pendientes.values()) {
    for (const z of restantes) filas.push(filaZona('Huérfana', z, undefined));
  }

  return filas.length
    ? { title: 'Zonas de almacenamiento por piso', headers: ZONAS_HEADERS, rows: filas }
    : null;
}

/**
 * Corre compute() sobre el estado guardado y arma el bloque compacto. `dibujos` = geometría de
 * los pisos que evalúa el diseño (misma construcción, dibujoPiso.dibujoDeDoc): sin ella las
 * verificaciones de dibujo no se pueden declarar y la memoria no debe silenciar sus fallos.
 * null = el estado no alcanzó a calcular (datos incompletos) — el informe lo trata como
 * 'Sin calcular', jamás crashea la pestaña por un blob viejo.
 */
export function construirInformeRci(
  st: RciState,
  plans: PlanItem[] = [],
  dibujos?: DibujoPiso[],
): RciInforme | null {
  try {
    const R = compute(st, clasificar(st), dibujos);
    const E = R.edif;
    const filas: (string | number)[][] = [
      ['Proyecto', st.meta.proyecto || '—'],
      ['Normativa', st.local.codLocal || '—'],
      ['Riesgo / sistema', `${st.clas.riesgo || '—'} · ${st.clas.sistema || '—'}`],
    ];
    // Resumen por tipología: área de diseño (ft², NFPA 13) + N de rociadores + punto de
    // operación en la derivación. Los pisos salen por ÍNDICE (g.pisos) → nombre; un índice
    // que ya no existe en rows (estado viejo) muestra '—', jamás un nombre inventado.
    for (const g of E.groups) {
      const pisos = g.pisos
        .map((i) => (st.pisos.rows[i] ? st.pisos.rows[i].nombre || `P${i + 1}` : '—'))
        .join(', ');
      const tip = E.typ[g.id];
      const deriv =
        tip && typeof tip.P === 'number' && typeof tip.Q === 'number'
          ? `${f0(tip.Q)} gpm @ ${f2(tip.P)} psi`
          : 'pendiente';
      /* v1.7.80: rociadores por tipo del ramal (no cambia el cálculo). */
      const porTipo = new Map<string, number>();
      for (const x of tip?.rd?.rams || []) {
        const tp = x.r.troc || 'Colgante';
        porTipo.set(tp, (porTipo.get(tp) || 0) + (x.dib ?? x.fl ?? 0));
      }
      const tiposTxt = porTipo.size
        ? [...porTipo.entries()].map(([tp, n]) => `${n} ${tp.toLowerCase()}`).join(' + ')
        : `${f0(g.roc.Nreq)} rociadores`;
      filas.push([
        `Tipología ${g.tipo || g.id}${g.variante ? ' (variante)' : ''} (${pisos || 'sin pisos'})`,
        `Área ${f2(g.roc.Adis)} ft² · ${tiposTxt} · Derivación ${deriv}`,
      ]);
      if ((g.sistema || st.clas.sistema) === 'Seco') {
        filas.push([
          `Sistema seco (${g.tipo || g.id})`,
          'Se calcula la demanda hidráulica de la red. El tiempo de llegada del agua, el volumen de la red, la válvula de tubería seca, el compresor y el drenaje se diseñan aparte (NFPA 13).',
        ]);
      }
    }
    const sia = R.sia;
    filas.push(
      ['Montante', `${st.mont.mat || '—'} DN ${E.dnM || st.mont.dn || '—'}`],
      [
        'Siamesa',
        sia ? `${f0(num(st.sia.entradas))} entradas · ${f0(sia.Q)} gpm @ ${f2(sia.P)} psi` : '—',
      ],
      [
        'Bomba',
        `${f0(R.bomba.Qnom)} gpm @ ${f2(R.bomba.Pnom)} psi · Motor ${f0(R.bomba.HPmot)} HP`,
      ],
      ['Reserva contra incendio', `${f2(R.tanque.Vincendio)} m³`],
      [
        'Tanque (volumen útil total)',
        R.tanque.Vtotal === null ? 'Pendiente' : `${f2(R.tanque.Vtotal)} m³`,
      ],
      ['Verificaciones', `${f0(R.count['CUMPLE'] ?? 0)} de ${f0(R.checks.length)} CUMPLE`],
    );
    return {
      tabla: { title: 'Red contra incendio (RCI)', headers: ['Concepto', 'Valor'], rows: filas },
      tablaZonas: tablaZonasDe(st),
      fallos: R.checks.filter((c) => c.st === 'NO CUMPLE').map((c) => c.lab),
      resumen: resumenRci(st, R),
      capitulos: capitulosRci(st, R, plans),
      firma: { matricula: st.inf.matricula || '', revs: st.inf.revs || [] },
      incidencias: R.checks.filter((c) => c.st !== 'CUMPLE'),
    };
  } catch (e) {
    devError('construirInformeRci: el estado RCI guardado no se pudo calcular:', e);
    return null;
  }
}
