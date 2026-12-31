import { allocTributaryNumber, type IPlanoEngineCore, type PlanoRamal } from './PlanoState.ts';
import { propagarSanDiametroAguasAbajo } from './drawingFlow.ts';
import {
  maxDiametroLabel,
  ramalDischargeEnd,
  ramalContinuesPast,
  asociarRamalABajantes,
} from './drawingUtils.ts';
import { distToPolyline } from '../shared/geometry';
import { bajanteEnPunto } from '../../utils/bajanteLocal.ts';

/** Conecta el ramal aceptado con sus bajantes y propaga accesorios y diámetros en orden. */
export function completarConexionesRamal(
  engine: IPlanoEngineCore,
  r: PlanoRamal,
  canalOrigenId: string | null,
  diametroBornDefault: boolean,
): boolean {
  // Ítem 3 (dibujo manual, unión extremo-con-extremo sin split): el tributario no partió nada
  // — si en su punto de conexión NACE otro ramal (el tramo autocreado aguas abajo), ese es su
  // padre real, no el tramo aguas arriba que detectTributaryPadre eligió por cercanía. Misma
  // regla que buildTribFromGuide para guías; el split a mitad de cuerpo ya lo resolvió
  // junctionAutoSplit (incoming.padre = downstream).
  if (r.tipo === 'tributario' && r.padre && r.pts.length >= 2) {
    const TOL_EP = 0.5;
    const sameGroup = (a: string, b: string) =>
      a === b || ((a === 'san' || a === 'vent') && (b === 'san' || b === 'vent'));
    const splitHappened = engine.ramales.some((x) => x.mergesFrom && x.mergesFrom[1] === r.id);
    if (!splitHappened) {
      const padre = engine.ramales.find((x) => x.id === r.padre);
      const eps = [r.pts[0], r.pts[r.pts.length - 1]];
      const connPt = padre
        ? eps.find(
            (e) =>
              (padre.pts || []).some((p) => Math.hypot(p[0] - e[0], p[1] - e[1]) < TOL_EP) ||
              distToPolyline(e, padre.pts || []) < TOL_EP,
          )
        : undefined;
      if (connPt) {
        const receptor = engine.ramales.find(
          (x) =>
            x.id !== r.id &&
            x.id !== r.padre &&
            x.tipo !== 'tributario' &&
            sameGroup(x.net, r.net) &&
            !!x.pts &&
            x.pts.length >= 2 &&
            Math.hypot(x.pts[0][0] - connPt[0], x.pts[0][1] - connPt[1]) < TOL_EP,
        );
        if (receptor) {
          const recLbl = receptor.label || receptor.id;
          r.padre = receptor.id;
          r.label = `T${allocTributaryNumber(engine, recLbl)}${recLbl}`;
        }
      }
    }
  }
  // Asocia el ramal con un bajante si alguno de sus extremos cae en el centro del bajante:
  // la LLEGADA (último punto) escribe fin + recibeDeIds; el INICIO (pts[0], permitido por
  // pedido explícito del usuario) escribe ini + alimentaIds — el bajante entrega flujo a ese
  // trazo. handleLineDown ya no bloquea iniciar ahí; el snap ancla el clic al centro.
  // Un fantasma desplazado se empareja contra su propia posición desplazada del piso actual;
  // un fantasma sin desplazar o un bajante real emparejan en su (b.x, b.y) simple.
  // Asociación a bajantes (llegada/salida + diámetros + Y doble): compartida con las
  // creaciones desde línea guía (ver asociarRamalABajantes en drawingUtils).
  let llegaACaja = false;
  // Marcar ANTES de asociar: la exención del tope de 2 asociaciones (bajanteRules) lee
  // r.esCanalId al validar la llegada del ramal de canal.
  if (canalOrigenId) r.esCanalId = canalOrigenId;
  {
    const assoc = asociarRamalABajantes(engine, r, diametroBornDefault);
    llegaACaja = assoc.llegaACaja;
    if (assoc.alert) engine.triggerAlert(assoc.alert.title, assoc.alert.msg);
    if (assoc.rejected) {
      engine.ramales = engine.ramales.filter((x) => x.id !== r.id);
      engine.activeRamal = null;
      engine.render();
      return false;
    }
  }
  // Ramal de canal confirmado: codo 90° baja en la salida del canal (glifo + conteo en
  // accesorios). Pendiente y diámetro por defecto 2 (2% / 2") — ambos editables desde el
  // menú del ramal (orig. usuario: sin nombre, solo Longitud/Pendiente/Diámetro).
  if (canalOrigenId) {
    r.esCanalId = canalOrigenId;
    r.accesorioInicio = 'codo90rmBaja';
    r.pendiente = 2;
    if (!r.diametro) r.diametro = '2"';
  }
  // CODO 90° AUTO EN LA ESQUINA L (ped. usuario, SOLO rci): un ramal nuevo que aterriza
  // EXACTAMENTE en el extremo de otro ramal rci con dirección distinta forma un codo de
  // plano — se estampa 'codo90rc' en los extremos LIBRES de ambos: el arco de esquina se
  // dibuja (PLAN_CODO_TYPES → drawCornerCodoArc + trim de cuerpos), el extractor lo cuenta
  // en las filas R/T y el resumen de accesorios por diámetro lo suma con el Ø del punto.
  if (r.net === 'rci' && r.pts && r.pts.length >= 2) {
    const TOL_CODO = 0.5;
    const dirDeVertice = (rm: { pts: number[][] }, i: number) => {
      const j = i === 0 ? 1 : i - 1;
      const dx = rm.pts[j][0] - rm.pts[i][0];
      const dy = rm.pts[j][1] - rm.pts[i][1];
      const l = Math.hypot(dx, dy);
      return l > 0.1 ? { x: dx / l, y: dy / l } : null;
    };
    /** N.º de brazos DISTINTOS que llegan a la punta (ramales rci con un extremo ahí). El codo
     *  es de 2 brazos; con 3+ el símbolo correcto es la tee y no se estampa ningún codo.
     *  Ej: montante partido en 2 + ramal horizontal → 3 → tee. */
    const brazosEn = (pt: number[]): number => {
      const brazos: Array<{ x: number; y: number }> = [];
      for (const rm of engine.ramales) {
        if (rm.net !== 'rci' || !rm.pts || rm.pts.length < 2) continue;
        for (const k of [0, rm.pts.length - 1]) {
          if (Math.hypot(rm.pts[k][0] - pt[0], rm.pts[k][1] - pt[1]) >= TOL_CODO) continue;
          const d = dirDeVertice(rm, k);
          // Misma dirección = mismo brazo; la OPUESTA es otro brazo (una tee tiene arriba y abajo).
          if (d && !brazos.some((b) => b.x * d.x + b.y * d.y >= 0.98)) brazos.push(d);
        }
      }
      return brazos.length;
    };
    for (const idx of [0, r.pts.length - 1]) {
      const slot = idx === 0 ? 'accesorioInicio' : 'accesorioFin';
      if (r[slot]) continue; // el extremo ya lleva accesorio (rociador de cabeza, tee…): no se pisa
      const dPropia = dirDeVertice(r, idx);
      if (!dPropia) continue;
      const pt = r.pts[idx];
      if (brazosEn(pt) !== 2) continue; // tee (3+ brazos) o punta suelta: no es codo
      /* Un montante/gabinete ocupando el punto: cada ramal termina en él, NO es un codo
       * (mismo criterio que unirEsquina en rciCornerMerge; tolerancia = área del glifo). */
      if (bajanteEnPunto(engine, pt, { net: 'rci' })) continue;
      for (const o of engine.ramales) {
        if (o.id === r.id || o.net !== 'rci' || !o.pts || o.pts.length < 2) continue;
        const li = o.pts.length - 1;
        for (const oi of [0, li]) {
          if (Math.hypot(o.pts[oi][0] - pt[0], o.pts[oi][1] - pt[1]) >= TOL_CODO) continue;
          const dOtra = dirDeVertice(o, oi);
          if (!dOtra) continue;
          // Colineales (misma recta) NO son codo — la esquina exige un cambio de dirección.
          if (Math.abs(dOtra.x * dPropia.x + dOtra.y * dPropia.y) >= 0.98) continue;
          r[slot] = 'codo90rc';
          const oSlot = oi === 0 ? 'accesorioInicio' : 'accesorioFin';
          if (!o[oSlot]) o[oSlot] = 'codo90rc';
        }
        if (r[slot]) break;
      }
    }
  }
  // Llegada al CENTRO de una caja: SIN propagación de diámetros (ni herencia ramal-ramal ni
  // propagarSanDiametroAguasAbajo) — orig. usuario. SIN return temprano: el tail (activeRamal
  // = null, selId, markDirty, modal) DEBE correr o el Enter "no termina" el trazo.
  if (!llegaACaja) {
    // Herencia de diámetro DIRECCIONAL: un ramal/tributario NUEVO sin diámetro SOLO adopta
    // de sus ALIMENTADORES (ramales cuya descarga cae sobre él) y solo empuja el suyo a sus
    // RECEPTORES. El máximo ciego en ambas direcciones creaba 4"/2" fantasma en trazos que
    // ENTREGAN (el usuario pide nacer vacío) y lo empujaba de vuelta al alimentador pequeño.
    // Tras borrar un segmento del brazo de una yee doble y redibujarlo, la pieza
    // nueva nacía sin diámetro y disparaba "Diámetros pendientes" (orig. usuario) — ese caso
    // es receptor y sigue heredando. Nunca sobreescribe un diámetro explícito.
    if (r.pts && r.pts.length >= 2) {
      const epsD = [r.pts[0], r.pts[r.pts.length - 1]];
      const TOL_D = 2.0;
      const touching = engine.ramales.filter(
        (o) =>
          o.id !== r.id &&
          o.net === r.net &&
          o.pts &&
          o.pts.length >= 2 &&
          (o.pts.some((p) => epsD.some((e) => Math.hypot(p[0] - e[0], p[1] - e[1]) < TOL_D)) ||
            epsD.some((e) => distToPolyline(e, o.pts) < TOL_D)),
      );
      const feeders = touching.filter((o) => {
        const d = ramalDischargeEnd(o);
        return !!d && distToPolyline(d, r.pts) < TOL_D && ramalContinuesPast(r, d, TOL_D);
      });
      if (!r.diametro || diametroBornDefault) {
        let inherited = r.diametro || '';
        for (const o of feeders)
          if (o.diametro) inherited = maxDiametroLabel(inherited, o.diametro);
        if (inherited && inherited !== r.diametro) r.diametro = inherited;
      }
      if (r.diametro) {
        const rd = ramalDischargeEnd(r);
        for (const o of touching) {
          if (o.diametro || feeders.includes(o) || !rd) continue;
          // Solo receptores: el trazo empuja a quien recibe de él (y continúa), nunca de
          // vuelta al que lo alimenta.
          if (distToPolyline(rd, o.pts) < TOL_D && ramalContinuesPast(o, rd, TOL_D))
            o.diametro = r.diametro;
        }
      }
      // San: el trazo nuevo (o el diámetro que heredó) propaga el mayor aguas abajo — la cadena
      // receptora (ramales y tributarios) se ajusta al mayor de sus llegadores (orig. usuario).
      if (r.net === 'san' || r.net === 'll')
        propagarSanDiametroAguasAbajo(engine.ramales, r.id, engine.bajantes);
    }
  }
  return true;
}
