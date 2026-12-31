/**
 * Verificación de dibujo (piso activo del visor): distancia MÍNIMA perpendicular del centro de
 * cada rociador estándar al muro (0,10 m, NFPA 13 10.2.6.3). El ramal PUEDE cruzar un muro: no
 * hay fila ni alerta por cruce (ped. usuario 2026-12-17). La DMR (distancia MÁXIMA a muro) ya NO
 * se verifica en esta tabla (ped. usuario 2026-11-27): se chequea SOLO en el dibujo, en vivo al
 * crear/mover el ramal (RCIAutoDraw.chequeoMurosTrazo).
 * Ej: centro a 0,05 m del muro → "1 de 1 rociador(es) pegados" en NO CUMPLE.
 */
import { fmtEs as f1 } from '../fmtEs.ts';
import { distToSegment, MIN_MURO_M } from '../../shared/geometry.ts';
import { diamPulgFromLabel } from '../../../utils/diamInchesFromLabel.ts';
import { num } from '../hydraulics';
import { requiereSismo } from '../../../constants/rciCountryStandards.ts';
import { evaluarSoportes, type GrupoSoportes, type IncidenciaSoporte } from './supportSpacing';
import type { CentroRociador, ChecksCtx, ColganteDibujo, DibujoPiso } from './helpers';

/** Id de trazo de una fila calculada (`planId|trazoId`, sufijos de sección fuera), como en el
 *  resumen de accesorios. Null si la fila no trae id derivable del dibujo. */
function limpiarIdTrazo(rawId: unknown): { plan: string; base: string } | null {
  const s = String(rawId || '').trim();
  if (!s) return null;
  const bar = s.indexOf('|');
  const plan = bar >= 0 ? s.slice(0, bar) : '';
  const base = (bar >= 0 ? s.slice(bar + 1) : s).replace(/#(?:s\d+[rt]|sendt|\d+)$/, '');
  return base ? { plan, base } : null;
}

/** Fila anfitriona de un símbolo dibujado (colgante/riostra): su Ø y material EFECTIVOS — el
 *  digitado del trazo manda; si es «Auto» o vacío, el calculado de esa tubería en la red
 *  (ped. usuario: siempre el Ø de la tubería donde se dibuja el símbolo). Con secciones
 *  partidas del mismo trazo manda la que contiene el arco del símbolo. */
interface HostTuberia {
  plan: string;
  base: string;
  dn?: string;
  mat?: string;
  len: number;
}

function hostsDeRed(ctx: ChecksCtx): HostTuberia[] {
  const out: HostTuberia[] = [];
  const registrar = (
    rawId: unknown,
    dn: string | undefined,
    mat: string | undefined,
    len: number,
  ): void => {
    const p = limpiarIdTrazo(rawId);
    if (p) out.push({ ...p, dn, mat, len });
  };
  const concreto = (dn: unknown): string | undefined => {
    const s = String(dn || '').trim();
    return s && s !== 'auto' ? s : undefined;
  };
  const recorrer = (rd: ChecksCtx['R']['red'], matRed: string | undefined): void => {
    if (!rd) return;
    for (const x of rd.rams ?? []) {
      const dn = (x.res?.valid ? x.res.dn : undefined) || concreto(x.r.dn);
      registrar(x.r.id, dn, x.rEff?.mat || x.r.mat || matRed, num(x.r.Lr) ?? 0);
    }
    for (const y of rd.tramos ?? []) {
      const row0 = y.res?.rows?.[0];
      const dnUsed = row0?.ok ? row0.dnUsed : undefined;
      const dn = (y.res?.valid ? y.res.dn || dnUsed : undefined) || concreto(y.t.dn);
      registrar(y.t.id, dn, y.t.mat || matRed, num(y.t.L) ?? 0);
    }
  };
  for (const t of Object.values(ctx.R.edif?.typ ?? {})) {
    const planta = String(t.g?.planta || '');
    recorrer(t.rd ?? null, ctx.st.redes?.[planta]?.mat || undefined);
  }
  recorrer(ctx.R.red ?? null, undefined);
  return out;
}

function hostDeSimbolo(
  hosts: HostTuberia[],
  c: ColganteDibujo,
  planId: string | undefined,
): HostTuberia | null {
  const parsed = limpiarIdTrazo(c.ramalId);
  if (!parsed) return null;
  let cand = hosts.filter((h) => h.base === parsed.base);
  if (planId) {
    const delPlan = cand.filter((h) => h.plan === planId);
    if (delPlan.length) cand = delPlan;
  }
  if (!cand.length) return null;
  if (cand.length === 1) return cand[0];
  /* Mismo trazo partido en secciones: la que contiene el arco donde va dibujado el símbolo. */
  let acc = 0;
  for (const h of cand) {
    acc += h.len;
    if (c.arco <= acc + 1e-9) return h;
  }
  return cand[cand.length - 1];
}

/** Norma y doctrina de la fila de muro. */
const NORMA =
  'NFPA 13 9.5.3.3.1 y 10.2.6.3 (edición según jurisdicción) — centro del rociador estándar (colgante/montante) a ≥ 0,10 m del muro, medido perpendicularmente. Círculos de radio S = guía visual del proyecto.';

/** Distancia perpendicular del centro al muro más cercano (m). Sin muros → Infinity. */
function distanciaCentroMuro(c: CentroRociador, muros: number[][][]): number {
  let mejor = Infinity;
  for (const muro of muros) {
    for (let i = 0; i < muro.length - 1; i++) {
      mejor = Math.min(mejor, distToSegment([c.x, c.y], muro[i], muro[i + 1]));
    }
  }
  return mejor;
}

/** Sufijo con el nombre del piso cuando se evalúan VARIOS dibujos (informe): las filas del
 *  mismo rótulo quedan distinguibles. Con uno solo (diseño) el rótulo no cambia. */
function sufijoPiso(ctx: ChecksCtx, d: DibujoPiso): string {
  return ctx.dibujos.length > 1 && d.piso ? ` · ${d.piso}` : '';
}

/** Las verificaciones geométricas contra el dibujo de CADA piso aportado (rociadores/muros/ramales). */
export function verificarMurosDibujo(ctx: ChecksCtx): void {
  const { add } = ctx;
  for (const dibujo of ctx.dibujos) {
    const sufijo = sufijoPiso(ctx, dibujo);

    /* SOLO centros reales de rociadores. Un vértice del ramal sin accesorio NO es un rociador:
       usarlo como centro daba «Cumple» aunque no hubiera rociador junto al muro. Sin centros,
       la verificación queda PENDIENTE. */
    const centros: CentroRociador[] = dibujo.rocPts ?? [];
    const estandar = centros.filter((c) => c.tipo === 'colgante' || c.tipo === 'montante');

    if (!dibujo.muros.length) continue; // sin muros no hay nada que medir (la DMR vive en el dibujo)

    /* MÍNIMO (centro REAL del rociador estándar): sin centros no hay conformidad que declarar. */
    if (!estandar.length) {
      add(
        'Distancia mínima rociador–muro ≥ 0,10 m' + sufijo,
        'PENDIENTE',
        'Sin centros reales de rociadores en el piso activo',
        NORMA,
        'Marque los rociadores en el dibujo; los vértices del ramal no se cuentan como rociadores.',
        ['rociadores', 'rectangulo'],
      );
    } else {
      const medidas = estandar.map((c) => ({ c, d: distanciaCentroMuro(c, dibujo.muros) }));
      const pegados = medidas.filter((m) => m.d < MIN_MURO_M - 1e-9);
      const menor = Math.min(...medidas.map((m) => m.d));
      add(
        'Distancia mínima rociador–muro ≥ 0,10 m' + sufijo,
        pegados.length ? 'NO CUMPLE' : 'CUMPLE',
        `${pegados.length} de ${estandar.length} rociador(es) pegados · menor ${f1(menor, 2)} m`,
        NORMA,
        pegados.length
          ? 'Aleje el rociador señalado del muro: la distancia mínima centro–muro es de 0,10 m.'
          : '',
        ['rociadores', 'rectangulo'],
      );
    }
  }
}

/**
 * Verificaciones geométricas de soportes y riostras sobre CADA piso aportado: separación por
 * intervalo con el límite de cada Ø/tipo, extremo remoto y ausencia de apoyos. Independiente
 * de que haya muros marcados. Ej: 2 soportes a 4,00 m con Ø 1″ → NO CUMPLE (máx 3,66).
 */
export function verificarSoportesDibujo(ctx: ChecksCtx): void {
  const { add } = ctx;

  /* Avisos de apoyos del PROYECTO (montante entre pisos, ramal sin soportes): el llamador los
     adjunta a un único dibujo y aquí se informan una sola vez. */
  for (const dibujo of ctx.dibujos) {
    for (const a of dibujo.avisosApoyo ?? []) {
      const vertical = a.regla.includes('cuatro vías');
      add(
        a.regla + ' · ' + a.piso + ' · ' + a.elemento,
        a.medida === null ? 'PENDIENTE' : 'NO CUMPLE',
        a.medida === null
          ? a.detalle
          : f1(a.medida, 2) + ' m > ' + f1(a.limite!, 2) + ' m. ' + a.detalle,
        vertical ? 'NFPA 13 cap. 18' : 'NFPA 13 cap. 17',
        vertical
          ? 'Revise los apoyos del montante en el dibujo.'
          : 'Revise los colgantes del ramal en el dibujo.',
        vertical ? ['sismo'] : ['rociadores', 'rectangulo'],
      );
    }
  }

  /* Soportes y riostras DIBUJADOS: por piso, porque la geometría no se mezcla entre pisos. */
  for (const dibujo of ctx.dibujos) soportesDelPiso(ctx, dibujo, sufijoPiso(ctx, dibujo));
}

/** Soportes/riostras dibujados en UN piso, con el sufijo que lo distingue si hay varios. */
function soportesDelPiso(ctx: ChecksCtx, dibujo: DibujoPiso, sufijo: string): void {
  const { add } = ctx;
  /* SOPORTES Y RIOSTRAS (NFPA 13 caps. 17-18): cada INTERVALO se evalúa con su propio límite
   * (no el mayor hueco absoluto, que podía ocultar un incumplimiento en un Ø menor). Las
   * distancias son el arco REAL de la polilínea; el extremo remoto se mide hasta el rociador
   * de mayor arco. Sin Ø/material resolubles el intervalo queda pendiente, nunca cumple. */
  const soportes = (dibujo.colgantes ?? []).filter(
    (c) => c.tipo !== 'cuatroVias' && (c.tipo === 'gravedad' || requiereSismo(ctx.st)),
  );
  if (soportes.length) {
    const hosts = hostsDeRed(ctx);
    const dnMatDe = (c: ColganteDibujo): { dn?: string; mat?: string } => {
      const directo = diamPulgFromLabel(c.dn ?? '') > 0;
      const hit = directo && c.mat ? null : hostDeSimbolo(hosts, c, dibujo.planId);
      return { dn: directo ? c.dn : hit?.dn, mat: c.mat || hit?.mat };
    };
    const rep = evaluarSoportes({
      soportes: soportes.map((c) => {
        const { dn, mat } = dnMatDe(c);
        return { ramalId: c.ramalId, clase: c.tipo, arco: c.arco, dn, mat };
      }),
      ramLen: dibujo.ramLen,
      rocArcos: (dibujo.rocPts ?? []).flatMap((c) =>
        c.arco === undefined ? [] : [{ ramalId: c.ramalId, arco: c.arco }],
      ),
    });
    const grav = rep.gravedad,
      sism = rep.sismico,
      ext = rep.extremo;
    /* La medición por intervalo, la ausencia de apoyos y el extremo remoto viven en
     * supportSpacing.evaluarSoportes (compartida con el cierre del dibujo): aquí solo se
     * redactan las verificaciones. */
    const peor = (a: GrupoSoportes): IncidenciaSoporte | null =>
      a.incs.reduce<IncidenciaSoporte | null>((p, x) => (!p || x.ratio > p.ratio ? x : p), null);
    const mostrar = (a: GrupoSoportes): string => {
      const p = peor(a)!;
      return `${p.ramal}: ${f1(p.medida, 2)} m > ${f1(p.limite, 2)} m (exceso ${f1(p.exceso, 2)} m)${a.incs.length > 1 ? ` · ${a.incs.length - 1} incumplimiento(s) más` : ''}`;
    };
    const estadoDe = (a: GrupoSoportes, vacioTxt: string): { st: string; val: string } => {
      if (a.incs.length) return { st: 'NO CUMPLE', val: mostrar(a) };
      if (a.pend.length) return { st: 'PENDIENTE', val: a.pend[0] };
      if (!a.evaluados) return { st: 'PENDIENTE', val: vacioTxt };
      return { st: 'CUMPLE', val: `${a.evaluados} intervalo(s) dentro del límite` };
    };
    if (soportes.some((c) => c.tipo === 'gravedad')) {
      const r = estadoDe(grav, 'Sin pares de colgantes en un mismo ramal');
      add(
        'Separación entre colgantes según Ø' + sufijo,
        r.st,
        r.val,
        'NFPA 13 cap. 17: acero 1″–1¼″ ≤ 3,66 m y 1½″–8″ ≤ 4,57 m; CPVC según tabla; extremo 0,90 m (1″) / 1,20 m (≥1¼″).',
        r.st === 'CUMPLE'
          ? ''
          : 'Acercar o añadir colgantes: cada intervalo se mide por el recorrido real de la tubería y contra el límite de su propio Ø.',
        ['rociadores', 'rectangulo'],
      );
    }
    if (soportes.some((c) => c.tipo !== 'gravedad')) {
      const r = estadoDe(sism, 'Sin pares de restricciones sísmicas en un mismo ramal');
      add(
        'Separación de soportes sísmicos y riostras' + sufijo,
        r.st,
        r.val,
        'NFPA 13 cap. 18: transversal ≤ 12,20 m (extremo 1,80), longitudinal ≤ 24,40 m (extremo 12,20), cuatro vías ≤ 7,60 m.',
        r.st === 'CUMPLE'
          ? ''
          : 'Repartir las restricciones sísmicas a lo largo del ramal; el límite depende del tipo y del extremo.',
        ['sismo'],
      );
    }
    if (ext.evaluados || ext.incs.length) {
      const r = estadoDe(ext, 'Sin rociadores de arco conocido en el ramal');
      add(
        'Distancia del último soporte al rociador extremo' + sufijo,
        r.st,
        r.val,
        'NFPA 13 cap. 17: último colgante a ≤ 0,90 m (1″) o 1,20 m (≥1¼″) del rociador extremo.',
        r.st === 'CUMPLE'
          ? ''
          : 'Añadir un soporte junto al rociador extremo o acercar el último existente.',
        ['rociadores', 'rectangulo'],
      );
    }
  }
}
