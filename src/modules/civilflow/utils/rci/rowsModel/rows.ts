/** Filas de las tablas de tipologías e hidráulica del diseño RCI (Red Contra Incendio):
 *  convierte el estado del motor y su resultado en filas planas. Puro: sin React ni storage.
 *  Ej: filasRamales(red, rd)[1].Q = 50.75 (el ramal R1 del ejemplo cierra con 50.75 gpm). */

import { num } from '../../../lib/rci/hydraulics.ts';
import type {
  Edificio,
  PisoRow,
  RciState,
  Red,
  RedResult,
  Tips,
  TuberiaRow,
  NumIn,
} from '../../../lib/rci/types.ts';

/* ============================ Sección 2: tipologías ============================ */

/** Una fila de la tabla de tipologías: gris = nombre/NPT (del plano), amarillo = el resto. */
export interface FilaTipologia {
  i: number;
  nombre: string;
  npt: string;
  planId: string;
  uso: string;
  planta: string;
  /** Piso tipo digitado (vacío por defecto); distinto de `planta`, que el motor usa para su red. */
  pisoTipo?: string;
  /** Almacenamiento del piso: '' = Por definir, 'No', 'Sí'. */
  almacen: string;
  riesgo: string;
  sistema: string;
  htecho: string;
  qr: string;
  constr: string;
  techoIncl: string;
  ocultoComb: string;
  K: string;
  /** Presión mínima del piso (psi); vacío = la global del proyecto. */
  Pmin: string;
  S: string;
  L: string;
  /** Distancia máxima de rociador a muro (m); vacío = la global del proyecto. */
  Dmuro: string;
  salida: string;
  vreg: string;
  vrp: string;
  tip: string;
  /** Id de la tipología que agrupa este piso (T1…), null sin clasificar. */
  tipId: string | null;
  /** ¿Es el piso representativo de su tipología? (la que se calcula — marca ★). */
  esRep: boolean;
}

/** Texto de un NumIn para un input (número o vacío). */
const txtDe = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/** Filas de la tabla de pisos/tipologías. Ej: filasTipologias(est, tips)[0].esRep marca el piso
 *  representativo que el motor usa para calcular la red de su tipología. */
export function filasTipologias(est: RciState, tips: Tips | null): FilaTipologia[] {
  const reps = new Set<number>();
  for (const g of tips ? tips.groups : []) reps.add(g.rep);
  const filas: FilaTipologia[] = [];
  const rows = est.pisos.rows;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    filas.push({
      i,
      nombre: txtDe(r.nombre),
      npt: txtDe(r.npt),
      planId: String((r as PisoRow & { planId?: string }).planId || ''),
      uso: txtDe(r.uso),
      planta: txtDe(r.planta),
      pisoTipo: txtDe(r.pisoTipo),
      almacen: txtDe(r.almacen),
      riesgo: txtDe(r.riesgo),
      sistema: txtDe(r.sistema),
      htecho: txtDe(r.htecho),
      qr: txtDe(r.qr),
      constr: txtDe(r.constr),
      techoIncl: txtDe(r.techoIncl),
      ocultoComb: txtDe(r.ocultoComb),
      K: txtDe(r.K),
      Pmin: txtDe((r as PisoRow & { Pmin?: NumIn }).Pmin),
      S: txtDe(r.S),
      L: txtDe(r.L),
      Dmuro: txtDe(r.Dmuro),
      salida: txtDe(r.salida) || 'Ninguna',
      vreg: txtDe(r.vreg) || 'auto',
      vrp: txtDe(r.vrp) || 'auto',
      tip: txtDe(r.tip) || 'auto',
      tipId: tips ? (tips.tipOf[i] ?? null) : null,
      esRep: reps.has(i),
    });
  }
  return filas;
}

/** Resumen de una tipología para la línea "T1 · P3+P2+P1 · Riesgo leve · Húmedo". */
interface ResumenTipologia {
  id: string;
  pisos: string;
  riesgo: string;
  sistema: string;
  planta: string;
  representativo: string;
  /** true si su red ya está calculada y cerró sin errores. */
  conRed: boolean;
  /** Presión/caudal en la derivación de su red (gobierna la bomba junto a las demás). */
  P: number | null;
  Q: number | null;
}

/** Resumen de tipologías (una línea por grupo). Ej: la T1 del ejemplo → P 37.70 psi, Q 128.54 gpm. */
export function resumenTipologias(tips: Tips, edif: Edificio | null): ResumenTipologia[] {
  const filas: ResumenTipologia[] = [];
  for (const g of tips.groups) {
    const nombres: string[] = [];
    for (const i of g.pisos)
      nombres.push(txtDe(edif ? edif.floors[i]?.nombre : null) || `Piso ${i + 1}`);
    const t = edif ? edif.typ[g.id] : null;
    filas.push({
      id: g.id,
      pisos: nombres.join(' + '),
      riesgo: g.riesgo || '—',
      sistema: g.sistema || '—',
      planta: g.planta,
      representativo: t ? nombres[g.pisos.indexOf(t.g.rep)] || '—' : '—',
      conRed: !!t && !!t.ok,
      P: t && t.P != null ? t.P : null,
      Q: t && t.Q != null ? t.Q : null,
    });
  }
  return filas;
}

/* ============================ Sección 4: hidráulica ============================ */

/** Fila de la tabla de ramales del piso activo: gris = nombre/conexión/dibujados, amarillo =
 *  fluyen/diámetro/material/S; los resultados los llena el compute. */
export interface FilaRamalRci {
  indiceOrigen: number;
  id: string;
  nombre: string;
  /** Nudo donde conecta (A, B…; la última letra es la derivación del montante). */
  con: string;
  conNombre?: string;
  iniDibujo?: string;
  finDibujo?: string;
  /** Rociadores dibujados en el plano (gris 🔒). */
  dib: number | null;
  /** Rociadores con flujo en el cálculo (el amarillo o el reparto automático). */
  fluyen: number | null;
  /** true si el reparto de rociadores fue automático (el campo fluyen está vacío). */
  auto: boolean;
  /** Diámetro digitado ('auto' = lo elige el motor por velocidad). */
  dn: string;
  mat: string;
  /** Longitud del ramal (punta → conexión), con la bajada incluida si llega a la derivación. */
  /** Tipo de rociador del ramal (Colgante/Montante/Oculto/Colgante seco; 'Colgante' si no trae). */
  troc: string;
  Lr: number | null;
  /** Diámetro con el que se calculó (el auto resuelto). */
  dnUsado: string | null;
  /** Caudal del ramal en su conexión (gpm). */
  Q: number | null;
  /** Presión que pide el ramal en su conexión (psi). */
  P: number | null;
  /** Brazo del ramal: L − (fluyen − 1) × S. */
  brazo: number | null;
  /** Numeración de rociadores del ramal: rango ROC-N DIBUJADO (mín–máx del plano);
   *  sin numeración en el dibujo, la del cálculo (n0–n1 de los que fluyen). */
  rocIni: number | null;
  rocFin: number | null;
  /** Pérdidas totales del ramal: fricción + accesorios del brazo (psi, suma de sus filas). */
  Pf: number | null;
  /** Presión por desnivel del ramal (psi, suma de sus filas). */
  Pe: number | null;
  /** K equivalente Q/√P del ramal visto desde su nudo. */
  Keq: number | null;
  /** Velocidad máxima dentro del ramal (m/s). */
  Vmax: number | null;
  /** Caudal/presión EQUILIBRADOS del ramal con la presión real de su nudo. */
  Qeq: number | null;
  Peq: number | null;
  /** Nombre del aporte que GOBIERNA el nudo de conexión (mayor presión requerida): a su
   *  presión se equilibran Qeq/Peq de esta fila. Vacío sin cálculo. */
  gobiernaEn?: string;
  /** true si la ruta del ramal cerró con datos completos. */
  ok: boolean;
  /* Accesorios del BRAZO (los que consume brazoAccessories): las 7 estándar en el orden
   * FIT/LEQ de tables.ts (codo 45°, codo 90°, radio largo, tee, mariposa, compuerta,
   * retención), el texto de especiales (esp: «VA+DF») y la otra longitud equivalente (m). */
  c45?: number | null;
  c90?: number | null;
  clr?: number | null;
  tee?: number | null;
  mar?: number | null;
  comp?: number | null;
  ret?: number | null;
  esp?: string;
  leqOtros?: number | null;
}

/** Filas de ramales del piso activo, en el orden del dibujo (el primero es el más remoto).
 *  Ej: filasRamales(redA, rd)[1] = R1 con 50.75 gpm @ 20.29 psi en el ejemplo. */
export function filasRamales(red: Red | undefined, rd: RedResult | null): FilaRamalRci[] {
  const porIndice = new Map<number, RedResult['rams'][number]>();
  for (const x of rd ? rd.rams : []) porIndice.set(x.i, x);
  const filas: FilaRamalRci[] = [];
  const rows = red ? red.ramales : [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const x = porIndice.get(i);
    const res = x?.res;
    const filasOk = res ? res.rows.filter((z) => z.ok) : [];
    const dnFila = txtDe(r.dn) || 'auto';
    const con = txtDe(r.con);
    filas.push({
      indiceOrigen: i,
      id: txtDe((r as TuberiaRow & { id?: string }).id),
      nombre: txtDe(r.nombre) || `R${i + 1}`,
      con,
      conNombre: red?.nodos?.[con]?.nombre,
      iniDibujo: txtDe(r.iniDibujo),
      finDibujo: txtDe(r.finDibujo),
      dib: num(r.dib),
      fluyen: x ? x.fl : null,
      auto: x ? x.auto : true,
      dn: dnFila,
      /* Material: la fila hereda el de la RED (panel «Material de los ramales») cuando ella
       *  no trae propio (ped. usuario 2026-11-21): cambiar el material del piso rellena TODOS
       *  los ramales, creados antes o después del cambio, y el desplegable Ø ofrece sus DN. */
      mat: txtDe(r.mat) || txtDe(red?.mat),
      troc: txtDe((r as { troc?: unknown }).troc) || 'Colgante',
      Lr: num(r.Lr),
      /* Ø usado: el del cálculo si cerró; si no calculó, el ASIGNADO en el dibujo cuando
       * no es 'auto' (mostrar el definido aunque el tramo/ramal aún no entre al árbol). */
      dnUsado: (res?.valid ? (res.dn ?? null) : null) ?? (dnFila !== 'auto' ? dnFila : null),
      Q: res?.valid ? res.Qend : null,
      P: res?.valid ? res.Pend : null,
      brazo: x?.brazo ?? null,
      /* Rociadores n.º = numeración DIBUJADA del ramal (ROC-N del plano, rango mín–máx
       * que trae la fila del extractor); si el dibujo no numera, cae a la numeración
       * del cálculo (n0–n1 de los que fluyen). */
      rocIni: num((r as { rocDibIni?: unknown }).rocDibIni) ?? (x && x.fl > 0 ? x.n0 : null),
      rocFin: num((r as { rocDibFin?: unknown }).rocDibFin) ?? (x && x.fl > 0 ? x.n1 : null),
      Pf: res?.valid ? filasOk.reduce((s, z) => s + z.Pf, 0) : null,
      Pe: res?.valid ? filasOk.reduce((s, z) => s + z.Pe, 0) : null,
      Keq: res?.valid && res.Keq !== undefined ? res.Keq : null,
      Vmax: res?.valid && res.Vmax !== undefined ? res.Vmax : null,
      Qeq: x?.Qeq ?? null,
      Peq: x?.Peq ?? null,
      /* Quién gobierna el nudo de conexión (su presión equilibra esta fila): se muestra con
       * la ETIQUETA DEL DIBUJO (RRCI4, sufijo del id estable), la misma que la columna Ramal
       * — no el nombre de cálculo R# del extractor, que confundía (ped. usuario). */
      gobiernaEn: (() => {
        const nodoCon = con ? rd?.nodes?.[con] : undefined;
        /* Gobernante global del solver; si el nudo no resolvió, el local (mayor P entre
         * aportes), misma regla que la tabla de Nudos. */
        let gov = nodoCon?.gov;
        if (!gov && nodoCon?.inflows?.length) {
          gov = nodoCon.inflows[0];
          for (const f of nodoCon.inflows) if (f.P > gov.P) gov = f;
        }
        if (!gov) return undefined;
        const rotuloDe = (id: unknown, fallback: string): string => {
          const s = String(id || '');
          return s.includes('|') ? s.slice(s.indexOf('|') + 1) : fallback;
        };
        return gov.tipo === 'ramal'
          ? rotuloDe(gov.x.r.id, gov.x.nombre)
          : gov.y.ramal
            ? rotuloDe(gov.y.ramal.r.id, gov.y.ramal.nombre)
            : gov.y.t?.nombre
              ? String(gov.y.t.nombre)
              : `T${gov.y.i + 1}`;
      })(),
      ok: !!res?.valid,
      /* Accesorios del brazo tal como los trae la fila del estado (TuberiaRow). */
      c45: num(r.c45),
      c90: num(r.c90),
      clr: num(r.clr),
      tee: num(r.tee),
      mar: num(r.mar),
      comp: num(r.comp),
      ret: num(r.ret),
      esp: txtDe(r.esp),
      leqOtros: num(r.leqOtros),
    });
  }
  /* Lista en orden ASCENDENTE por el primer número de rociador del ramal (ped. usuario:
   * da igual que fluyan o no — el rango dibujado manda); sin número van al final,
   * desempatando por id natural (RRCI9 antes que RRCI10). */
  filas.sort((a, b) => {
    const na = a.rocIni;
    const nb = b.rocIni;
    if (na !== null || nb !== null) {
      if (na === null) return 1;
      if (nb === null) return -1;
      if (na !== nb) return na - nb;
    }
    return String(a.id).localeCompare(String(b.id), 'es', { numeric: true });
  });
  return filas;
}

/** Desglose de la L de un tramo en planta + bajada a la derivación. Manda lo que el extractor
 *  escribió (desgPlanta/desgBajada); sin ellos, en el tramo que llega a la derivación la bajada
 *  es techo − altDeriv y la planta es el resto. Ej: T2 del ejemplo (L 4.72) → 1.92 + 2.80. */
export function desgloseDeTramo(
  t: TuberiaRow,
  esLlegada: boolean,
  techo: number,
  altDeriv: number,
): { planta: number | null; bajada: number | null } {
  const desgP = num(t.desgPlanta);
  const desgB = num(t.desgBajada);
  if (desgP !== null || desgB !== null) return { planta: desgP, bajada: desgB };
  const L = num(t.L);
  if (!esLlegada || L === null) return { planta: L, bajada: null };
  const bajada = Math.max(0, techo - altDeriv);
  return { planta: Math.max(0, L - bajada), bajada };
}

/** Fila de la tabla de tramos (nudo a nudo hasta la derivación). */
export interface FilaTramoRci {
  id: string;
  nombre: string;
  de: string;
  a: string;
  /** Texto de inicio DEFINIDO POR EL USUARIO en el dibujo (vacío = '—' en la tabla). */
  iniDibujo: string;
  /** Texto de fin DEFINIDO POR EL USUARIO en el dibujo (vacío = '—' en la tabla). */
  finDibujo: string;
  mat: string;
  /** Diámetro digitado ('auto' = el motor elige). */
  dn: string;
  /** Longitud total del tramo (planta + bajada cuando llega a la derivación). */
  L: number | null;
  desgPlanta: number | null;
  desgBajada: number | null;
  /** Diámetro con el que se calculó. */
  dnUsado: string | null;
  /** Caudal total que transporta el tramo (gpm). */
  Q: number | null;
  /** Pérdida por fricción + accesorios (psi). */
  Pf: number | null;
  /** Presión por desnivel (psi). */
  Pe: number | null;
  /** Presión al final del tramo (psi; en la derivación es la que pide el piso). */
  Pfin: number | null;
  /** Velocidad del agua (m/s). */
  V: number | null;
  /** Caudal PROPIO del tramo: los ramales que le llegan en su nudo de inicio, equilibrados (gpm). */
  Qpropio: number | null;
  /** Caudal que le llega de OTROS tramos que alimenta (los anteriores en el orden) (gpm). */
  Qotros: number | null;
  /** Presión al INICIO del tramo (psi, la primera fila de su ruta). */
  Pini: number | null;
  ok: boolean;
  /* Accesorios del TRAMO (los que consume brazoAccessories, igual que el brazo del ramal):
   * las 7 estándar en el orden FIT/LEQ, el texto de especiales (esp) y la Leq adicional (m). */
  c45?: number | null;
  c90?: number | null;
  clr?: number | null;
  tee?: number | null;
  mar?: number | null;
  comp?: number | null;
  ret?: number | null;
  esp?: string;
  leqOtros?: number | null;
  /** Tee de PASO RECTO detectada en el extractor: la columna Accesorios la cuenta por ramal
   *  (con su Leq, ped. usuario), pero la hidráulica/conteo por diámetro la cargan una sola
   *  vez, en el tramo que gira de la misma unión. */
  teePaso?: boolean;
}

/** Filas de tramos del piso activo. Ej: la T2 del ejemplo cierra con Q 128.54 y Pfin 37.70. */
export function filasTramos(
  red: Red | undefined,
  rd: RedResult | null,
  techo: number,
  altDeriv: number,
): FilaTramoRci[] {
  const porIndice = new Map<number, RedResult['tramos'][number]>();
  for (const y of rd ? rd.tramos : []) porIndice.set(y.i, y);
  const filas: FilaTramoRci[] = [];
  const rows = red ? red.tramos : [];
  const raiz = txtDe(red?.raiz);
  /* Nudos del resultado por nombre: de ahí salen los aportes (ramales equilibrados y tramos
   * aguas arriba) del caudal propio vs el de otros en el nudo de inicio de cada tramo. */
  const nodosRes = rd?.nodes || {};
  for (let i = 0; i < rows.length; i++) {
    const t = rows[i];
    const y = porIndice.get(i);
    const primera = y?.res?.rows?.[0];
    const calc = primera && primera.ok ? primera : null;
    const esLlegada = txtDe(t.a) === raiz;
    const desg = desgloseDeTramo(t, esLlegada, techo, altDeriv);
    const dnTramo = txtDe(t.dn) || 'auto';
    /* Q propio vs de otros en el nudo de inicio (los aportes que este tramo RECIBE).
     * Equilibrado (Qb), no el Q crudo de cada aporte: el tramo aguas abajo (hacia la raíz,
     * sentido inverso a las flechas) lleva la SUMA equilibrada del nudo — ej: en A llegan
     * RRCI1+RRCI3 y RRCI4 lleva Q1eq+Q3eq, no Q1+Q3 sin equilibrar. */
    let qPropio: number | null = null;
    let qOtros: number | null = null;
    const nudo = nodosRes[txtDe(t.de)];
    if (nudo) {
      let a = 0;
      let b = 0;
      for (const f of nudo.inflows) {
        if (f.tipo === 'ramal') a += f.Qb ?? f.Q;
        else b += f.Qb ?? f.Q;
      }
      qPropio = a;
      qOtros = b;
    }
    filas.push({
      id: txtDe((t as TuberiaRow & { id?: string }).id),
      nombre: txtDe(t.nombre) || `T${i + 1}`,
      de: txtDe(t.de),
      a: txtDe(t.a),
      iniDibujo: txtDe(t.iniDibujo),
      finDibujo: txtDe(t.finDibujo),
      /* Material: la fila hereda el de la RED cuando no trae propio (igual que el ramal):
       * sin material no hay tabla LEQ ni factor de corrección para la columna Accesorios. */
      mat: txtDe(t.mat) || txtDe(red?.mat),
      dn: dnTramo,
      L: num(t.L),
      desgPlanta: desg.planta,
      desgBajada: desg.bajada,
      /* Ø usado: el del cálculo si la ruta corrió; si no, el ASIGNADO cuando no es 'auto'. */
      dnUsado: primera?.dnUsed ?? (dnTramo !== 'auto' ? dnTramo : null),
      Q: calc ? calc.Q : null,
      Pf: calc ? calc.Pf : null,
      Pe: calc ? calc.Pe : null,
      Pfin: y?.res?.valid ? y.res.Pend : null,
      V: calc ? calc.V : null,
      Qpropio: qPropio,
      Qotros: qOtros,
      Pini: calc ? calc.Pini : null,
      ok: !!y?.res?.valid,
      /* Accesorios del tramo tal como los trae la fila del estado (TuberiaRow). */
      c45: num(t.c45),
      c90: num(t.c90),
      clr: num(t.clr),
      tee: num(t.tee),
      mar: num(t.mar),
      comp: num(t.comp),
      ret: num(t.ret),
      esp: txtDe(t.esp),
      leqOtros: num(t.leqOtros),
      teePaso: t.teePaso === true,
    });
  }
  return filas;
}
