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
import type { CentroRociador, ChecksCtx, ColganteDibujo } from './helpers';

/** Separación máxima entre colgantes en acero (m) según Ø de tubería (ped. usuario
 *  2026-12-17): 1″–1¼″ → 3,66 m; 1½″–8″ → 4,57 m. Sin Ø resoluble o material no acero → null. */
function sepMaxColgante(dn: string | undefined, mat: string | undefined): number | null {
  if (mat && !/acero/i.test(mat)) return null;
  const inch = diamPulgFromLabel(dn ?? '');
  if (!(inch > 0)) return null;
  return inch <= 1.25 ? 3.66 : 4.57;
}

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

/** Las verificaciones geométricas contra el dibujo del piso activo (rociadores/muros/ramales). */
export function verificarMurosDibujo(ctx: ChecksCtx): void {
  const { add, dibujo } = ctx;
  if (!dibujo) return;

  /* SOLO centros reales de rociadores. Un vértice del ramal sin accesorio NO es un rociador:
     usarlo como centro daba «Cumple» aunque no hubiera rociador junto al muro. Sin centros,
     la verificación queda PENDIENTE. */
  const centros: CentroRociador[] = dibujo.rocPts ?? [];
  const estandar = centros.filter((c) => c.tipo === 'colgante' || c.tipo === 'montante');

  if (!dibujo.muros.length) return; // sin muros no hay nada que medir (la DMR vive en el dibujo)

  /* MÍNIMO (centro REAL del rociador estándar): sin centros no hay conformidad que declarar. */
  if (!estandar.length) {
    add(
      'Distancia mínima rociador–muro ≥ 0,10 m',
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
      'Distancia mínima rociador–muro ≥ 0,10 m',
      pegados.length ? 'NO CUMPLE' : 'CUMPLE',
      `${pegados.length} de ${estandar.length} rociador(es) pegados · menor ${f1(menor, 2)} m`,
      NORMA,
      pegados.length
        ? 'Aleje el rociador señalado del muro: la distancia mínima centro–muro es de 0,10 m.'
        : '',
      ['rociadores', 'rectangulo'],
    );
  }

  /* SEPARACIÓN ENTRE COLGANTES (ped. usuario 2026-12-17): solo si hay colgantes dibujados.
   * Por ramal, huecos consecutivos a lo largo del trazo contra el máximo según Ø (acero).
   * El Ø es SIEMPRE el de la tubería donde va dibujado el símbolo: el digitado del trazo si
   * lo trae; si es Auto/vacío, el calculado de esa fila en la red (ped. usuario). */
  const colgantes = dibujo.colgantes ?? [];
  if (colgantes.length) {
    const hosts = hostsDeRed(ctx);
    const dnMatDe = (c: ColganteDibujo): { dn?: string; mat?: string } => {
      const directo = diamPulgFromLabel(c.dn ?? '') > 0;
      const hit = directo && c.mat ? null : hostDeSimbolo(hosts, c, dibujo.planId);
      return { dn: directo ? c.dn : hit?.dn, mat: c.mat || hit?.mat };
    };
    const porRamal = new Map<string, typeof colgantes>();
    for (const c of colgantes) {
      const arr = porRamal.get(c.ramalId) || [];
      arr.push(c);
      porRamal.set(c.ramalId, arr);
    }
    let peor: number | null = null;
    let peorLim: number | null = null;
    let peorDn = '';
    let sinResolver = 0;
    for (const arr of porRamal.values()) {
      arr.sort((a, b) => a.arco - b.arco);
      const resueltos = arr.map((c) => dnMatDe(c));
      const lims = resueltos.map((r) => sepMaxColgante(r.dn, r.mat));
      if (lims.every((l) => l === null)) {
        sinResolver++;
        continue;
      }
      for (let i = 1; i < arr.length; i++) {
        const a = lims[i - 1];
        const b = lims[i];
        const lim = a !== null && b !== null ? Math.min(a, b) : (a ?? b);
        if (lim === null) continue;
        const gap = arr[i].arco - arr[i - 1].arco;
        if (peor === null || gap > peor) {
          peor = gap;
          peorLim = lim;
          peorDn = String(
            (a !== null && (b === null || a <= b) ? resueltos[i - 1].dn : resueltos[i].dn) || '',
          );
        }
      }
    }
    if (peor === null) {
      add(
        'Separación entre colgantes según Ø',
        'PENDIENTE',
        sinResolver
          ? `${colgantes.length} colgante(s) sin Ø de acero resoluble para verificar`
          : 'Sin pares de colgantes en un mismo ramal',
        'NFPA 13 cap. 17 (soportes): 1″–1¼″ ≤ 3,66 m; 1½″–8″ ≤ 4,57 m en acero.',
        '',
        ['rociadores', 'rectangulo'],
      );
    } else {
      const cumple = peorLim !== null && peor <= peorLim + 1e-9;
      add(
        'Separación entre colgantes según Ø',
        cumple ? 'CUMPLE' : 'NO CUMPLE',
        `mayor ${f1(peor, 2)} m con Ø ${peorDn} (máx ${f1(peorLim ?? 0, 2)} m)`,
        'NFPA 13 cap. 17 (soportes): 1″–1¼″ ≤ 3,66 m; 1½″–8″ ≤ 4,57 m en acero.',
        cumple
          ? ''
          : 'Acercar los colgantes: la separación supera el máximo para el Ø de la tubería.',
        ['rociadores', 'rectangulo'],
      );
    }
  }
}
