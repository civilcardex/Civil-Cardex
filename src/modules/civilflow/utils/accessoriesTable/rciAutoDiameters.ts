import { RCI_ESTADO_VIVO_KEY } from '../../constants/storage-keys.ts';
import { clasificar, compute } from '../../lib/rci/index.ts';
import type { RciResult, RciState, RedResult } from '../../lib/rci/types.ts';
import { loadFromStorage } from '../../services/storageService.ts';
import { diamPulgFromLabel } from '../diamInchesFromLabel.ts';

export interface RciAutoContexto {
  R?: RciResult | null;
  estado?: RciState | null;
}

function limpiarIdTrazo(
  rawId: unknown,
): { planPrefix: string; baseId: string; rest: string } | null {
  const s = String(rawId || '').trim();
  if (!s) return null;
  const bar = s.indexOf('|');
  const planPrefix = bar >= 0 ? s.slice(0, bar) : '';
  const rest = bar >= 0 ? s.slice(bar + 1) : s;
  const baseId = rest.replace(/#(?:s\d+[rt]|sendt|\d+)$/, '');
  return baseId ? { planPrefix, baseId, rest } : null;
}

function extraerDeRed(
  rd: RedResult | undefined,
  floorPlanIds: string[],
  out: Record<string, number>,
  ambiguas: Set<string>,
): void {
  if (!rd) return;
  const registrar = (rawId: unknown, dn: string | undefined): void => {
    const p = diamPulgFromLabel(dn);
    if (!(p > 0)) return;
    const parsed = limpiarIdTrazo(rawId);
    if (!parsed) return;
    /* HIP-01: dos secciones del mismo trazo con diámetros distintos no se pisan en
       silencio. La clave pelada (sin sufijo de sección) queda marcada ambigua y se
       retira — el resumen muestra «—» en vez de agrupar al diámetro equivocado —;
       la clave exacta de cada sección (id crudo y sin prefijo de plano) sí conserva
       su diámetro para consumidores conscientes de la sección. */
    const asignar = (clave: string): void => {
      if (!clave || ambiguas.has(clave)) return;
      if (out[clave] !== undefined && out[clave] !== p) {
        delete out[clave];
        ambiguas.add(clave);
      } else {
        out[clave] = p;
      }
    };
    asignar(String(rawId || '').trim());
    asignar(parsed.rest);
    asignar(parsed.baseId);
    if (parsed.planPrefix) asignar(`${parsed.baseId}-${parsed.planPrefix}`);
    for (const pid of floorPlanIds) asignar(`${parsed.baseId}-${pid}`);
  };
  for (const x of rd.rams ?? []) {
    const dn =
      (x.res?.valid ? x.res.dn : undefined) || (x.r.dn && x.r.dn !== 'auto' ? x.r.dn : undefined);
    registrar(x.r.id, dn);
  }
  for (const y of rd.tramos ?? []) {
    const row0 = y.res?.rows?.[0];
    const dnUsed = row0 && row0.ok ? row0.dnUsed : undefined;
    const dn =
      (y.res?.valid ? y.res.dn || dnUsed : undefined) ||
      (y.t.dn && y.t.dn !== 'auto' ? y.t.dn : undefined);
    registrar(y.t.id, dn);
  }
}

/**
 * Resuelve los diámetros en pulgadas de los ramales RCI (Red Contra Incendio) calculados en
 * modo Auto: evita que el resumen de accesorios y soportes muestre «—» cuando el trazo no tiene
 * Ø digitado. Ej: RRCI2-P1 calculado a 1″ aporta `RRCI2-P1-1: 1`.
 * @param rciCtx - Resultado o estado vivo opcional ya calculado en pantalla.
 * @returns Mapa `idTrazo` / `idTrazo-planId` → diámetro en pulgadas.
 */
export function rciAutoPulgById(rciCtx?: RciAutoContexto): Record<string, number> {
  const out: Record<string, number> = {};
  const st = rciCtx?.estado ?? loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null);
  let res = rciCtx?.R ?? null;
  if (!res && st?.redes) {
    try {
      res = compute(st, clasificar(st));
    } catch {
      return out;
    }
  }
  if (!res) return out;
  const ambiguas = new Set<string>();
  const rows = st?.pisos?.rows;
  for (const g of res.edif?.groups ?? []) {
    const rd = res.edif.typ[g.id]?.rd;
    if (!rd) continue;
    const pids = new Set<string>();
    if (g.planta) pids.add(String(g.planta));
    if (rows) {
      for (const idx of g.pisos ?? []) {
        const row = rows[idx] as { planId?: string; planta?: string } | undefined;
        const pid = row?.planId ?? row?.planta;
        if (pid != null && String(pid)) pids.add(String(pid));
      }
    }
    extraerDeRed(rd, [...pids], out, ambiguas);
  }
  extraerDeRed(res.red ?? undefined, [], out, ambiguas);
  return out;
}
