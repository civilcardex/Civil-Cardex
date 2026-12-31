/**
 * Cantidades de obra de la red contra incendio (RCI), replicando la organización del HTML de
 * referencia (función `cantidades`/`cantHtml`): SOLO tres tablas — tubería por material y
 * diámetro, accesorios (convencionales, especiales del catálogo y soportes/riostras
 * dibujados, todos en la MISMA tabla) y rociadores/válvulas/equipos. Un único cálculo puro
 * para la página, el CSV y la memoria de Informes.
 * Ej: el ejemplo suma el montante de 4″ y la bomba de 500 gpm @ 141 psi.
 */
import { RCI_MATERIAL_DEFECTO, canonicalRciPipeMaterial } from '../../lib/rci/tables.ts';
import { num, parseEsp } from '../../lib/rci/hydraulics.ts';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
import { numMontantesDibujados } from '../../lib/rci/building.ts';
import type { RciResult, RciState } from '../../lib/rci/types.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { computeAccesoriosTableLarga } from '../accessoriesTable/index.ts';
import type { MemoriaTable } from '../reportExportShared.ts';
import { diamPulgFromLabel } from '../diamInchesFromLabel.ts';
import { fracAscii } from '../formatUtils.ts';
import { colgConteo } from './seismicRows.ts';
import { leerDocDePlan } from '../readPlanDrawing.ts';
import { pisoLbl } from '../../constants';

/** Nombres de los accesorios estándar, iguales a FITN del HTML de referencia. */
export const FIT_NOMBRE: Record<string, string> = {
  c45: 'Codo 45°',
  c90: 'Codo 90° estándar',
  clr: 'Codo 90° radio largo',
  tee: 'Tee o cruz con giro de 90°',
  mar: 'Válvula de mariposa',
  comp: 'Válvula de compuerta',
  ret: 'Válvula de retención (cheque)',
};
const ORDEN_FIT = ['c45', 'c90', 'clr', 'tee', 'mar', 'comp', 'ret'];

/** Una fila de la tabla de accesorios (con su origen para el CSV). */
export interface FilaAccesorio {
  nombre: string;
  dn: string;
  n: number;
  /** 'FIT' | 'ESP' | 'SOPORTE' | 'INDICATIVO' */
  origen: 'FIT' | 'ESP' | 'SOPORTE' | 'INDICATIVO';
  cod?: string;
}

/** Resultado del consolidado: las tres tablas del HTML y el CSV ya armado. */
export interface CantidadesRci {
  tuberias: MemoriaTable;
  /** Suma de longitudes físicas de tubería (m). */
  totalTuberia: number;
  accesorios: MemoriaTable;
  equipos: MemoriaTable;
  /** Las tres tablas en orden para la memoria de cálculo. */
  tablas: MemoriaTable[];
  csv: string;
}

const esSoporte = (nombre: string): boolean => /^(Colgante|Soporte sísmico|Riostra)/i.test(nombre);

interface ElGabineteDoc {
  id?: string;
  code?: string;
  net?: string;
  tipo?: string;
  pisoBase?: string;
  isFantasma?: boolean;
}

/** Gabinetes RCI DIBUJADOS en un plano (elementos `gabinete` reales de ese piso, sin proyecciones
 *  de vecinos). Ej: el plano con GAB1 real + su proyección en otro piso cuenta 1 aquí. */
const contarGabinetesDibujados = (planId: string, planes: PlanItem[]): number => {
  if (!planId) return 0;
  const doc = leerDocDePlan<{ bajantes?: ElGabineteDoc[]; ramales?: ElGabineteDoc[] }>(planId);
  if (!doc) return 0;
  const plan = planes.find((p) => String(p.id) === String(planId));
  const nivel = plan?.nivel != null ? Number(plan.nivel) : NaN;
  const etiqueta = Number.isFinite(nivel) ? pisoLbl(nivel) : '';
  const vistos = new Set<string>();
  let n = 0;
  const cuenta = (el: ElGabineteDoc): void => {
    if (!el || el.tipo !== 'gabinete' || el.net !== 'rci' || el.isFantasma) return;
    if (etiqueta && el.pisoBase && el.pisoBase !== etiqueta) return;
    const k = String(el.id || el.code || '');
    if (k) {
      if (vistos.has(k)) return;
      vistos.add(k);
    }
    n++;
  };
  (doc.bajantes || []).forEach(cuenta);
  (doc.ramales || []).forEach(cuenta);
  return n;
};

/** Celda CSV con comillas si hace falta; pulgadas legibles (″ → "). */
const celdaCsv = (v: string | number): string => {
  let s = fracAscii(String(v ?? ''));
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Número CSV con coma decimal y hasta 2 decimales, como `n` del HTML. */
const nCsv = (v: number): string => String(Math.round(v * 100) / 100).replace('.', ',');

/**
 * Consolida las cantidades de obra de RCI.
 * @param st - estado RCI (catálogo de especiales, montante, cuarto, siamesa, succión).
 * @param R - resultado del motor (una red por tipología, gabinetes, bomba, tanque).
 * @param plans - planos del proyecto para contar los soportes/riostras dibujados.
 * @returns tuberías, accesorios, equipos, las tres tablas y el CSV.
 */
export function calcularCantidadesRci(
  st: RciState,
  R: RciResult,
  plans: PlanItem[],
): CantidadesRci {
  const E = R.edif;

  /* ---------- A. Tubería por material y diámetro (longitud física) ---------- */
  const tub = new Map<string, { mat: string; dn: string; L: number; usos: Set<string> }>();
  const addT = (mat: unknown, dn: unknown, L: unknown, n = 1, uso = ''): void => {
    const l = (num(L) || 0) * n;
    const d = String(dn ?? '').trim();
    if (!(l > 0) || !d || d === 'auto') return;
    const m = canonicalRciPipeMaterial(String(mat || '')) || RCI_MATERIAL_DEFECTO;
    const k = `${m}|${d}`;
    const x = tub.get(k) || { mat: m, dn: d, L: 0, usos: new Set<string>() };
    x.L += l;
    if (uso) x.usos.add(uso);
    tub.set(k, x);
  };

  /* ---------- B. Accesorios: estándar y especiales del catálogo (por fila del motor) ---------- */
  const acc = new Map<string, number>(); // `${codFIT}|${dn}` → n
  const esp = new Map<string, { n: number; dn: Set<string> }>(); // código → n y Ø usados
  const addF = (r: Partial<Record<string, unknown>>, dn: string, n = 1): void => {
    for (const f of ORDEN_FIT) {
      const q = (num(r[f]) || 0) * n;
      if (q > 0 && dn && dn !== 'auto') {
        const k = `${f}|${dn}`;
        acc.set(k, (acc.get(k) || 0) + q);
      }
    }
    for (const z of parseEsp(r.esp || '')) {
      const cod = String(z.cod || '')
        .trim()
        .toUpperCase();
      if (!cod) continue;
      const e = esp.get(cod) || { n: 0, dn: new Set<string>() };
      e.n += (z.n || 1) * n;
      if (dn && dn !== 'auto') e.dn.add(dn);
      esp.set(cod, e);
    }
  };

  let roc = 0;
  let vcp = 0;
  const rocBy: Record<string, number> = {};
  for (const t of Object.values(E.typ)) {
    if (!t.rd) continue;
    const red = st.redes?.[String(t.g.planta || '')] || {};
    const implicit = (t.g as { implicit?: boolean }).implicit;
    const nF = implicit ? 1 : t.g.pisos.length || 1;
    for (const x of t.rd.rams) {
      const dn = (x.res ? x.res.dn : x.r.dn) || '';
      const mat = (x.rEff || x.r).mat || red.mat;
      addT(mat, dn, x.r.Lr, nF, 'Ramales');
      addF(x.r as Partial<Record<string, unknown>>, dn, nF);
      const nr = (x.dib ?? x.fl ?? 0) * nF;
      const tp = x.r.troc || 'Colgante';
      roc += nr;
      rocBy[tp] = (rocBy[tp] || 0) + nr;
    }
    for (const y of t.rd.tramos) {
      const dn =
        (y.res && y.res.rows[0] ? (y.res.rows[0] as { dnUsed?: string }).dnUsed : y.t.dn) || '';
      addT(y.t.mat, dn, y.t.L, nF, 'Tramos');
      addF(y.t as Partial<Record<string, unknown>>, dn, nF);
    }
    vcp += nF;
  }

  /* Montante: desde la base hasta la salida/derivación más alta × número de montantes. */
  const zs = E.pf
    .filter((o) => o.zT !== null)
    .map((o) => o.zT as number)
    .concat(E.outs.map((o) => o.zS as number));
  const hM = zs.length ? Math.max(...zs) - E.zBase : 0;
  const nM = Math.max(1, numMontantesDibujados(st));
  addT(E.M.mat, E.dnM, hM, nM, 'Montante');
  const nDer = E.pf.filter((o) => o.t).length;
  if (nDer && E.dnM && E.dnM !== 'auto') {
    const k = `tee|${E.dnM}`;
    acc.set(k, (acc.get(k) || 0) + nDer * nM);
  }
  for (const r of E.cuarto || []) {
    const dn = r.dn === 'auto' ? E.dnM : (r.dn as string);
    addT(r.mat, dn, r.L, 1, 'Cuarto de bombas');
    addF(r as Partial<Record<string, unknown>>, dn);
  }
  {
    const b = st.bomba;
    addT(b.matSuc, b.dnSuc, b.lSuc, 1, 'Succión');
    addF({ c90: b.c90, tee: b.tee, comp: b.comp, ret: b.chq }, String(b.dnSuc || ''));
  }
  if (R.sia) {
    const S = R.sia.S;
    const nSia = num(S.n) || 1;
    addT(S.mat, S.dn, S.L, nSia, 'Siamesa');
    addF({ c90: S.c90, tee: S.tee, ret: S.chq }, String(S.dn || ''), nSia);
  }

  const filasTub = [...tub.values()]
    .sort(
      (a, b) =>
        a.mat.localeCompare(b.mat) ||
        (diamPulgFromLabel(a.dn) || 0) - (diamPulgFromLabel(b.dn) || 0),
    )
    .map((x) => [x.mat, x.dn, Math.round(x.L * 100) / 100, [...x.usos].join(', ')]);
  const totalTuberia = [...tub.values()].reduce((s, x) => s + x.L, 0);
  const tuberias: MemoriaTable = {
    title: 'Tubería por material y diámetro',
    headers: ['Material', 'Ø', 'Longitud (m)', 'Usos'],
    rows: filasTub,
  };

  /* ---------- Accesorios: convencionales + especiales + soportes/riostras en UNA tabla ---------- */
  const filasAcc: FilaAccesorio[] = [];
  for (const [k, n] of acc) {
    const [f, dn] = k.split('|');
    filasAcc.push({ nombre: FIT_NOMBRE[f] || f, dn, n, origen: 'FIT', cod: f });
  }
  const catEsp = st.esp || [];
  for (const [cod, dato] of esp) {
    const e = catEsp.find(
      (x) =>
        String(x.cod || '')
          .trim()
          .toUpperCase() === cod,
    );
    const dn = [...dato.dn].join(' / ') || '-';
    filasAcc.push({
      nombre: e?.nombre ? `${e.nombre} (${cod})` : cod,
      dn,
      n: dato.n,
      origen: 'ESP',
      cod,
    });
  }
  /* Soportes y riostras DIBUJADOS (no viajan en la fila de tubería del motor): se leen de la
   * matriz de accesorios del dibujo y se funden en la MISMA tabla, sin discriminarlos como
   * especiales. */
  const matriz = computeAccesoriosTableLarga('rci', [], plans || [], { R, estado: st });
  for (const r of matriz?.rows ?? []) {
    const nombre = String(r[1] ?? '');
    const cant = Number(r[2] || 0);
    if (!esSoporte(nombre) || !(cant > 0)) continue;
    filasAcc.push({
      nombre,
      dn: String(r[0] ?? '-'),
      n: cant,
      origen: 'SOPORTE',
    });
  }
  /* Estimación indicativa de colgantes (como el HTML) solo si no hay soportes dibujados: así
   * nunca se suman la cantidad dibujada y la estimada. */
  const haySoportesDibujados = filasAcc.some((x) => x.origen === 'SOPORTE');
  const CG = colgConteo(E, st.pisos.rows, st.sp, st.redes);
  if (!haySoportesDibujados && CG && CG.tot > 0) {
    filasAcc.push({
      nombre: 'Soportes colgantes (indicativo)',
      dn: '-',
      n: CG.tot,
      origen: 'INDICATIVO',
    });
  }
  /* Orden: estándar por tipo FIT y Ø; luego especiales; luego soportes/indicativo. */
  const pesoOrigen: Record<FilaAccesorio['origen'], number> = {
    FIT: 0,
    ESP: 1,
    SOPORTE: 2,
    INDICATIVO: 3,
  };
  filasAcc.sort(
    (a, b) =>
      pesoOrigen[a.origen] - pesoOrigen[b.origen] ||
      (a.origen === 'FIT'
        ? ORDEN_FIT.indexOf(a.cod || '') - ORDEN_FIT.indexOf(b.cod || '') ||
          (diamPulgFromLabel(a.dn) || 0) - (diamPulgFromLabel(b.dn) || 0)
        : a.nombre.localeCompare(b.nombre) ||
          (diamPulgFromLabel(a.dn) || 0) - (diamPulgFromLabel(b.dn) || 0)),
  );
  const accesorios: MemoriaTable = {
    title: 'Accesorios',
    headers: ['Accesorio', 'Ø', 'Cantidad'],
    rows: filasAcc.map((x) => [x.nombre, x.dn, x.n]),
  };

  /* ---------- C. Rociadores, válvulas y equipos (mismo orden del HTML) ---------- */
  const outs = E.outs;
  /* Salidas de manguera/gabinetes: primero lo DIBUJADO por piso (elementos `gabinete` del plano);
   * sin gabinetes dibujados en ese piso, la salida digitada × montantes (regla anterior). */
  let g25 = 0;
  let g15 = 0;
  for (const o of outs) {
    const dibujados = contarGabinetesDibujados(o.f.planId ?? '', plans);
    const es25 = String(o.f.salida).includes('2½');
    const es15 = String(o.f.salida).includes('1½');
    const n = dibujados > 0 ? dibujados : nM;
    if (es25) g25 += n;
    if (es15) g15 += n;
  }
  const bo = R.bomba;
  const eq: (string | number)[][] = [];
  if (Object.keys(rocBy).length) {
    for (const [tp, n] of Object.entries(rocBy)) {
      eq.push([`Rociadores ${tp.toLowerCase()} (dibujados)`, n, 'un', `K = ${fmtEs(R.roc.K, 1)}`]);
    }
  } else {
    eq.push(['Rociadores (dibujados)', roc, 'un', `K = ${fmtEs(R.roc.K, 1)}`]);
  }
  eq.push([
    'Válvulas de control de piso (VCP) con detector de flujo',
    vcp,
    'un',
    'Una por piso con rociadores',
  ]);
  if (R.sp.activo) {
    eq.push(['Válvulas de manguera de 2½"', g25, 'un', 'Salidas del montante']);
    eq.push(['Gabinetes con manguera de 1½"', g15, 'un', 'Salidas del montante']);
  }
  eq.push([
    'Válvulas reductoras de presión (VRP)',
    E.pf.filter((o) => o.vrp).length,
    'un',
    E.pf
      .filter((o) => o.vrp)
      .map((o) => o.f.nombre)
      .join(', ') || 'No se requieren',
  ]);
  eq.push([
    'Válvulas reguladoras en salidas de manguera',
    E.pf.filter((o) => o.reg).length * nM,
    'un',
    E.pf
      .filter((o) => o.reg)
      .map((o) => o.f.nombre)
      .join(', ') || 'No se requieren',
  ]);
  if (R.sia)
    eq.push([
      'Siamesas',
      num(R.sia.S.n) || 1,
      'un',
      `${num(R.sia.S.entradas) || 2} entradas de ${R.sia.S.dn || '2"'}`,
    ]);
  eq.push([
    'Bomba principal',
    1,
    'un',
    `${fmtEs(bo.Qnom, 0)} gpm @ ${fmtEs(bo.Pnom, 0)} psi, motor ${fmtEs(bo.HPmot, 1)} HP`,
  ]);
  eq.push(['Bomba jockey', 1, 'un', `${fmtEs(bo.Qjockey, 1)} gpm`]);
  eq.push(['Tanque de almacenamiento', fmtEs(R.tanque.V, 1), 'm³', 'Volumen útil']);

  const equipos: MemoriaTable = {
    title: 'Rociadores, válvulas y equipos',
    headers: ['Elemento', 'Cant.', 'Unid.', 'Nota'],
    rows: eq,
  };

  /* ---------- CSV replicando cantCSV del HTML ---------- */
  const csvRows: string[] = ['Grupo;Elemento;Diámetro;Cantidad;Unidad;Nota'];
  for (const x of tub.values())
    csvRows.push(
      [
        'Tubería',
        celdaCsv(x.mat),
        celdaCsv(x.dn),
        nCsv(x.L),
        'm',
        celdaCsv([...x.usos].join(', ')),
      ].join(';'),
    );
  for (const f of filasAcc) {
    const grupo =
      f.origen === 'FIT'
        ? 'Accesorio'
        : f.origen === 'ESP'
          ? 'Accesorio especial'
          : f.origen === 'SOPORTE'
            ? 'Soporte'
            : 'Soporte (estimado)';
    csvRows.push(
      [
        grupo,
        celdaCsv(f.nombre),
        celdaCsv(f.dn),
        nCsv(f.n),
        'un',
        celdaCsv(
          f.origen === 'ESP'
            ? f.cod || ''
            : f.origen === 'SOPORTE'
              ? 'Dibujado'
              : f.origen === 'INDICATIVO'
                ? 'Estimado'
                : '',
        ),
      ].join(';'),
    );
  }
  for (const [a, c, u, d] of eq)
    csvRows.push(['Equipo', celdaCsv(a), '', nCsv(Number(c)), u, celdaCsv(d)].join(';'));

  const tablas = [tuberias, accesorios, equipos];
  return {
    tuberias,
    totalTuberia,
    accesorios,
    equipos,
    tablas,
    csv: csvRows.join('\r\n'),
  };
}
