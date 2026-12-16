import { NETS } from './PlanoState.ts';
import type { PlanoRamal, PlanoBajante } from './PlanoState.ts';
import type { IPlanoEngineCore } from './PlanoState.ts';
import { indicesDeMotor } from './engineIndices.ts';
import {
  CELDA_INDICE,
  claveCelda,
  buscarDestinoExtremo,
  type ContextoDestinoExtremo,
  type RefVerticeRamal,
} from './endpointTarget.ts';
import { ACC_ABBR } from '../../utils/accessoryAbbreviations.ts';
import { APARATOS_DEF } from '../../constants/engineeringDataFixtures.ts';

/** Empareja los dos lados de un codo reventilado: la punta de un ramal de
 *  vent (Ventilación) apoyada sobre un punto de un ramal de san (Sanitaria).
 *  Mover un lado arrastra al otro, porque es la misma unión. Ej: punta a 0.3 de un punto de la Sanitaria → devuelve ese punto. */
export function findCodoReventiladoLinks(
  engine: IPlanoEngineCore,
  ramal: PlanoRamal,
  ptIdx: number,
): { id: string; ptIdx: number }[] {
  const pt = ramal.pts[ptIdx];
  if (!pt) return [];
  const links: { id: string; ptIdx: number }[] = [];
  const isEndpoint = ptIdx === 0 || ptIdx === ramal.pts.length - 1;

  if (ramal.net === 'vent' && isEndpoint) {
    for (const other of engine.ramales) {
      if (other.net !== 'san' || !other.pts?.length) continue;
      for (let i = 0; i < other.pts.length; i++) {
        if (Math.hypot(other.pts[i][0] - pt[0], other.pts[i][1] - pt[1]) < 0.5) {
          links.push({ id: other.id, ptIdx: i });
        }
      }
    }
  } else if (ramal.net === 'san') {
    for (const other of engine.ramales) {
      if (other.net !== 'vent' || !other.pts?.length) continue;
      [0, other.pts.length - 1].forEach((oi) => {
        if (Math.hypot(other.pts[oi][0] - pt[0], other.pts[oi][1] - pt[1]) < 0.5) {
          links.push({ id: other.id, ptIdx: oi });
        }
      });
    }
  }
  return links;
}

/** Quita de recibeDeIds (ramales que llegan al bajante) y alimentaIds (ramales que salen del bajante) los ramales que ya no tocan su posición visible (a más de 0.5) o ya no existen, para no contar conexiones falsas; las asociaciones manuales se conservan.
 *  Ej: último punto a 3 unidades de plano del bajante → sale de la lista. */
export function podarReferenciasStaleDeBajantes(engine: IPlanoEngineCore): void {
  const lvlLabel = engine.nivelActual?.label ?? '';
  // id→ramal de UNA pasada: antes cada id pendiente hacía `engine.ramales.find` y la poda era
  // O(B·R). indicesDeMotor conserva el primero por id, igual que el find original.
  const ramalesPorId = indicesDeMotor(engine).ramales;
  for (const b of engine.bajantes) {
    if (b.tipo === 'canal') continue;
    const code = b.code || b.id;
    // La posición desplazada depende solo del bajante: se calcula una vez, no por extremo.
    const disp = b.desplazamientos?.[lvlLabel] || {};
    const pos = { x: b.x + (disp.dx || 0), y: b.y + (disp.dy || 0) };
    const toca = (r: PlanoRamal, idx: number): boolean => {
      const pt = (r.pts || [])[idx];
      return !!pt && Math.hypot(pt[0] - pos.x, pt[1] - pos.y) <= 0.5;
    };
    // Asociaciones A MANO (checkbox menú/panel): sin respaldo geométrico — la poda no las toca.
    const manual = new Set(b.asocManual || []);
    if (b.recibeDeIds?.length) {
      b.recibeDeIds = b.recibeDeIds.filter((rid) => {
        if (manual.has(rid)) return true;
        const r = ramalesPorId.get(rid);
        // Ramal de canal: asociación EXPLÍCITA escrita por moverAsociacionCanal (no usa
        // fin ni toque geométrico) — la poda no la toca.
        if (r && (r as unknown as { esCanalId?: string }).esCanalId) return true;
        return !!r && r.fin === code && toca(r, (r.pts || []).length - 1);
      });
    }
    if (b.alimentaIds?.length) {
      b.alimentaIds = b.alimentaIds.filter((rid) => {
        if (manual.has(rid)) return true;
        const r = ramalesPorId.get(rid);
        if (r && (r as unknown as { esCanalId?: string }).esCanalId) return true;
        return !!r && r.ini === code && toca(r, 0);
      });
    }
  }
}

/** Último valor que la detección automática escribió en ini/fin de cada ramal
 *  (solo en memoria), para reemplazar solo lo automático y nunca pisar lo
 *  digitado. Ej: si puso ini 'BAN1', ese valor queda marcado como automático. */
const autoAsignado = new WeakMap<object, { ini?: string; fin?: string }>();

/** Reconecta las tuberías a los bajantes por geometría: si la punta de RAF1 cae donde está BAN1,
 *  quedan unidos. Corre en cada cambio del dibujo y descarta lo que ya no se toca.
 *  Ej: tras arrastrar una tubería hasta un bajante, ambos quedan unidos sin marcarlo a mano. */
export function autoDetectRamalConnections(engine: IPlanoEngineCore): void {
  const lvlLabel = engine.nivelActual?.label ?? '';
  const ACC_LABELS = ACC_ABBR;

  // Índice LOCAL por llamada: la detección corre en cada edición y también desde rutas que
  // REEMPLAZAN la geometría sin avanzar `_revFrame` (deshacer, cargar piso), donde un índice
  // cacheado por revisión (frameIndex) serviría puntos de un dibujo que ya no existe.
  // Construirlo cuesta O(puntos) y cada extremo pasa de O(B+R·P) a O(vecinos).
  const celdasVertices = new Map<string, RefVerticeRamal[]>();
  const ordenRamal = new Map<PlanoRamal, number>();
  engine.ramales.forEach((r, n) => {
    ordenRamal.set(r, n);
    (r.pts || []).forEach((p, i) => {
      const k = claveCelda(Math.floor(p[0] / CELDA_INDICE), Math.floor(p[1] / CELDA_INDICE));
      const lista = celdasVertices.get(k);
      const ref = { r, i };
      if (lista) lista.push(ref);
      else celdasVertices.set(k, [ref]);
    });
  });
  // Los bajantes se indexan por su posición VISIBLE en el piso abierto (con desplazamientos).
  const posicionBajante = (b: PlanoBajante): { x: number; y: number } => {
    const disp = b.desplazamientos?.[lvlLabel] || {};
    return { x: b.x + (disp.dx || 0), y: b.y + (disp.dy || 0) };
  };
  const celdasBajantes = new Map<string, PlanoBajante[]>();
  const ordenBajante = new Map<PlanoBajante, number>();
  engine.bajantes.forEach((b, n) => {
    ordenBajante.set(b, n);
    const pos = posicionBajante(b);
    const k = claveCelda(Math.floor(pos.x / CELDA_INDICE), Math.floor(pos.y / CELDA_INDICE));
    const lista = celdasBajantes.get(k);
    if (lista) lista.push(b);
    else celdasBajantes.set(k, [b]);
  });
  // Catálogo de aparatos por id de UNA pasada (antes: APARATOS_DEF.find por extremo).
  const aparatoPorId = new Map<string, (typeof APARATOS_DEF)[number]>();
  for (const def of APARATOS_DEF) if (!aparatoPorId.has(def.id)) aparatoPorId.set(def.id, def);

  // Nombres PROPIOS ya definidos en puntos del plano (ini/fin digitados por el usuario en
  // OTRO ramal, nunca los autoescritos por esta detección ni etiquetas de ramal/bajante):
  // un extremo nuevo que cae en ese punto ADOPTA ese nombre («A ya estaba definido y los
  // dos ramales de la imagen deben asignarse A y B», orig. usuario) en vez de la etiqueta
  // del vecino. El digitado del propio ramal manda vía el resolver de abajo.
  const abbrsAuto = new Set(Object.values(ACC_LABELS).map((v) => String(v).toUpperCase()));
  const etiquetasRamal = new Set<string>();
  for (const o of engine.ramales) {
    if (o.label) etiquetasRamal.add(o.label);
    if (o.id) etiquetasRamal.add(o.id);
  }
  const nombresDefinidos: { x: number; y: number; nombre: string; ref: PlanoRamal }[] = [];
  for (const o of engine.ramales) {
    if (!o.pts || o.pts.length < 2) continue;
    const autoPrev = autoAsignado.get(o) ?? {};
    const slots: Array<{ slot: 'ini' | 'fin'; txt: string | undefined; pt: number[] }> = [
      { slot: 'ini', txt: o.ini, pt: o.pts[0] },
      { slot: 'fin', txt: o.fin, pt: o.pts[o.pts.length - 1] },
    ];
    for (const s of slots) {
      const txt = String(s.txt || '').trim();
      if (!txt || txt === autoPrev[s.slot]) continue;
      if (abbrsAuto.has(txt.toUpperCase())) continue;
      if (etiquetasRamal.has(txt)) continue;
      if (engine.bajantes.some((b) => (b.code || b.id) === txt)) continue;
      nombresDefinidos.push({ x: s.pt[0], y: s.pt[1], nombre: txt, ref: o });
    }
  }

  const ctxDestino: ContextoDestinoExtremo = {
    celdasBajantes,
    posicionBajante,
    ordenBajante,
    nombresDefinidos,
    celdasVertices,
    ordenRamal,
  };

  for (const r of engine.ramales) {
    const pts = r.pts || [];
    if (pts.length < 2) continue;

    const pStart = pts[0];
    const pEnd = pts[pts.length - 1];

    const accIni = r.accesorioInicio;
    const appIni = r.aparatoInicio;
    let tStart = null;
    if (appIni) {
      const def = aparatoPorId.get(appIni);
      const name = def ? def.sigla.replace(':', '').trim() : appIni;
      tStart = { code: name.toUpperCase(), isAcc: true, ref: null };
    } else if (accIni) {
      const name = ACC_LABELS[accIni] || accIni;
      tStart = { code: name.toUpperCase(), isAcc: true, ref: null };
    } else {
      // Iniciar un trazo en CUALQUIER bajante está permitido (pedido explícito del usuario):
      // sin descarte por direccion — el inicio se asocia vía alimentaIds en finishRamal.
      tStart = buscarDestinoExtremo(r, pStart, ctxDestino);
    }

    const accFin = r.accesorioFin;
    const appFin = r.aparatoFin;
    let tEnd = null;
    if (appFin) {
      const def = aparatoPorId.get(appFin);
      const name = def ? def.sigla.replace(':', '').trim() : appFin;
      tEnd = { code: name.toUpperCase(), isAcc: true, ref: null };
    } else if (accFin) {
      const name = ACC_LABELS[accFin] || accFin;
      tEnd = { code: name.toUpperCase(), isAcc: true, ref: null };
    } else {
      tEnd = buscarDestinoExtremo(r, pEnd, ctxDestino);
    }

    let newIni = r.ini || '';
    let newFin = r.fin || '';

    if (tStart && tEnd && tStart.ref && tEnd.ref) {
      const refS = tStart.ref;
      const refE = tEnd.ref;
      const isStartCont = refS.tipo === 'contador';
      const isStartMon = refS.tipo === 'montante';
      const isEndCont = refE.tipo === 'contador';
      const isEndMon = refE.tipo === 'montante';

      if ((isStartCont && isEndMon) || (isStartMon && isEndCont)) {
        newIni = isStartCont ? tStart.code : tEnd.code;
        newFin = isStartMon ? tStart.code : tEnd.code;
      } else {
        newIni = tStart.code;
        newFin = tEnd.code;
      }
    } else {
      if (tStart) newIni = tStart.code;
      else newIni = '';
      if (tEnd) newFin = tEnd.code;
      else newFin = '';
    }

    // Lo DIGITADO manda: solo se reemplaza un valor vacío o el que puso esta misma
    // detección (marcador en memoria). Un texto del usuario sobrevive cambios y recargas.
    const auto = autoAsignado.get(r) ?? {};
    const resolver = (actual: string | undefined, previo: string | undefined, nuevo: string) => {
      const valor = actual || '';
      return valor && valor !== previo ? valor : nuevo;
    };
    const ini = resolver(r.ini, auto.ini, newIni);
    const fin = resolver(r.fin, auto.fin, newFin);
    if (r.ini !== ini || r.fin !== fin) {
      r.ini = ini;
      r.fin = fin;
    }
    // Se recuerda SOLO lo que coincide con lo calculado (lo demás es del usuario). El nombre
    // ADOPTADO de un nodo definido (esDefinido) NO se anota como auto: queda como propio en
    // todos los ramales del punto y sobrevive aunque se borre el ramal que lo traía
    // primero (orig. usuario: borrar un ramal no borra la etiqueta del nodo definido).
    autoAsignado.set(r, {
      ini: !tStart?.esDefinido && r.ini === newIni ? newIni : undefined,
      fin: !tEnd?.esDefinido && r.fin === newFin ? newFin : undefined,
    });
  }
}

/** Conecta cada contador con la red pública más cercana de su red (af (Agua Fria)
 *  o ac (Agua Caliente)), creando el ramal que los une si falta, para que ningún
 *  medidor quede suelto. Ej: contador sin ramal de entrada → se crea bloqueado. */
export function ensureRpCntRamal(engine: IPlanoEngineCore): void {
  const nets = ['af', 'ac'];
  for (const netId of nets) {
    const contadores = engine.bajantes.filter((b) => b.tipo === 'contador' && b.net === netId);
    for (const cnt of contadores) {
      const rps = engine.bajantes.filter((b) => b.tipo === 'red_publica' && b.net === netId);
      if (rps.length === 0) continue;
      let nearestRP = rps[0];
      let minDist = Infinity;
      for (const rp of rps) {
        const d = Math.hypot(rp.x - cnt.x, rp.y - cnt.y);
        if (d < minDist) {
          minDist = d;
          nearestRP = rp;
        }
      }
      const rpId = nearestRP.code || nearestRP.id;
      const cntId = cnt.code || cnt.id;
      const alreadyConnected = engine.ramales.some(
        (r) =>
          r.net === netId &&
          ((r.ini === rpId && r.fin === cntId) || (r.ini === cntId && r.fin === rpId)),
      );
      if (alreadyConnected) continue;
      const net = NETS.find((n) => n.id === netId);
      const pfx = net ? net.lbl : 'R';
      if (!engine._netCounts[netId]) engine._netCounts[netId] = { ramal: 0, tributario: 0 };
      engine._netCounts[netId].ramal++;
      const ramCnt = engine._netCounts[netId].ramal;
      const ramId = pfx + ramCnt;
      engine.ramales.push({
        id: ramId,
        net: netId,
        _net: netId,
        tipo: 'ramal',
        padre: null,
        pts: [
          [nearestRP.x, nearestRP.y],
          [cnt.x, cnt.y],
        ],
        totalL: +engine.pxToM(Math.hypot(cnt.x - nearestRP.x, cnt.y - nearestRP.y)).toFixed(3),
        label: pfx + ramCnt,
        ini: rpId,
        fin: cntId,
        piso: String(engine.nivelActual?.n ?? ''),
        dz: '',
        uc: 0,
        labelX: (nearestRP.x + cnt.x) / 2,
        labelY: (nearestRP.y + cnt.y) / 2,
        labelAngle: 0,
        material: '',
        diametro: '',
        pendiente: 1.5,
        bloqueado: true,
      });
    }
  }
}
