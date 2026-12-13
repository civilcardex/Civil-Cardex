/** Filas de nudos y su detalle nudo a nudo de la RCI (Red Contra Incendio): relaciona la fila
 *  de un nudo con su desglose. Ej: al elegir el segundo nudo se muestran los tramos conectados
 *  a ese punto. */

import { num } from '../../lib/rci/hydraulics.ts';
import type { Inflow, RedResult, TuberiaRow } from '../../lib/rci/types.ts';

/* Copia local de txt (RCIRowsModel2.ts): importarla desde el origen crearía un circular
 * origen↔este módulo a través de la re-exportación. */
const txt = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/* ============================ 2. Nudos (equilibrio) ============================ */

/** Un aporte que llega a un nudo: su nombre visible, caudal, presión y caudal ya equilibrado.
 *  Q (Caudal)/P en null = ramal conectado en el dibujo pero sin flujo calculado (sin rociadores activos
 *  o con datos incompletos): se lista para que la conexión se vea, sin valores. */
interface AporteNudo {
  nombre: string;
  esRamal: boolean;
  /** Caudal propio del aporte (gpm). */
  Q: number | null;
  /** Presión que exige en el nudo (psi). */
  P: number | null;
  /** Caudal al elevarlo a la presión que gobierna el nudo, Q = K·√P (gpm). */
  Qb: number | null;
}

/** Una fila de la tabla de equilibrio de nudos. */
interface FilaNudo {
  nudo: string;
  /** true en la derivación del montante (la raíz de la red). */
  esRaiz: boolean;
  alimenta: AporteNudo[];
  /** Nombre del aporte que gobierna (la mayor presión requerida). */
  gobierna: string;
  /** Presión requerida en el nudo (psi): la del equilibrio global o, sin resolver, la mayor
   *  entre sus aportes; null solo sin aportes. */
  Preq: number | null;
  /** Qtotal con los aportes equilibrados (gpm); mismo criterio local que Preq. */
  Qtotal: number | null;
  /** Presión tras el equilibrio global hacia el rociador más remoto (psi); null sin resolver. */
  Pequilibrada: number | null;
  /** Nudo hacia el que descarga ("Montante" en la raíz). */
  seAlimentaDe: string;
}

/** Nombre visible de un aporte: "R2" para un ramal, "T1 (A → B)" para un tramo. */
const nombreAporte = (f: Inflow): string => {
  if (f.tipo === 'ramal') return f.x.nombre;
  if (f.y.ramal) return f.y.ramal.nombre;
  const nom = f.y.t && f.y.t.nombre ? String(f.y.t.nombre) : `T${f.y.i + 1}`;
  return `${nom} (${f.y.de} → ${f.y.a})`;
};

/* Los nudos NO resueltos también salen con su equilibrio local ('—' solo donde no hubo cálculo ni
 * aportes). Solo salen los nudos DEFINIDOS por el usuario con nombre propio (`def:true`); la fila
 * se titula con ese nombre propio. Registros sin marcas `def` muestran todo como antes. */
/**
 * Tabla de equilibrio de nudos de la red: nudo, aportes equilibrados, quién gobierna y presiones
 * requeridas. Ej: en el ejemplo el nudo A gobierna R1 con 20.29 psi y R2 se equilibra a 56.51 gpm.
 */
export function filasNudos(
  red: RedResult,
  nodosRed?: Record<string, { z?: unknown; def?: unknown; nombre?: unknown }> | null,
): FilaNudo[] {
  const registro = nodosRed || {};
  const hayDefinidos = Object.values(registro).some((v) => !!v && 'def' in v);
  /** Nombre VISIBLE de una clave de nudo: su nombre propio si está definido; null si el
   *  registro marca definidos y esta clave no lo está (no se muestra). */
  const nombreVisibleDe = (clave: string): string | null => {
    if (!hayDefinidos) return clave;
    const reg = registro[clave];
    if (!reg || reg.def !== true) return null;
    return typeof reg.nombre === 'string' && reg.nombre ? reg.nombre : clave;
  };
  const destinoDe = (claveA: string): string => {
    const vis = nombreVisibleDe(claveA);
    if (vis) return vis;
    return claveA === red.root ? 'Montante' : '—';
  };
  /* Ramales conectados a este nudo que NO entraron como aporte del solver (sin rociadores
   * con flujo — sembrados NF sin activar — o con cálculo inválido): se listan sin valores
   * para que la conexión dibujada se vea en la tabla (orig. usuario: «todos conectados
   * pero la tabla vacía»). No gobiernan ni suman: el equilibrio local sale solo de los
   * aportes con flujo. */
  const aportesSinFlujo = (clave: string, yaPresentes: ReadonlySet<string>): AporteNudo[] => {
    const out: AporteNudo[] = [];
    for (const x of red.rams ?? []) {
      if (String(x.r.con || '').trim() !== clave) continue;
      if (yaPresentes.has(x.nombre)) continue;
      out.push({ nombre: x.nombre, esRamal: true, Q: null, P: null, Qb: null });
    }
    return out;
  };
  const resuelto = new Map<string, boolean>();
  const clavesVistas = new Set<string>();
  const todos = Object.values(red.nodes);
  todos.sort(
    (a, b) =>
      (a.nombre === red.root ? 1 : 0) - (b.nombre === red.root ? 1 : 0) ||
      Number(b.solved ?? false) - Number(a.solved ?? false) ||
      String(a.nombre).localeCompare(String(b.nombre), 'es', { numeric: true }),
  );
  const filas: FilaNudo[] = [];
  for (const n of todos) {
    const visible = nombreVisibleDe(n.nombre);
    if (!visible) continue;
    const alimenta: AporteNudo[] = [];
    for (const f of n.inflows) {
      alimenta.push({
        nombre: nombreAporte(f),
        esRamal: f.tipo === 'ramal' || !!f.y.ramal,
        Q: f.Q,
        P: f.P,
        Qb: f.Qb ?? null,
      });
    }
    alimenta.push(
      ...aportesSinFlujo(n.nombre, new Set(alimenta.filter((a) => a.esRamal).map((a) => a.nombre))),
    );
    /* Sin resolver global (sin camino a la derivación) pero CON aportes: se muestra el
     * equilibrio LOCAL del nudo (gobierna la mayor P entre sus aportes y los demás se
     * equilibran a ella, Qb = Q·√(Pmax/P)) — es lo que el nudo exige a sus ramales aunque
     * la red no cierre hasta el montante. Sin aportes queda '—'/null como antes. */
    const govLocal =
      n.gov ?? (n.inflows.length ? n.inflows.reduce((a, f) => (f.P > a.P ? f : a)) : null);
    const pLocal = govLocal ? govLocal.P : null;
    const qLocal =
      pLocal !== null && pLocal > 0
        ? n.inflows.reduce((s, f) => s + (f.P > 0 ? f.Q * Math.sqrt(pLocal / f.P) : f.Q), 0)
        : null;
    /* Todas las salidas del nudo (un nudo puede ramificar): con una sola el texto es el
     * de siempre («B»); el fallback a `out` cubre nodos sin `outs` (mocks/legado). */
    const salidas = n.outs?.length ? n.outs : n.out ? [n.out] : [];
    filas.push({
      nudo: visible,
      esRaiz: n.nombre === red.root,
      alimenta,
      gobierna: govLocal ? nombreAporte(govLocal) : '—',
      Preq: n.solved ? (n.P ?? 0) : pLocal,
      Qtotal: n.solved ? (n.Q ?? 0) : qLocal,
      Pequilibrada: n.Peq ?? (n.solved ? (n.P ?? 0) : null),
      seAlimentaDe: salidas.length
        ? [...new Set(salidas.map((o) => destinoDe(o.a)))].join(', ')
        : n.nombre === red.root
          ? 'Montante'
          : '—',
    });
    clavesVistas.add(n.nombre);
    resuelto.set(visible, !!n.solved);
  }
  /* Nudos del registro del dibujo que el solver nunca creó (intersecciones entre trazos
   * sueltos fuera de la red principal): salen igual, sin cálculo — solo los DEFINIDOS. */
  for (const letra of Object.keys(registro)) {
    if (clavesVistas.has(letra)) continue;
    const visible = nombreVisibleDe(letra);
    if (!visible) continue;
    const fila: FilaNudo = {
      nudo: visible,
      esRaiz: letra === red.root,
      alimenta: aportesSinFlujo(letra, new Set()),
      gobierna: '—',
      Preq: null,
      Qtotal: null,
      Pequilibrada: null,
      seAlimentaDe: letra === red.root ? 'Montante' : '—',
    };
    filas.push(fila);
    resuelto.set(visible, false);
  }
  filas.sort(
    (a, b) =>
      Number(b.esRaiz) - Number(a.esRaiz) ||
      Number(resuelto.get(b.nudo) ?? false) - Number(resuelto.get(a.nudo) ?? false) ||
      String(a.nudo).localeCompare(String(b.nudo), 'es', { numeric: true }),
  );
  /* La derivación va ÚLTIMA (como siempre), aunque no se haya resuelto. */
  const raizIdx = filas.findIndex((f) => f.esRaiz);
  if (raizIdx >= 0 && raizIdx !== filas.length - 1) filas.push(...filas.splice(raizIdx, 1));
  return filas;
}

/* ============================ 3. Detalle nudo a nudo ============================ */

/** Un paso del detalle de un ramal: de nudo a nudo con presiones, caudales y pérdidas. */
interface PasoRamal {
  ok: boolean;
  /** Error que impidió calcular el paso (null si ok). */
  err: string | null;
  ni: string;
  nf: string;
  /** Presión al entrar al paso (psi; en el primero es la del rociador más remoto, Prem). */
  Pini: number | null;
  /** Caudal del rociador del paso, q = K·√P (gpm). */
  q: number | null;
  /** Caudal acumulado que transporta la tubería (gpm). */
  Q: number | null;
  /** Longitud real del paso (m). */
  L: number | null;
  /** Longitud equivalente de accesorios (m). */
  Leq: number | null;
  Pf: number | null;
  Pe: number | null;
  Pfin: number | null;
  /** Velocidad del agua (m/s). */
  V: number | null;
}

/** El detalle completo de un ramal con flujo (cabecera + pasos). */
interface DetalleRamal {
  nombre: string;
  /** Rociadores del ramal: "5" o "1–5" (del primero al último con flujo). */
  rociadores: string;
  /** Diámetro con el que se calculó. */
  dn: string;
  /** Coeficiente C de Hazen-Williams usado (del primer paso válido). */
  C: number | null;
  pasos: PasoRamal[];
}

/**
 * Detalle nudo a nudo de cada ramal con flujo de la red (el "redDetail" del HTML).
 * Ej: el primer paso de R2 arranca en 8.51 psi con q = 16.34 gpm (el rociador más remoto).
 */
export function filasDetalleNudo(red: RedResult): DetalleRamal[] {
  const out: DetalleRamal[] = [];
  for (const x of red.rams) {
    const res = x.res;
    if (!res) continue;
    const pasos: PasoRamal[] = [];
    let C: number | null = null;
    for (let j = 0; j < res.rows.length; j++) {
      const z = res.rows[j];
      const row: TuberiaRow | undefined = x.rows ? x.rows[j] : undefined;
      if (!z.ok) {
        pasos.push({
          ok: false,
          err: z.err || 'incompleto',
          ni: txt(row?.ni),
          nf: txt(row?.nf),
          Pini: null,
          q: null,
          Q: null,
          L: num(row?.L),
          Leq: null,
          Pf: null,
          Pe: null,
          Pfin: null,
          V: null,
        });
        continue;
      }
      if (C === null) C = z.C;
      pasos.push({
        ok: true,
        err: null,
        ni: txt(row?.ni),
        nf: txt(row?.nf),
        Pini: z.Pini,
        q: z.q,
        Q: z.Q,
        L: num(row?.L),
        Leq: z.leq,
        Pf: z.Pf,
        Pe: z.Pe,
        Pfin: z.Pfin,
        V: z.V,
      });
    }
    out.push({
      nombre: x.nombre,
      rociadores: x.n0 === x.n1 ? `${x.n0}` : `${x.n0}–${x.n1}`,
      dn: res.dn || '—',
      C,
      pasos,
    });
  }
  return out;
}
