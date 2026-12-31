/** Modelo de filas EXTRAS de la UI de diseño RCI (Red Contra Incendio) — PARTE 1: perfil de
 *  presiones y ruta de gabinetes (puro, sin React). Las filas de nudos viven en
 *  nodeDetailRows.ts y aquí se re-exportan para no cambiar a los consumidores.
 *  Ej: filasPerfilPiso(R.edif)[0].nombre = "P3" (el piso más alto gobierna la bomba). */

import { FIT } from '../../lib/rci/tables.ts';
import { num } from '../../lib/rci/hydraulics.ts';
import type { Edificio, FilaRoute, RouteResult, TuberiaRow } from '../../lib/rci/types.ts';

/* ============================ Utilidades (compartidas con rowsModelExtras) ============================ */

import { fmtEs as fmt } from '../../lib/rci/fmtEs.ts';
export { fmt };

/** Texto de un campo opcional para el modelo ('' si no viene). */
export const txt = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/* ============================ 1. Perfil de presiones ============================ */

/** Chip de acción del perfil: el color (c), el texto completo (txt) y una etiqueta corta opcional. */
export interface ChipPerfil {
  c: 'OK' | 'NO' | 'REVISAR' | 'INC' | 'PENDIENTE';
  txt: string;
  /** Etiqueta compacta para mostrar en la celda (el detalle completo se ve en el popover). */
  etiqueta?: string;
  detalle?: string;
}

/** Una fila del perfil de presiones (una por piso con derivación), replicando perfilTable. */
interface FilaPerfilPiso {
  i: number;
  nombre: string;
  npt: number | null;
  /** Id de la tipología del piso (T1…). */
  tId: string;
  /** Nombre de la tipología asignado por el usuario (nivel tipo); sin él, el id. */
  tipNombre: string;
  /** Cota de la derivación del piso (m sobre el eje de la bomba). */
  zT: number | null;
  /** Cota de la salida de manguera (m). */
  zS: number | null;
  /** Caudal que pide el piso en su derivación (gpm). */
  Q: number | null;
  /** Presión requerida en la derivación (psi). */
  Preq: number | null;
  /** Presión disponible desde la bomba (psi). */
  disp: number | null;
  /** disp − Preq; la holgura mínima la fija el motor (E.hmin). */
  holg: number | null;
  /** Presión estática en la derivación (psi; contra la presión de componentes Pc). */
  Pst: number | null;
  /** Presión estática en la salida de manguera (psi). */
  PstS: number | null;
  /** Presión residual en la salida de 1½" con 100 gpm (psi; > 100 pide válvula reguladora). */
  res15: number | null;
  salida: string;
  /** true si su red cerró válida (si no, el piso está pendiente). */
  conRes: boolean;
  sinRoc: boolean;
  /** true con tipología sin red dibujada. */
  redPendiente: boolean;
  /** holgura ≥ mínima; null sin cálculo. */
  okH: boolean | null;
  vrp: boolean;
  vrpFalta: boolean;
  /** Ajuste sugerido de la VRP (Válvula Reductora de Presión) en psi. */
  vrpSet: number | null;
  /** Leq (m) de la VRP efectiva, ya contada una vez en la derivación. */
  vrpLeq: number | null;
  /** Pérdida de fricción (psi) de la VRP al caudal local. */
  vrpDp: number | null;
  /** Motivo cuando la VRP no puede valorarse (ficha/Ø/J pendientes). */
  vrpPendiente: string | null;
  /** Margen (psi) contra el límite gobernante; negativo = presión insuficiente antes de la VRP. */
  tramoVrp?: string;
  velocidadAlta?: boolean;
  vrpMargen: number | null;
  reg: boolean;
  regFalta: boolean;
  /** Reguladora exigida por el cálculo (residual > 100 psi o estática > 175 psi). */
  regReq: boolean;
  /** Reguladora exigida por residual > 100 psi. */
  regRes: boolean;
  /** Reguladora exigida por estática > 175 psi. */
  regEst: boolean;
  /** true en el piso que gobierna la selección de la bomba. */
  gobierna: boolean;
}

/**
 * Filas del perfil de presiones, ordenadas de arriba hacia abajo (zT descendente, como el HTML).
 * Ej: en el ejemplo P3 gobierna y P1 es la estática más alta (170.62 psi en la derivación).
 */
export function filasPerfilPiso(edif: Edificio): FilaPerfilPiso[] {
  const conCota = edif.pf.filter((o) => o.zT !== null);
  conCota.sort((a, b) => (b.zT as number) - (a.zT as number));
  const filas: FilaPerfilPiso[] = [];
  for (const o of conCota) {
    const tramo = o.res?.rows[0];
    const origen = o.rows?.[0];
    filas.push({
      velocidadAlta: tramo?.ok && tramo.chkV === 'V ALTA',
      tramoVrp:
        tramo?.ok && origen
          ? `${origen.ni} → ${origen.nf} · ${origen.mat} Ø ${tramo.dnUsed} · ${fmt(tramo.Q, 2)} gpm · ${fmt(tramo.V, 2)} m/s · ${fmt(tramo.pfu, 5)} psi/m × ${fmt(tramo.leqVrp, 3)} m`
          : undefined,
      i: o.f.i,
      nombre: o.f.nombre,
      npt: o.f.npt,
      tId: txt(o.tId) || '—',
      tipNombre: o.t?.g.tipo || txt(o.tId) || '—',
      zT: o.zT,
      zS: o.zS,
      Q: o.Q ?? null,
      Preq: o.Preq ?? null,
      disp: o.disp ?? null,
      holg: o.holg ?? null,
      Pst: o.Pst ?? null,
      PstS: o.PstS ?? null,
      res15: o.res15 !== undefined ? o.res15 : null,
      salida: o.f.salida,
      conRes: !!(o.res && o.res.valid),
      sinRoc: o.f.sinRoc,
      redPendiente: !!(o.t && o.t.pend),
      okH: o.okH === undefined ? null : o.okH,
      vrp: !!o.vrp,
      vrpFalta: !!o.vrpFalta,
      vrpSet: o.vrpSet === undefined || o.vrpSet === null ? null : o.vrpSet,
      vrpLeq: o.vrpLeq === undefined || o.vrpLeq === null ? null : o.vrpLeq,
      vrpDp: o.vrpDp === undefined || o.vrpDp === null ? null : o.vrpDp,
      vrpPendiente: o.vrpPendiente ?? null,
      vrpMargen: o.vrpMargen === undefined || o.vrpMargen === null ? null : o.vrpMargen,
      reg: !!o.reg,
      regFalta: !!o.regFalta,
      regReq: !!o.regReq,
      regRes: !!o.regRes,
      regEst: !!o.regEst,
      gobierna: !!edif.gov && edif.gov === o,
    });
  }
  return filas;
}

/**
 * Chips de acción de una fila del perfil (columna "Acción" del HTML): qué corregir en ese piso.
 * Ej: con residual de 1½" sobre 100 psi → [{ c: 'OK', txt: 'Válvula reguladora incluida (Auto)' }].
 */
export function accionPerfil(o: FilaPerfilPiso, _Pc = 175): ChipPerfil[] {
  const a: ChipPerfil[] = [];
  if (!o.conRes)
    a.push({
      c: 'PENDIENTE',
      txt: o.sinRoc ? 'Sin rociadores' : o.redPendiente ? 'Red pendiente' : 'Sin cálculo',
    });
  else if (o.okH === false) a.push({ c: 'NO', txt: 'Holgura insuficiente' });
  if (o.vrpFalta) a.push({ c: 'NO', txt: 'Falta VRP (marcada «No»)' });
  else if (o.vrp) {
    const dp = o.vrpDp;
    const perdida =
      dp === null ? '—' : dp > 0 && dp < 0.001 ? '< 0,001' : fmt(dp, dp > 0 && dp < 1 ? 3 : 1);
    const falta = o.vrpPendiente || dp === null || o.vrpMargen === null || !o.conRes;
    const baja = o.vrpMargen !== null && o.vrpMargen < 0;
    const estado = baja ? 'Presión insuficiente' : o.velocidadAlta ? 'Velocidad alta' : '';
    const etiqueta = estado
      ? `VRP incluida - ${estado}`
      : o.vrpSet === null
        ? 'VRP - Falta la red'
        : dp === null
          ? 'VRP incluida - Falta pérdida'
          : falta
            ? 'VRP incluida - Pendiente'
            : o.Q === 0
              ? 'VRP incluida - Sin caudal'
              : 'VRP incluida';
    a.push({
      c: estado ? 'NO' : falta || o.vrpSet === null || o.Q === 0 ? 'PENDIENTE' : 'OK',
      etiqueta,
      txt:
        o.vrpSet === null
          ? 'VRP (ajuste: falta la red)'
          : dp === null
            ? `VRP incluida, ajuste ≈ ${o.vrpSet} psi — falta su pérdida`
            : `VRP incluida · ajuste ≈ ${o.vrpSet} psi · pérdida ${perdida} psi${estado ? ' · ' + estado : falta ? ' · Pendiente' : o.Q === 0 ? ' · Sin caudal' : ''}`,
      detalle: [o.tramoVrp, o.vrpPendiente].filter(Boolean).join(' · '),
    });
  }
  if (o.regFalta) a.push({ c: 'NO', txt: 'Falta válvula reguladora (marcada «No»)' });
  else if (o.reg)
    a.push({
      c: o.PstS === null && o.res15 === null ? 'PENDIENTE' : 'OK',
      txt: `Válvula reguladora incluida (${o.regReq ? 'Auto' : 'elegida'})`,
    });
  /* El piso que gobierna NO es acción: el HTML lo marca con el chip «Gobierna» en la celda
   * del Piso, no en la columna Acción. */
  if (!a.length) a.push({ c: 'OK', txt: 'OK' });
  return a;
}

/* ============================ 2. Nudos y detalle nudo a nudo ============================ */

/** Movidos a nodeDetailRows.ts; se re-exportan aquí para no cambiar a los consumidores. */
export { filasDetalleNudo, filasNudos } from './nodeDetailRows.ts';

/* ============================ 4. Gabinetes ============================ */

/** Una fila de la ruta de gabinetes: tramo del montante + resultados del cálculo. */
interface FilaGab {
  desde: string;
  hasta: string;
  /** true si ese nudo descarga su salida de manguera en el cálculo (las más remotas). */
  salida: boolean;
  /** Caudal fijo de la salida (gpm; 250 por salida Clase I/III, 100 Clase II). */
  qSalida: number | null;
  mat: string;
  dn: string;
  /** Modo del Ø ('auto' o manual de la sección del piso): lo que muestra el desplegable de
   *  Gabinetes; `dn`/`dnUsado` son el Ø efectivo del cálculo. */
  dnNominal?: string;
  L: number | null;
  /** Accesorios del tramo resumidos ("3 tee · 2 comp · 1 ret"). */
  acc: string;
  zi: number | null;
  zf: number | null;
  dnUsado: string | null;
  /** Presión al entrar al tramo (psi; en el primero es el mínimo NFPA 14 de la salida remota). */
  Pini: number | null;
  /** Caudal que descarga la salida del nudo inicial (gpm). */
  qEntra: number | null;
  Q: number | null;
  C: number | null;
  Leq: number | null;
  /** Leq automática (m) de los accesorios vigentes, aunque haya manual encima. */
  LeqAuto: number | null;
  /** Leq manual aplicada (m); null = automático. */
  LeqManual: number | null;
  /** Identidad física del tramo (ajustesLeqRuta); null en filas del cuarto. */
  rutaId: string | null;
  /** Clave del ajuste de Ø por piso (`montanteId|nudo`); null en filas del cuarto. */
  dnKey: string | null;
  /** Longitud total (real + Leq). */
  Ltotal: number | null;
  Pf: number | null;
  Pe: number | null;
  Pfin: number | null;
  V: number | null;
  /** "OK" | "P baja" | "P alta" | "Válv. reguladora" | "V alta" | "Incompleto". */
  estado: string;
  err: string | null;
}

/** Estado de una fila calculada, con la traducción de chkP del HTML (OK/PB/PA/REG). */
const estadoGab = (o: FilaRoute): string => {
  if (!o.ok) return 'Incompleto';
  if (o.chkV !== 'OK') return 'V alta';
  if (o.chkP === 'P ALTA') return 'P alta';
  if (o.chkP === 'P BAJA') return 'P baja';
  if (o.chkP === 'REGULAR') return 'Válv. reguladora';
  return 'OK';
};

/** Resumen de accesorios de una fila de tubería: "2 c90 · 1 tee · DF". */
const resumenAcc = (r: Partial<TuberiaRow>): string => {
  const p: string[] = [];
  for (const k of FIT) {
    const n = num(r[k]) || 0;
    if (n > 0) p.push(`${n} ${k}`);
  }
  if (r.esp) p.push(String(r.esp));
  return p.join(' · ');
};

/**
 * Filas de la ruta de gabinetes del montante (gabTable + renderGab del HTML): cada fila casa el
 * tramo de entrada (edif.gabRows[i]) con su resultado (gab.rows[i]).
 * Ej: el ejemplo cierra con 500 gpm @ 127.36 psi en el último tramo (Base → CB, cuarto de bombas).
 */
export function filasGabinete(edif: Edificio, gab: RouteResult | null): FilaGab[] {
  const filas: FilaGab[] = [];
  if (!gab) return filas;
  /* Se itera la ENTRADA (gabRows), no el resultado: si falta un resultado, la fila de entrada
   * sigue visible como incompleta con su causa, nunca desaparece. */
  for (let i = 0; i < edif.gabRows.length; i++) {
    const r: Partial<TuberiaRow> = edif.gabRows[i] || {};
    const o = gab.rows[i];
    if (!o || !o.ok) {
      filas.push({
        desde: txt(r.ni),
        hasta: txt(r.nf),
        salida: !!r.salida,
        qSalida: r.salida ? num(r.qFijo) : null,
        mat: txt(r.mat),
        dn: txt(r.dn),
        dnNominal: txt(r.dnNominal) || txt(r.dn),
        L: num(r.L),
        acc: resumenAcc(r),
        zi: num(r.zi),
        zf: num(r.zf),
        dnUsado: null,
        Pini: null,
        qEntra: null,
        Q: null,
        C: null,
        Leq: null,
        LeqAuto: null,
        LeqManual:
          r.leqManual === undefined || r.leqManual === null || r.leqManual === ''
            ? null
            : num(r.leqManual),
        rutaId: r.rutaId || null,
        dnKey: r.dnKey ? String(r.dnKey) : null,
        Ltotal: null,
        Pf: null,
        Pe: null,
        Pfin: null,
        V: null,
        estado: 'Incompleto',
        err: (o && o.err) || 'Falta el resultado del cálculo',
      });
      continue;
    }
    /* El chip de reguladora refleja el ESTADO del piso, no solo la exigencia: incluida
     * (verde), requerida sin incluir (ámbar) o marcada «No» (rojo). Antes decía «exige»
     * aunque la válvula ya estuviera incluida en el cálculo. */
    const pisoReg = txt(r.ni).startsWith('Gab ') ? txt(r.ni).slice(4) : '';
    const outReg = pisoReg ? edif.pf.find((x) => x.f.nombre === pisoReg) : undefined;
    const estadoBase = estadoGab(o);
    const estadoActual =
      estadoBase === 'Válv. reguladora' && outReg
        ? outReg.regFalta
          ? 'Falta reguladora'
          : outReg.reg
            ? 'OK'
            : 'Válv. reguladora'
        : estadoBase;
    filas.push({
      desde: txt(r.ni),
      hasta: txt(r.nf),
      salida: !!r.salida,
      qSalida: r.salida ? num(r.qFijo) : null,
      mat: txt(r.mat),
      dn: txt(r.dn),
      dnNominal: txt(r.dnNominal) || txt(r.dn),
      L: num(r.L),
      acc: resumenAcc(r),
      zi: num(r.zi),
      zf: num(r.zf),
      dnUsado: o.dnUsed,
      Pini: o.Pini,
      qEntra: o.q,
      Q: o.Q,
      C: o.C,
      Leq: o.leq,
      LeqAuto: o.leqAuto ?? null,
      LeqManual: o.leqManual ?? null,
      rutaId: r.rutaId || null,
      dnKey: r.dnKey ? String(r.dnKey) : null,
      Ltotal: o.Lt,
      Pf: o.Pf,
      Pe: o.Pe,
      Pfin: o.Pfin,
      V: o.V,
      estado: estadoActual,
      err: null,
    });
  }
  return filas;
}
