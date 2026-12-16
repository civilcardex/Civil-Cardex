import type { IPlanoEngineCore, PlanoRamal } from './PlanoState.ts';
import { AVISO_S_DMR } from '../rci/tables.ts';
import { cmToPlanePx } from './planoCoords.ts';
import { calculateRamalLength } from './ramalMeasure.ts';
import { nextFreeRamalId } from './planoNumbering.ts';
import { _firstSegmentAngle } from './drawingAngles.ts';
import { autoSplitJunctionAndSumFlow } from './junctionAutoSplit.ts';
import { analizarMurosTrazo } from './sprinklerWallChecks.ts';
import { renumeraRociadores } from './sprinklerSeeding.ts';

/** Dirección ABSOLUTA de pantalla hacia donde salen los paralelos: con trazo horizontal el modal ofrece Arriba/Abajo (−y/+y) y con vertical Izquierda/Derecha (−x/+x); el motor elige el signo de la normal para que el desplazamiento perpendicular (distancia L real) apunte ahí.
 * Ej: "arriba" en un trazo →+x sale hacia −y.
 */
export type LadoParalelo = 'arriba' | 'abajo' | 'izq' | 'der';

/** Ramal rci (Red Contra Incendio) nuevo (copia paralela o conector) a partir del molde del ramal base. */
function ramalDe(
  engine: IPlanoEngineCore,
  base: PlanoRamal,
  id: string,
  pts: [number, number][],
): PlanoRamal {
  return {
    id,
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: +calculateRamalLength(pts, engine).toFixed(3),
    label: id,
    ini: '',
    fin: '',
    piso: String(engine.nivelActual?.n ?? ''),
    dz: '',
    uc: 0,
    labelX: pts[0][0] + (pts[pts.length - 1][0] - pts[0][0]) / 2,
    labelY: pts[0][1] + (pts[pts.length - 1][1] - pts[0][1]) / 2,
    labelAngle: _firstSegmentAngle(pts),
    material: base.material || engine._ramalDefaults?.material || '',
    // Mismo diámetro que el original (ped. usuario 2026-12-04): el paralelo nace con la
    // tubería del ramal que lo genera; antes quedaba vacío y el cálculo lo tomaba por otro.
    diametro: base.diametro || '',
    pendiente: base.pendiente ?? 2,
    // Nace BLOQUEADO como un ramal dibujado a mano (prepararRamalNuevo): el check
    // «Bloquear Movimiento-Longitud» viene marcado; el usuario lo desbloquea en el menú
    // si quiere arrastrarlo (ped. usuario 2026-12-09).
    bloqueado: true,
    _sinAccMedInterior: true,
  };
}

/** SEGMENTO más largo de una polilínea tras FUNDIR tramos colineales consecutivos (los rociadores insertan vértices en una recta y no deben partirla); en empate, el primero. El autodibujo de paralelos copia solo este: un ramal en L no replica sus dos brazos a cada lado.
 * Ej: pts [[0,0],[300,0],[300,80]] → [[0,0],[300,0]].
 */
function segmentoMasLargo(pts: number[][]): [number[], number[]] {
  const dist = (p: number[], q: number[]) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  /** ¿b continúa la recta a→b sin girar? (producto cruz nulo con el largo como escala). */
  const sigueRecto = (a: number[], b: number[], c: number[]) => {
    const dx1 = b[0] - a[0];
    const dy1 = b[1] - a[1];
    const dx2 = c[0] - b[0];
    const dy2 = c[1] - b[1];
    const cruz = Math.abs(dx1 * dy2 - dy1 * dx2);
    return cruz <= 1e-6 * Math.max(1, Math.hypot(dx1, dy1) * Math.hypot(dx2, dy2));
  };
  let mejor: [number[], number[]] = [pts[0], pts[1]];
  let mayor = -1;
  let inicio = 0;
  for (let i = 1; i < pts.length; i++) {
    const ultimo = i === pts.length - 1;
    if (!ultimo && sigueRecto(pts[inicio], pts[i], pts[i + 1])) continue;
    const l = dist(pts[inicio], pts[i]);
    if (l > mayor) {
      mayor = l;
      mejor = [pts[inicio], pts[i]];
    }
    inicio = i;
  }
  return mejor;
}

/** ¿El eje dominante del ramal (el de su segmento MÁS LARGO) es horizontal? El modal de paralelos ofrece Arriba/Abajo o Izquierda/Derecha con este mismo criterio y el motor desplaza con la normal de ese segmento: ambos deben decidir igual.
 * Ej: pts [[0,0],[50,0],[50,400]] → false (manda el tramo vertical).
 */
export function ejeDominanteHorizontal(pts: number[][] | undefined): boolean {
  if (!pts || pts.length < 2) return true;
  const [a, b] = segmentoMasLargo(pts);
  return Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
}

/** Crea n ramales rci (Red Contra Incendio) paralelos al dado, separados lM metros entre sí (k-ésimo a k·L), desplazados en perpendicular al SEGMENTO MÁS LARGO del trazo (las copias son solo ese segmento) hacia la dirección absoluta elegida; ids/labels consecutivos RRCIn, mismo material/diámetro/pendiente que el base.
 * Cada copia que se une o cruza otro ramal rci pasa por autoSplitJunctionAndSumFlow (vértice compartido, símbolo de tee dibujado); distancia a muro y separación se verifican al «Cerrar dibujo». Ej: base + 3 copias a L = 3.2 m → ids [RRCI2..4].
 */
export function crearRamalesParalelos(
  engine: IPlanoEngineCore,
  ramalId: string,
  lM: number,
  n: number,
  lado: LadoParalelo,
): { ids: string[]; error: string | null } {
  const base = engine.ramales.find((x) => x.id === ramalId);
  if (!base || !base.pts || base.pts.length < 2 || n <= 0) return { ids: [], error: null };
  const lPx = cmToPlanePx(engine.scaleM, lM * 100);
  if (!(lPx > 0)) return { ids: [], error: null };
  const [a, b] = segmentoMasLargo(base.pts);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return { ids: [], error: null };
  /* Dirección ABSOLUTA de pantalla (ped. usuario): el desplazamiento perpendicular (distancia
   * L real) toma el signo de la normal que apunta a la dirección pedida. N=(−dy,dx)/len;
   * componentes: N.x=−dy/len, N.y=dx/len. 'arriba'→N.y<0, 'abajo'→N.y>0, 'izq'→N.x<0,
   * 'der'→N.x>0 — en trazos 90° el resultado ES el eje pedido. */
  const Nx = -dy / len;
  const Ny = dx / len;
  const s =
    lado === 'arriba'
      ? Ny < 0
        ? 1
        : -1
      : lado === 'abajo'
        ? Ny > 0
          ? 1
          : -1
        : lado === 'izq'
          ? Nx < 0
            ? 1
            : -1
          : Nx > 0
            ? 1
            : -1;
  const nx = Nx * lPx * s;
  const ny = Ny * lPx * s;
  const candidatos: Array<{ pts: [number, number][] }> = [];
  for (let k = 1; k <= n; k++) {
    candidatos.push({
      pts: [
        [a[0] + nx * k, a[1] + ny * k],
        [b[0] + nx * k, b[1] + ny * k],
      ],
    });
  }
  /* SIN bloqueo por muros (ped. usuario 2026-12-03): la distancia a muro y la separación se
     verifican todas juntas al pulsar «Cerrar dibujo» (closeValidation). Aquí el trazo
     automático se crea siempre; lo que no cumpla sale en el resumen de cierre. */
  /* COPIA PURA (ped. usuario, ya resuelto antes): SIN conector entre paralelos — la conexión
   * la resuelve el extractor por proximidad perpendicular (tolPar en ExtractNetwork). */
  const ids: string[] = [];
  for (const c of candidatos) {
    const id = nextFreeRamalId(engine.ramales, 'RRCI');
    engine.ramales.push(ramalDe(engine, base, id, c.pts));
    const copia = engine.ramales[engine.ramales.length - 1];
    // Si la copia se une o cruza otro ramal rci, se parte el ramal golpeado en ese punto:
    // la unión queda como VÉRTICE compartido y renderJunctions dibuja el símbolo de tee
    // (antes la copia se creaba sin unión y no aparecía ningún símbolo).
    autoSplitJunctionAndSumFlow(engine, copia);
    ids.push(id);
  }
  renumeraRociadores(engine); // las copias heredaron los # del base: renumerar TODO el piso
  engine.render();
  engine._markDirty();
  return { ids, error: null };
}

/** Mensaje de alerta del chequeo de muros (mismo texto de siempre) o null si cumple; envoltorio de analizarMurosTrazo (el resumen de cierre usa la forma estructurada para citar el muro culpable).
 * Sin llamadores de producción (solo tests cubren el texto): se conserva porque es la única cobertura del contrato de mensajes. Ej: muro a 2,65 m con Dmuro 1,70 → «El trazo no se puede crear: queda a …».
 */
export function chequeoMurosTrazo(
  engine: IPlanoEngineCore,
  ptsNuevos: number[][],
  dm: number | null | undefined,
): string | null {
  const a = analizarMurosTrazo(engine, ptsNuevos, dm);
  if (a.tipo === 'sin-dm') return AVISO_S_DMR;
  if (a.tipo === 'minima') {
    const dM = engine.pxToM(a.dPx);
    return `El trazo no se puede crear: queda a ${dM.toFixed(2).replace('.', ',')} m de un muro y la distancia mínima a muro es de 0,10 m (NFPA 13). Aleje el ramal del muro.`;
  }
  if (a.tipo === 'dmr') {
    const peorM = engine.pxToM(a.dPx);
    return `El trazo no se puede crear: queda a ${peorM.toFixed(2).replace('.', ',')} m del muro más cercano y la distancia máxima a muro (DMR) es de ${String(dm).replace('.', ',')} m. Traza el ramal a ≤ ${String(dm).replace('.', ',')} m de los muros.`;
  }
  return null;
}
