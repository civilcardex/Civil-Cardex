import { NETS, allocTributaryNumber, rootTributarioLabel } from './PlanoState.ts';
import type { PlanoRamal, PlanoArea, IPlanoEngineCore } from './PlanoState.ts';
import { _statusMsg } from './ramalMeasure.ts';
import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';
import { esCaja } from './bajanteRules.ts';
import { resolverDestinoBajante } from './ramalBajanteLink.ts';
import { esGabinete } from './nodeTypes.ts';
import { angleAtHalfLength } from './drawingAngles.ts';

import { reverseRamalEndpoints, permutarEtiquetasExtremos } from './ramalEndpoints.ts';
import { _calcPolyArea, _midpoint } from './drawingMeasurements.ts';
import {
  bumpBajanteToMaxRamal,
  followBajanteToMaxRamal,
  inchPartOfDiametro,
  maxDiametroLabel,
  ramalContinuesPast,
  ramalDischargeEnd,
  recomputeDownstreamDiameters,
} from './downstreamDiameters.ts';

export {
  _calcPolyArea,
  _midpoint,
  bumpBajanteToMaxRamal,
  followBajanteToMaxRamal,
  inchPartOfDiametro,
  maxDiametroLabel,
  permutarEtiquetasExtremos,
  ramalContinuesPast,
  ramalDischargeEnd,
  recomputeDownstreamDiameters,
  reverseRamalEndpoints,
};

/** Nombre del próximo rótulo de la red activa: `<prefijo><n>` para ramales
 *  (RAF1, RAF2…) o `T<n><padre>` para un tributario, para que cada trazo nazca
 *  con su serie. Ej: padre RS1 con número 1 → 'T1RS1'. */
export function _nextLabel(engine: IPlanoEngineCore): string {
  const net = NETS.find((n) => n.id === engine.activeNet);
  const pfx = net ? net.lbl : 'R';
  if (engine.tipoTramo === 'tributario') {
    const padreLabel = rootTributarioLabel(engine.ramales, engine.padreTributario);
    return `T${allocTributaryNumber(engine, padreLabel)}${padreLabel}`;
  }
  const cnt =
    engine._netCounts[engine.activeNet]?.[
      engine.tipoTramo as keyof (typeof engine._netCounts)[string]
    ] || 0;
  return `${pfx}${cnt}`;
}

/** Descarta el ramal en curso sin guardarlo: deja activeRamal en null, repinta
 *  y marca el plano como cambiado, para que el trazo cancelado no quede a medias.
 *  Ej: cancelar un ramal recién empezado no lo agrega a la lista de ramales. */
export function cancelRamal(engine: IPlanoEngineCore): void {
  engine._yeeFlashKey = null;
  engine.activeRamal = null;
  engine._emitStatus(_statusMsg(engine));
  engine.render();
  engine._markDirty();
}

/** Descarta el área en curso sin guardarla: deja activeArea en null, repinta
 *  y avisa el estado, para que el polígono cancelado no quede a medias.
 *  Ej: cancelar antes de cerrar deja areas sin esa área. */
export function cancelArea(engine: IPlanoEngineCore): void {
  engine.activeArea = null;
  engine._emitStatus(_statusMsg(engine));
  engine.render();
}

/** Cierra el polígono del área en curso y lo guarda con su superficie en m²
 *  (mínimo 3 vértices; con menos lo descarta), rotulándola AREA<n> según su red.
 *  Ej: cerrar la primera área de una red la deja como AREA1 y seleccionada. */
export function finishArea(engine: IPlanoEngineCore): void {
  if (!engine.activeArea || engine.activeArea.pts.length < 3) {
    engine.activeArea = null;
    return;
  }
  const pts = engine.activeArea.pts;
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  // PUNTO 4: el borrar ya RENUMERA (compacta) — la creación es el consecutivo siguiente.
  // Numeración POR RED (orig. usuario): cada red lleva su propia serie AREA1..N.
  const netKey = engine.activeNet || '';
  const areaCnt = engine.areas.filter((a) => (a.net || '') === netKey).length + 1;
  const area: PlanoArea = {
    id: 'AR' + Date.now(),
    pts: pts.map((p) => [...p]),
    color: engine.activeArea.color || 'rgba(0,220,229,0.2)33',
    net: engine.activeNet,
    label: 'AREA' + areaCnt,
    labelX: cx,
    labelY: cy,
    labelAngle: 0,
    areaM2: _calcPolyArea(engine, pts),
  };
  engine.areas.push(area);
  engine.activeArea = null;
  engine.selId = area.id;
  engine._emitSelect(area);
  engine._emitStatus(_statusMsg(engine));
  engine.render();
  engine._markDirty();
}

/** Cambia la escala del plano (scaleM (escala metros por pixel)) y recalcula
 *  en metros la longitud de cada ramal, para que las medidas sigan a la escala.
 *  Ej: setScaleM(engine, 0.5) fija 0.5 y remide todos los ramales. */
export function setScaleM(engine: IPlanoEngineCore, v: string | number): void {
  engine.scaleM = parseFloat(String(v)) || 0.5;
  engine.ramales.forEach((r) => {
    r.totalL = 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [x1, y1] = r.pts[i],
        [x2, y2] = r.pts[i + 1];
      r.totalL += engine.pxToM(Math.hypot(x2 - x1, y2 - y1));
    }
    r.totalL = +r.totalL.toFixed(3);
  });
  engine.render();
}

/** Fija la escala de referencia sin recalcular las longitudes ya guardadas,
 *  para cambiar la referencia sin alterar medidas existentes.
 *  Ej: setDefinedScaleM(engine, 2) guarda 2 y repinta, sin tocar totalL. */
export function setDefinedScaleM(engine: IPlanoEngineCore, v: string | number): void {
  engine.definedScaleM = parseFloat(String(v)) || 0;
  engine.render();
}

/** Resultado de asociar los extremos de un ramal recién creado a bajantes:
 *  rechazo de la guard central, llegada a caja/gabinete y alerta a mostrar.
 *  Ej: `{ rejected: true, llegaACaja: false, alert: {...} }`. */
interface AssocBajanteResult {
  /** La guard central rechazó la conexión: el caller debe retirar el trazo y alertar. */
  rejected: boolean;
  /** Llegó al final del ramal a una caja o gabinete: sin propagación de diámetros. */
  llegaACaja: boolean;
  /** Alerta a mostrar si `rejected` (una sola: la primera infracción). */
  alert?: { title: string; msg: string };
}

/** Asocia un ramal NUEVO a bajantes con la guard central: llegada → fin + recibeDeIds (ramales que llegan al bajante); inicio → ini + alimentaIds (ramales que salen del bajante).
 *  El que sale adopta el dNominal del bajante si lo hay; el que llega conserva el suyo salvo que nazca sin diámetro explícito.
 *  Ej: ramal que nace en un bajante con dNominal '2"' → ini con su código y diámetro '2"'. */
export function asociarRamalABajantes(
  engine: IPlanoEngineCore,
  r: PlanoRamal,
  diametroBornDefault: boolean,
): AssocBajanteResult {
  let llegaACaja = false;
  let alert: AssocBajanteResult['alert'];
  let rejected = false;
  if (!r.pts || r.pts.length < 2) return { rejected, llegaACaja };
  const lastIdx = r.pts.length - 1;
  const lvl = engine.nivelActual?.label ?? '';
  const displacedFantasmaIds = new Set(
    (engine.getBajantesFantasma?.() ?? [])
      .filter((b) => {
        const disp = b.desplazamientos?.[lvl];
        return !!disp && (Math.abs(disp.dx) > 0.5 || Math.abs(disp.dy) > 0.5);
      })
      .map((b) => b.id),
  );
  for (const epIdx of [0, lastIdx]) {
    const isArrival = epIdx === lastIdx;
    const ep = r.pts[epIdx];
    const {
      bajante: baj,
      primerRechazo: firstCheck,
      hayCandidatos,
    } = resolverDestinoBajante(engine, r, ep, isArrival, displacedFantasmaIds, lvl);
    if (!baj) {
      // Regla central: misma red + tope de asociaciones (2 bajante / 1 caja) — antes de
      // escribir cualquier campo (ítems 1/9). Rechazo = NO se crea el trazo: la alerta
      // saliendo y el ramal quedando dibujado igualmente era el estado inválido.
      if (hayCandidatos) {
        if (firstCheck?.title && firstCheck.msg)
          alert = { title: firstCheck.title, msg: firstCheck.msg };
        rejected = true;
        break;
      }
      continue;
    }
    if (baj.recibeDeIds.includes(r.id) || baj.alimentaIds?.includes(r.id)) continue;
    // Diámetro según cómo se dibuja (orig. usuario): el ramal que SALE del bajante
    // (nace en pts[0]) adopta el dNominal del bajante; si el bajante aún no tiene, toma
    // el del ramal. El ramal que LLEGA conserva su diámetro y empuja al bajante al mayor
    // (nunca baja) — pero si nació sin diámetro explícito (default/empty), adopta el del
    // bajante, de modo que la Y doble converja sin alerta falsa.
    // CAJAS: sin adopción/empuje de diámetro — su dNominal se maneja por menú y no
    // participan en propagación (orig. usuario). Llegada a caja marca la bandera que
    // desactiva más abajo herencia y propagación de diámetros.
    const bornSinDiam = !r.diametro || diametroBornDefault;
    /* Cajas y GABINETES no participan en herencia/empuje de diámetro (ped. usuario):
     * el ramal conserva el suyo y el nodo no se toca. */
    const sinDiam = esCaja(baj) || esGabinete(baj);
    if (sinDiam) {
      if (isArrival) llegaACaja = true;
    } else if (isArrival) {
      if (bornSinDiam && baj.dNominal) r.diametro = baj.dNominal;
    } else if (baj.dNominal) {
      r.diametro = baj.dNominal;
    } else if (r.diametro) {
      baj.dNominal = r.diametro;
    }
    // 14.2 Y doble: laterales must be same diam (solo llegadas — 2 ramales que descargan).
    // Las cajas admiten N entradas y no son una Y física: el chequeo no aplica.
    if (isArrival && !sinDiam && baj.recibeDeIds.length === 1) {
      const existing = engine.ramales.find((x) => x.id === baj.recibeDeIds[0]);
      if (existing && existing.diametro && r.diametro) {
        const p1 = diamPulgFromLabel(existing.diametro);
        const p2 = diamPulgFromLabel(r.diametro);
        if (p1 > 0 && p2 > 0 && Math.abs(p1 - p2) > 0.01) {
          alert = {
            title: 'Diámetros no compatibles',
            msg: 'Los dos ramales que llegan a un mismo bajante (Y doble) deben tener el mismo diámetro en sus brazos laterales.',
          };
          rejected = true;
          break;
        }
      }
    }
    const bajCode = baj.code || baj.id;
    if (isArrival) {
      baj.recibeDeIds.push(r.id);
      r.fin = bajCode;
      if (!r.labelMoved) r.labelAngle = angleAtHalfLength(r.pts);
      // El bajante sigue al MAYOR de sus llegadores — nunca queda por debajo (misma regla
      // que bumpConnectedBajantes al editar).
      if (!sinDiam) {
        const bumped = bumpBajanteToMaxRamal(engine.ramales, baj.recibeDeIds, baj.dNominal || '');
        if (bumped) baj.dNominal = bumped;
      }
    } else {
      if (!baj.alimentaIds) baj.alimentaIds = [];
      baj.alimentaIds.push(r.id);
      r.ini = bajCode;
      // PUNTO 6 (orig. usuario): etiqueta PARALELA al trazo al asociar — sin tocar las
      // etiquetas movidas a mano por el usuario.
      if (!r.labelMoved) r.labelAngle = angleAtHalfLength(r.pts);
      // PUNTO 1 (orig. usuario): ramal que SALE de una CAJA — recortar el tramo interno al
      // BORDE de la caja, siguiendo la dirección que dibujó el usuario (sin mover el inicio
      // al punto medio del lado). Caja exterior = cuadro de 100 cm: semilado en px de plano.
      if (esCaja(baj)) {
        const next = r.pts[epIdx + 1] || r.pts[epIdx - 1];
        if (next) {
          const dx = next[0] - baj.x;
          const dy = next[1] - baj.y;
          const len = Math.hypot(dx, dy);
          if (len > 0.001) {
            const half = engine.cmToPlanePx(100) / 2;
            const ux = dx / len;
            const uy = dy / len;
            const t = half / Math.max(Math.abs(ux), Math.abs(uy));
            if (t < len) r.pts[epIdx] = [baj.x + ux * t, baj.y + uy * t];
          }
        }
      }
    }
  }
  return { rejected, llegaACaja, alert };
}
