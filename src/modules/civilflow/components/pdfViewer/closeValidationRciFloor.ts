/**
 * Evaluación RCI (Red Contra Incendio) de UN piso al «Cerrar dibujo» (extraída de closeValidation.ts, H-07): muros (distancia mínima y DMR) y separaciones de rociadores (S, L y mínimo entre centros) con geometría, escala y límites como entradas explícitas, sin preparar el estado vivo del visor ni los documentos de los planos.
 * Ej: un rociador a 0,05 m del muro produce una incidencia «Distancia mínima a muro» (medida 0,05).
 */
import { distToPolyline, MIN_MURO_M } from '../../lib/shared/geometry';
import {
  analizarMurosTrazo,
  distPoli,
  huecoMaxS,
  rociadorFluye,
} from '../../lib/PlanoEngine/RCIAutoDraw.ts';
import { factorMPorPx, pxToM } from '../../lib/PlanoEngine/planoCoords.ts';
import { round2 } from '../../../../utils/round.ts';
import type { IPlanoEngineCore } from '../../lib/PlanoEngine/PlanoState.ts';
import {
  claseSoporte,
  evaluarSoportes,
  type RocArco,
  type SoportePunto,
} from '../../lib/rci/checks/supportSpacing.ts';
import {
  arcoEn,
  centrosRociadorDe,
  direccionEnPunto,
  puntoMasCercanoEnPoli,
  type RamalRciIn,
} from './rciFloorGeometry.ts';
import { bajoMinimo, peoresParejasBajoMinimo, supera, TOL_M } from './rciSprinklerSpacing.ts';
import { describeMuro, muroMasCercano, type MuroLike } from './rciWallChecks.ts';

export type { RamalRciIn };
export type { MuroLike };
export { peoresParejasBajoMinimo };

/** Una incidencia del resumen RCI al cerrar: qué piso, qué elemento, qué regla y cuánto mide vs su límite (metros; null si la regla no se pudo medir, ej: falta S). */
export type IncidenciaRci = {
  piso: string;
  elemento: string;
  regla: string;
  medida: number | null;
  limite: number | null;
  /** Ubicación del muro culpable («muro vertical a la derecha de ROC-2») cuando la regla es de muros. */
  detalle?: string;
};

/** Todo lo que evaluarPisoRci necesita de UN piso: sus muros, sus ramales rci, su escala y sus S/L/DMR. */
export type PisoRciCtx = {
  piso: string;
  muros: MuroLike[];
  ramales: RamalRciIn[];
  /** TODOS los ramales del piso (la excusa «otro ramal ya cubre ese muro» de chequeoMurosTrazo). */
  ramalesPlano: unknown[];
  scaleM: number;
  sM: number | null;
  dmM: number;
  lM: number | null;
  /** ¿El proyecto requiere diseño sísmico? Sin ello no se emiten incidencias sísmicas. */
  reqSismo?: boolean;
  /** Motor mínimo (solo guideLines/ramales/scaleM/pxToM lee analizarMurosTrazo) con el set de muros dado — permite el 2.º pase DMR excluyendo muros ya denunciados por el mínimo. */
  engineDe: (muros: MuroLike[]) => IPlanoEngineCore;
};

/** Evalúa UN piso contra las 4 reglas (mínimo, DMR, S máximo, L máximo) y empuja sus incidencias. */
export function evaluarPisoRci(ctx: PisoRciCtx, out: IncidenciaRci[]): void {
  const mPorPx = factorMPorPx(ctx.scaleM);
  const muros = ctx.muros.filter((g) => g.esMuro && g.pts && g.pts.length >= 2);
  for (const r of ctx.ramales) {
    const pts = r.pts as number[][];
    const lbl = r.label || r.id || '';
    // MÍNIMO por centro de rociador: una incidencia por rociador pegado (< 0,10 m) a cualquier
    // muro. Se compara lo que SE LEE (2 decimales): 0,0999 m se muestra «0,10» → cumple.
    const violadores = centrosRociadorDe(r)
      .map((c) => ({
        ...c,
        dPx: Math.min(...muros.map((g) => distToPolyline(c.pt, g.pts as number[][]))),
      }))
      .filter((c) => bajoMinimo(c.dPx * mPorPx, MIN_MURO_M));
    for (const c of violadores)
      out.push({
        piso: ctx.piso,
        elemento: `${lbl} · ${c.lbl}`,
        regla: 'Distancia mínima a muro',
        medida: round2(c.dPx * mPorPx),
        limite: MIN_MURO_M,
        detalle: describeMuro(r, muroMasCercano(c.pt, muros)?.pts as number[][] | undefined, c.pt),
      });
    // DMR direccional por ramal (reusa el chequeo EN VIVO): si el trazo entero quedó pegado a
    // un muro, ese aviso de mínimo ya salió arriba — se repite la DMR contra los DEMÁS muros
    // (pegarse a un muro CUMPLE la DMR, que es un máximo, y no debe tapar violaciones reales).
    if (muros.length > 0) {
      const an = analizarMurosTrazo(ctx.engineDe(muros), pts, ctx.dmM);
      const anM = an.dPx * mPorPx;
      if (an.tipo === 'minima') {
        if (violadores.length === 0 && bajoMinimo(anM, MIN_MURO_M))
          out.push({
            piso: ctx.piso,
            elemento: lbl,
            regla: 'Distancia mínima a muro',
            medida: round2(anM),
            limite: MIN_MURO_M,
            detalle: describeMuro(r, an.arista),
          });
        // Muros que YA se leen dentro del mínimo no se repiten para la DMR (pegarse cumple).
        const restantes = muros.filter(
          (g) => !bajoMinimo(distPoli(g.pts as number[][], pts) * mPorPx, MIN_MURO_M),
        );
        if (restantes.length > 0) {
          const an2 = analizarMurosTrazo(ctx.engineDe(restantes), pts, ctx.dmM);
          if (an2.tipo === 'dmr' && supera(an2.dPx * mPorPx, ctx.dmM))
            out.push({
              piso: ctx.piso,
              elemento: lbl,
              regla: 'Distancia máxima a muro (DMR)',
              medida: round2(an2.dPx * mPorPx),
              limite: ctx.dmM,
              detalle: describeMuro(r, an2.arista, an2.punto, an2.tramo),
            });
        }
      } else if (an.tipo === 'dmr' && supera(anM, ctx.dmM)) {
        out.push({
          piso: ctx.piso,
          elemento: lbl,
          regla: 'Distancia máxima a muro (DMR)',
          medida: round2(anM),
          limite: ctx.dmM,
          detalle: describeMuro(r, an.arista, an.punto, an.tramo),
        });
      }
    }
    // S como MÁXIMO entre rociadores vecinos del ramal (lo que se lee igual al límite cumple).
    if (ctx.sM != null) {
      const peor = huecoMaxS(r, rociadorFluye);
      if (peor && supera(peor.hueco * mPorPx, ctx.sM))
        out.push({
          piso: ctx.piso,
          elemento: lbl,
          regla: 'Separación entre rociadores (S)',
          medida: round2(peor.hueco * mPorPx),
          limite: ctx.sM,
        });
    }
  }
  // S MÍNIMO entre CUALQUIER pareja de rociadores del piso (NFPA 13: 1,80 m entre centros, no
  // solo vecinos del mismo ramal: dos ramales intercalados también cuentan). Se guarda el peor
  // par por pareja de ramales. Se compara el valor MEDIDO con tolerancia numérica (no el
  // redondeado): 1,799 m NO cumple el mínimo de 1,80 aunque se muestre «1,80».
  const rocTodos = ctx.ramales.flatMap((r) =>
    centrosRociadorDe(r).map((c) => ({
      ...c,
      ramal: r.label || r.id || '',
    })),
  );
  const minRocPx = 1.8 / mPorPx;
  for (const v of peoresParejasBajoMinimo(rocTodos, minRocPx, TOL_M / mPorPx))
    out.push({
      piso: ctx.piso,
      elemento: `${v.a} ↔ ${v.b}`,
      regla: 'Separación mínima entre rociadores',
      medida: v.d * mPorPx,
      limite: 1.8,
    });
  // L como MÁXIMO: por CADA rociador, el ramal PARALELO más cercano a cada LADO; manda el peor
  // hueco a lo largo del ramal. La separación es PERPENDICULAR (componente normal a la dirección
  // del rociador): si la proyección cae fuera del recorrido del vecino, manda la distancia a su
  // RECTA, no la diagonal a su punta — y cualquier ramal intermedio más cercano en ese lado
  // (aunque no tenga rociadores) es el vecino que cuenta, no el de más allá.
  if (ctx.lM != null && ctx.lM > 0) {
    const conRoc = ctx.ramales.filter(
      (r) => centrosRociadorDe(r).length > 0 && !!r.pts && (r.pts as number[][]).length >= 2,
    );
    const todosRci = ctx.ramales.filter((r) => !!r.pts && (r.pts as number[][]).length >= 2);
    const peorPar = new Map<string, { d: number; a: RamalRciIn; b: RamalRciIn }>();
    for (const a of conRoc) {
      const aPts = a.pts as number[][];
      for (const c of centrosRociadorDe(a)) {
        const dir = direccionEnPunto(aPts, c.pt);
        if (!dir) continue;
        const mejor: Record<'izq' | 'der', { d: number; b: RamalRciIn } | null> = {
          izq: null,
          der: null,
        };
        for (const b of todosRci) {
          if (b === a) continue;
          const bPts = b.pts as number[][];
          const { q } = puntoMasCercanoEnPoli(c.pt, bPts);
          const dirB = direccionEnPunto(bPts, q);
          if (!dirB) continue;
          // Paralelo EN ESE PUNTO (no solo en el primer segmento del vecino).
          if (Math.abs(dirB[0] * dir[0] + dirB[1] * dir[1]) < 0.85) continue;
          const dx = q[0] - c.pt[0];
          const dy = q[1] - c.pt[1];
          const cross = dir[0] * dy - dir[1] * dx;
          if (Math.abs(cross) < 1e-9) continue;
          const dPerp = Math.abs(cross);
          const lado = cross > 0 ? 'izq' : 'der';
          if (!mejor[lado] || dPerp < mejor[lado].d) mejor[lado] = { d: dPerp, b };
        }
        for (const lado of ['izq', 'der'] as const) {
          const m = mejor[lado];
          // Margen del 10 % sobre L: lo que excede el límite en ≤10 % no reporta.
          if (!m || !supera(m.d * mPorPx, ctx.lM)) continue;
          const clave = [a.id || a.label, m.b.id || m.b.label].sort().join('|');
          const prev = peorPar.get(clave);
          if (!prev || m.d > prev.d) peorPar.set(clave, { d: m.d, a, b: m.b });
        }
      }
    }
    for (const [, v] of peorPar)
      out.push({
        piso: ctx.piso,
        elemento: `${v.a.label || v.a.id || ''} ↔ ${v.b.label || v.b.id || ''}`,
        regla: 'Separación entre ramales (L)',
        medida: v.d * mPorPx,
        limite: ctx.lM,
      });
  }
  /* Soportes y riostras: separación por intervalo con el límite de su clase/Ø, extremo
   * remoto y ausencia de apoyos. Mismos criterios que la página de Soportes
   * (supportSpacing), medidos por el recorrido real. Las restricciones sísmicas solo se
   * reportan con diseño sísmico requerido. */
  {
    const soportes: SoportePunto[] = [];
    const ramLen: Record<string, number> = {};
    const rocArcos: RocArco[] = [];
    for (const r of ctx.ramales) {
      const pts = r.pts as number[][];
      if (!pts || pts.length < 2) continue;
      const id = String(r.id || r.label || '');
      ramLen[id] = arcoEn(pts, pts.length - 1) * mPorPx;
      for (const c of centrosRociadorDe(r)) {
        const idx = pts.findIndex((p) => p === c.pt);
        if (idx >= 0) rocArcos.push({ ramalId: id, arco: arcoEn(pts, idx) * mPorPx });
      }
      const push = (v: string | undefined, idx: number | undefined): void => {
        if (!v || idx === undefined || !pts[idx]) return;
        const clase = claseSoporte(v);
        if (!clase || clase === 'cuatroVias' || (!ctx.reqSismo && clase !== 'gravedad')) return;
        soportes.push({
          ramalId: id,
          clase,
          arco: arcoEn(pts, idx) * mPorPx,
          dn: r.diametro,
          mat: r.material,
        });
      };
      push(r.accesorioInicio, 0);
      for (const [k, v] of Object.entries(r.accMed || {})) {
        const m = k.match(/^accMed(\d+)$/);
        if (m) push(v, +m[1]);
      }
      push(r.accesorioFin, pts.length - 1);
    }
    if (soportes.length) {
      const rep = evaluarSoportes({ soportes, ramLen, rocArcos });
      const volcar = (grupo: typeof rep.gravedad, regla: string, sismica: boolean): void => {
        if (sismica && !ctx.reqSismo) return;
        for (const x of grupo.incs)
          out.push({
            piso: ctx.piso,
            elemento: `${x.ramal} · ${x.clase}`,
            regla,
            medida: round2(x.medida),
            limite: round2(x.limite),
            detalle: `Exceso ${round2(x.exceso)} m`,
          });
        for (const p of grupo.pend)
          out.push({
            piso: ctx.piso,
            elemento: 'Soportes',
            regla,
            medida: null,
            limite: null,
            detalle: p,
          });
      };
      volcar(rep.gravedad, 'Separación entre colgantes', false);
      volcar(rep.sismico, 'Separación de soportes sísmicos y riostras', true);
      volcar(rep.extremo, 'Distancia del último soporte al rociador extremo', false);
    }
  }
}

/** Motor mínimo para el análisis de muros sobre un doc guardado: solo lee guideLines, ramales, scaleM y pxToM. */
export function engineDeDoc(
  guideLines: MuroLike[],
  ramales: unknown[],
  scaleM: number,
): IPlanoEngineCore {
  return {
    guideLines,
    ramales,
    scaleM,
    pxToM: (p: number) => pxToM(scaleM, p),
  } as unknown as IPlanoEngineCore;
}
