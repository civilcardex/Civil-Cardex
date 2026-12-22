/**
 * Evaluación RCI de UN piso al «Cerrar dibujo» (extraída de closeValidation.ts, H-07):
 * muros (distancia mínima y DMR) y separaciones de rociadores (S, L y mínimo entre
 * centros) con geometría, escala y límites como entradas explícitas — se prueba sin
 * preparar el estado vivo del visor ni los documentos de los planos. Ej: un rociador
 * a 0,05 m del muro produce una incidencia «Distancia mínima a muro» (medida 0,05).
 */
import { distToPolyline, MIN_MURO_M, proyectarEnSegmento } from '../../lib/shared/geometry';
import {
  analizarMurosTrazo,
  distPoli,
  huecoMaxS,
  numeroRociador,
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

/** Ramal rci tal como llega del engine (piso activo) o del doc guardado (otros pisos). */
export type RamalRciIn = {
  id?: string;
  label?: string;
  net?: string;
  tipo?: string;
  pts?: number[][];
  accesorioInicio?: string;
  accesorioFin?: string;
  accMed?: Record<string, string>;
  /** Ø y material del ramal (para los límites de soportes por diámetro). */
  diametro?: string;
  material?: string;
};

/** Guía (línea de dibujo) que puede ser muro (esMuro) para la verificación RCI. */
export type MuroLike = { esMuro?: boolean; pts?: number[][] };

/** Todo lo que evaluarPiso necesita de UN piso: sus muros, sus ramales rci, su escala y sus S/L/DMR. */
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

/** Punto del segmento AB más cercano a P (proyección acotada al segmento). */
function puntoEnSegmento(p: number[], a: number[], b: number[]): number[] {
  const pr = proyectarEnSegmento(p, a, b);
  return pr ? [pr.x, pr.y] : a;
}

/** Punto de la polilínea más cercano a P y si la proyección cayó DENTRO del tramo (o en su
 *  extremo) o más allá de una punta: en ese último caso la distancia es diagonal, no una
 *  separación perpendicular entre ramales. */
function puntoMasCercanoEnPoli(p: number[], pts: number[][]): { q: number[]; dentro: boolean } {
  let mejor = pts[0];
  let mejorD = Infinity;
  let dentro = false;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    const t = l2 < 1e-12 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
    const q = puntoEnSegmento(p, a, b);
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < mejorD) {
      mejorD = d;
      mejor = q;
      dentro = t >= -1e-9 && t <= 1 + 1e-9;
    }
  }
  return { q: mejor, dentro };
}

/** Dirección unitaria del tramo del ramal que contiene a P (vértice o punto proyectado). */
function direccionEnPunto(pts: number[][], p: number[]): [number, number] | null {
  let k = pts.findIndex((q) => q === p);
  if (k < 0) {
    let mejorD = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const q = puntoEnSegmento(p, pts[i], pts[i + 1]);
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < mejorD) {
        mejorD = d;
        k = i;
      }
    }
  }
  if (k < 0 || pts.length < 2) return null;
  const a = pts[Math.min(k, pts.length - 2)];
  const b = pts[Math.min(k + 1, pts.length - 1)];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  return l > 1e-9 ? [dx / l, dy / l] : null;
}

/** Arco (px) de un vértice a lo largo de la polilínea: la distancia real de recorrido. */
function arcoEn(pts: number[][], idx: number): number {
  let s = 0;
  for (let i = 0; i < idx && i + 1 < pts.length; i++)
    s += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return s;
}

/** Centros de rociador de un ramal (extremos y accMed marcados rociador, fluyan o no — están físicamente ahí). */
function centrosRociadorDe(r: RamalRciIn): Array<{ pt: number[]; lbl: string }> {
  const pts = r.pts || [];
  const centros: Array<{ pt: number[]; lbl: string }> = [];
  const push = (v: string | undefined, pt: number[] | undefined): void => {
    if (!v || !/rociador/i.test(v) || !pt) return;
    centros.push({ pt, lbl: numeroRociador(v) || 'rociador' });
  };
  push(r.accesorioInicio, pts[0]);
  for (const [k, v] of Object.entries(r.accMed || {})) {
    const m = k.match(/^accMed(\d+)$/);
    push(v, m ? pts[+m[1]] : undefined);
  }
  push(r.accesorioFin, pts[pts.length - 1]);
  return centros;
}

/** Peor pareja de centros por par de ramales a menos de `minPx`, con una grilla espacial del
 *  tamaño del mínimo: visita solo las celdas vecinas, así que da el MISMO resultado que el
 *  doble bucle sin costar O(n²) con miles de rociadores. `tolPx` descuenta el error numérico y
 *  los centros a <0,5 px se deduplican (mismo rociador compartido ramal/tributario).
 *  Ej: 2 centros a 1,7 m con minPx de 1,8 m → una pareja de 1,7 m. */
export function peoresParejasBajoMinimo(
  centros: Array<{ pt: number[]; ramal: string; lbl: string }>,
  minPx: number,
  tolPx = 0,
): Array<{ d: number; a: string; b: string }> {
  if (!(minPx > 0)) return [];
  const celdas = new Map<string, number[]>();
  const claveCelda = (cx: number, cy: number): string => `${cx},${cy}`;
  const nom = (x: { ramal: string; lbl: string }): string =>
    x.ramal ? `${x.ramal} ${x.lbl}` : x.lbl;
  // `orden` = primer par (i,j) que creó la entrada: reproduce el orden de inserción del doble
  // bucle (i ascendente, j ascendente), para que la salida sea idéntica, no solo equivalente.
  const peor = new Map<string, { d: number; a: string; b: string; orden: number }>();
  for (let i = 0; i < centros.length; i++) {
    const a = centros[i];
    const cx = Math.floor(a.pt[0] / minPx);
    const cy = Math.floor(a.pt[1] / minPx);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const lista = celdas.get(claveCelda(cx + dx, cy + dy));
        if (!lista) continue;
        for (const j of lista) {
          const b = centros[j];
          const d = Math.hypot(a.pt[0] - b.pt[0], a.pt[1] - b.pt[1]);
          if (d < 0.5) continue; // mismo centro compartido
          if (d >= minPx - tolPx) continue;
          const clave = [a.ramal, b.ramal].sort().join('|') || `${i}|${j}`;
          const prev = peor.get(clave);
          if (!prev)
            // Etiquetas en el MISMO orden que el doble bucle (índice menor primero), aunque
            // aquí se itere con j < i.
            peor.set(clave, { d, a: nom(b), b: nom(a), orden: j * centros.length + i });
          else {
            // El orden del doble bucle es el MÍNIMO par (i,j) que califica, no el primero que
            // descubre la grilla: se guarda el mínimo.
            prev.orden = Math.min(prev.orden, j * centros.length + i);
            if (d < prev.d) {
              // Como el doble bucle: la peor pareja reemplaza también las etiquetas.
              prev.d = d;
              prev.a = nom(b);
              prev.b = nom(a);
            }
          }
        }
      }
    }
    const propia = celdas.get(claveCelda(cx, cy));
    if (propia) propia.push(i);
    else celdas.set(claveCelda(cx, cy), [i]);
  }
  return [...peor.values()].sort((x, y) => x.orden - y.orden).map(({ orden: _o, ...v }) => v);
}

/** Tolerancia de las comparaciones de MÍNIMO (m): absorbe la imprecisión del dibujo en pantalla
 *  (coordenadas a mano alzada, arrastres de subpíxeles). 0,02 m por pedido del usuario. */
const TOL_M = 0.02;

/** Margen de error de las verificaciones de MÁXIMO (S, L y DMR): la medida puede exceder el
 *  límite hasta un 10 % sin reportarse (ped. usuario). Ej: S=2,0 m acepta hasta 2,20 m. */
const MARGEN_MAX = 0.1;

/** ¿La medida SUPERA el límite con margen? Compara el valor MEDIDO: solo reporta si excede
 *  el límite en más del 10 %. Ej: supera(2,1, 2) = false; supera(2,3, 2) = true. */
function supera(medida: number, limite: number): boolean {
  return medida > limite * (1 + MARGEN_MAX) + 1e-9;
}

/** ¿La medida queda POR DEBAJO del mínimo? Mismo criterio estricto con tolerancia numérica.
 *  Ej: bajoMinimo(1.799, 1.8) = true (antes se aceptaba por mostrarse «1,80»). */
function bajoMinimo(medida: number, limite: number): boolean {
  return medida < limite - TOL_M;
}

/** Orientación de un tramo de muro: horizontal/vertical si un eje domina (≥85 % del largo,
 *  mismo criterio de paralelismo que usa el chequeo), diagonal si ninguno domina.
 *  Ej: [[0,0],[4000,200]] → horizontal · [[0,0],[200,4000]] → vertical. */
function orientacionMuro(arista: number[][]): 'horizontal' | 'vertical' | 'diagonal' {
  const a = arista[0];
  const b = arista[arista.length - 1];
  const dx = Math.abs(b[0] - a[0]);
  const dy = Math.abs(b[1] - a[1]);
  const l = Math.hypot(dx, dy) || 1;
  if (dx / l >= 0.85) return 'horizontal';
  if (dy / l >= 0.85) return 'vertical';
  return 'diagonal';
}

/** Ubica un muro culpable respecto del ramal: «muro vertical a la derecha de ROC-2». `punto`
 *  es el punto del ramal que produjo la medida (extremo del tramo en la DMR; centro del rociador
 *  en el mínimo) y se nombra ESE punto, no otro. Sin `punto`, la referencia es el rociador más
 *  cercano al muro (o la etiqueta). El lado sale de la orientación del muro: vertical →
 *  derecha/izquierda por dx; horizontal → arriba/abajo por dy (en el canvas y crece hacia abajo);
 *  diagonal → eje dominante. Ej: muro a −x de ROC-1 → «… a la izquierda de ROC-1». */
function describeMuro(
  ramal: RamalRciIn,
  arista: number[][] | undefined,
  punto?: number[],
  tramo?: number[][],
): string | undefined {
  if (!arista || arista.length < 2) return undefined;
  const orient = orientacionMuro(arista);
  let ref = ramal.label || ramal.id || '';
  let refPt: number[] | null = punto ? [punto[0], punto[1]] : null;
  if (refPt) {
    const p = refPt;
    const roc = centrosRociadorDe(ramal).find(
      (c) => Math.hypot(c.pt[0] - p[0], c.pt[1] - p[1]) < 0.5,
    );
    if (roc) ref = roc.lbl;
  } else {
    let mejorD = Infinity;
    for (const c of centrosRociadorDe(ramal)) {
      /* Solo rociadores DEL TRAMO que produjo la medida: si el ramal gira, el más cercano
       * al muro puede estar en otro tramo y el detalle atribuía la distancia a un ROC ajeno. */
      if (tramo && distToPolyline(c.pt, tramo) > 1e-6) continue;
      const d = distToPolyline(c.pt, arista);
      if (d < mejorD) {
        mejorD = d;
        ref = c.lbl;
        refPt = c.pt;
      }
    }
    const ptsRef = tramo ?? ramal.pts;
    if (!refPt && ptsRef && ptsRef.length >= 2) {
      // Sin rociadores en el tramo: la referencia es su punto más cercano al centro del muro.
      const mid = [
        (arista[0][0] + arista[arista.length - 1][0]) / 2,
        (arista[0][1] + arista[arista.length - 1][1]) / 2,
      ];
      refPt = puntoMasCercanoEnPoli(mid, ptsRef).q;
    }
  }
  if (!refPt) return `muro ${orient} de ${ref}`;
  const q = puntoMasCercanoEnPoli(refPt, arista).q;
  const dx = q[0] - refPt[0];
  const dy = q[1] - refPt[1];
  const lado =
    orient === 'vertical'
      ? dx >= 0
        ? 'a la derecha'
        : 'a la izquierda'
      : orient === 'horizontal'
        ? dy >= 0
          ? 'abajo'
          : 'arriba'
        : Math.abs(dx) >= Math.abs(dy)
          ? dx >= 0
            ? 'a la derecha'
            : 'a la izquierda'
          : dy >= 0
            ? 'abajo'
            : 'arriba';
  return `muro ${orient} ${lado} de ${ref}`;
}

/** Evalúa UN piso contra las 4 reglas (mínimo, DMR, S máximo, L máximo) y empuja sus incidencias. */
export function evaluarPisoRci(ctx: PisoRciCtx, out: IncidenciaRci[]): void {
  const mPorPx = factorMPorPx(ctx.scaleM);
  const muros = ctx.muros.filter((g) => g.esMuro && g.pts && g.pts.length >= 2);
  for (const r of ctx.ramales) {
    const pts = r.pts as number[][];
    const lbl = r.label || r.id || '';
    // MÍNIMO por centro de rociador: una incidencia por rociador pegado (< 0,10 m) a cualquier
    // muro. Se compara lo que SE LEE (2 decimales): 0,0999 m se muestra «0,10» → cumple.
    const muroCercano = (p: number[]): MuroLike | undefined =>
      muros.reduce<MuroLike | undefined>(
        (mejor, g) =>
          !mejor ||
          distToPolyline(p, g.pts as number[][]) < distToPolyline(p, mejor.pts as number[][])
            ? g
            : mejor,
        undefined,
      );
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
        detalle: describeMuro(r, muroCercano(c.pt)?.pts as number[][] | undefined, c.pt),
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
