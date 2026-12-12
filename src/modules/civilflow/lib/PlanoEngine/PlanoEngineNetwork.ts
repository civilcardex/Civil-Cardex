import { NETS } from './PlanoState.ts';
import type { PlanoRamal, PlanoBajante } from './PlanoState.ts';
import type { IPlanoEngineCore } from './PlanoState.ts';
import { invalidarIndiceGeometria } from './renderers/frameIndex.ts';
import { indicesDeMotor } from './engineIndices.ts';
import { esBomba, esVertical } from './nodeTypes.ts';
import {
  CELDA_INDICE,
  claveCelda,
  buscarDestinoExtremo,
  type ContextoDestinoExtremo,
  type RefVerticeRamal,
} from './endpointTarget.ts';

export {
  _renumberRamales,
  _renumberBajantes,
  _renumberMontantes,
  _renumberAreas,
} from './networkRenumber.ts';
export { calcSanitaryAccessories, calcHydroAccessories } from './networkSanitary.ts';

/** Ramales y bajantes de UNA red con longitud, nº de segmentos, piso, tipo y
 *  diámetro o padre si aplica, para llenar las tablas de diseño sin recorrer
 *  el motor. Ej: RAF1 con 3 puntos entra con segs: 2. */
export function getElementsByNet(
  engine: IPlanoEngineCore,
  netId: string,
): Array<{
  type: string;
  id: string;
  label: string;
  totalL: number;
  segs: number;
  piso: string;
  tipo: string;
  padre?: string | null;
  pendiente?: number;
  diametro?: string;
}> {
  const items: Array<{
    type: string;
    id: string;
    label: string;
    totalL: number;
    segs: number;
    piso: string;
    tipo: string;
    padre?: string | null;
    pendiente?: number;
    diametro?: string;
  }> = [];
  for (const r of engine.ramales) {
    if (r.net === netId) {
      items.push({
        type: 'ramal',
        id: r.id,
        label: r.label || r.id,
        totalL: r.totalL || 0,
        segs: r.pts ? Math.max(0, r.pts.length - 1) : 0,
        piso: r.piso || '',
        tipo: r.tipo || 'ramal',
        padre: r.padre || null,
        pendiente: r.pendiente,
        diametro: r.diametro,
      });
    }
  }
  for (const b of engine.bajantes) {
    if (b.net === netId) {
      items.push({
        type: 'bajante',
        id: b.id,
        label: b.code || b.id,
        totalL: b.totalL || 0,
        segs: 0,
        piso: b.piso || '',
        tipo: b.tipo || 'bajante',
        pendiente: b.pendiente,
        diametro: b.dNominal,
      });
    }
  }
  return items;
}

/** Muestra u oculta una red (el "ojo" de la barra de redes): capa de visibilidad,
 *  no borra nada — lo oculto sigue guardado y vuelve al quitar el ojo.
 *  Ej: ocultar la red Sanitaria la esconde sin borrarla. */
export function setNetHidden(engine: IPlanoEngineCore, netId: string, hidden: boolean): void {
  if (hidden) engine._hiddenNets.add(netId);
  else engine._hiddenNets.delete(netId);
  // _hiddenNets entra en la firma del índice 2D y este cambio NO pasa por markDirty: sin
  // avanzar la revisión aquí, ocultar/mostrar una red dejaría el índice (y el hit-testing)
  // con la geometría anterior.
  const eng = engine as IPlanoEngineCore & { _revFrame?: number };
  eng._revFrame = (eng._revFrame ?? 0) + 1;
  engine.render();
}

/** Pone o quita el candado de una red: bloquea el dibujo pero deja el plano legible.
 *  Ej: la red de gas se puede ver sin poder modificarla mientras se revisa la sanitaria. */
export function setNetLocked(engine: IPlanoEngineCore, netId: string, locked: boolean): void {
  if (locked) engine._lockedNets.add(netId);
  else engine._lockedNets.delete(netId);
  engine.render();
}

/** Borra ramales, bajantes, áreas y fantasmas de una red, purga los conteos
 *  guardados de sus ids y vacía anotaciones y cotas, para que un id reutilizado
 *  nazca sin carga vieja. Ej: al borrar la red Sanitaria, sus contadores quedan en 0. */
export function clearNet(engine: IPlanoEngineCore, netId: string): void {
  // Purga conteos de TODOS los ramales/bajantes de la red antes de soltarlos — mismo motivo
  // que el borrado individual: el id puede reutilizarse y el trazo nuevo nacería con UDs viejas.
  purgarEstadoRamalesBorrados(engine, [
    ...engine.ramales.filter((r) => r.net === netId).map((r) => r.id),
    ...engine.bajantes.filter((b) => b.net === netId).map((b) => b.id),
  ]);
  engine.ramales = engine.ramales.filter((r) => r.net !== netId);
  engine.bajantes = engine.bajantes.filter((b) => b.net !== netId);
  engine.areas = engine.areas.filter((a) => a.net !== netId);
  // Los fantasmas entre pisos (y sus ramales conector Ldesvio) pertenecen a la MISMA red que su
  // bajante origen — limpiar esa red deja líneas punteadas apuntando a bajantes que ya no
  // existen. Se eliminan juntos para que ningún fantasma obsoleto sobreviva a su padre.
  engine.crossFloorGhosts = engine.crossFloorGhosts.filter((g) => g.net !== netId);
  if (engine.selectedGhostId) {
    const stillExists = engine.crossFloorGhosts.find((g) => g.id === engine.selectedGhostId);
    if (!stillExists) {
      engine.selectedGhostId = null;
      engine._isGhostSel = false;
      engine._emitSelect(null);
    }
  }
  if (engine.textAnnots) engine.textAnnots.length = 0;
  if (engine.dims) engine.dims.length = 0;
  engine._netCounts[netId] = { ramal: 0, tributario: 0 };
  engine.activeRamal = null;
  if (engine.selId) {
    const stillExists =
      engine.ramales.find((r) => r.id === engine.selId) ||
      engine.bajantes.find((b) => b.id === engine.selId);
    if (!stillExists) {
      engine.selId = null;
      engine._emitSelect(null);
    }
  }
  // La geometría de la red murió: la revisión del índice 2D sube ANTES del render de arriba —
  // el _markDirty de abajo también la avanza, pero llega DESPUÉS de ese render (el índice
  // viejo habría servido los puntos de conexión de la red borrada durante este frame).
  invalidarIndiceGeometria(engine);
  engine.render();
  engine._markDirty();
}

/** Define de qué tubería cuelga el próximo tributario que se dibuje (solo tiene efecto con la
 *  herramienta Tributario activa). Ej: con RAF1 elegido, el tributario que tracemos se numerará
 *  T1 y desembocará en RAF1. */
export function setPadreTributario(engine: IPlanoEngineCore, ramalId: string | null): void {
  if (engine.tipoTramo !== 'tributario') return;
  // Ítem 10: el padre puede ser un ramal principal o un tributario existente (tributario
  // anidado) — cualquier ramal de la red activa.
  const padre = engine.ramales.find((r) => r.id === ramalId && r.net === engine.activeNet);
  engine.padreTributario = padre ? padre.id : null;
  engine.render();
}

export function getPadreTributario(engine: IPlanoEngineCore): PlanoRamal | null {
  if (!engine.padreTributario) return null;
  return (engine.ramales.find((r) => r.id === engine.padreTributario) as PlanoRamal) || null;
}

/** Tuberías de la red activa a las que se puede colgar un tributario: todas,
 *  principales y tributarios, para permitir tributarios anidados.
 *  Ej: con la red Sanitaria activa, incluye los tributarios ya dibujados. */
export function getRamalesPadre(engine: IPlanoEngineCore): PlanoRamal[] {
  // Ítem 10: candidatos a padre = TODOS los ramales de la red activa (principales y
  // tributarios), para permitir tributarios anidados.
  return engine.ramales.filter((r) => r.net === engine.activeNet) as unknown as PlanoRamal[];
}

/** Fija material, diámetro y pendiente por defecto de la próxima tubería que se
 *  dibuje, para no repetirlos en cada ramal nuevo; lo no indicado queda vacío o 0.
 *  Ej: setRamalDefaults(engine, { diametro: '1/2"', pendiente: 2 }). */
export function setRamalDefaults(
  engine: IPlanoEngineCore,
  d: Partial<{
    material: string;
    diametro: string;
    pendiente: number;
    requiereMaterial: boolean;
  }> | null,
): void {
  engine._ramalDefaults = {
    material: d?.material || '',
    diametro: d?.diametro || '',
    pendiente: typeof d?.pendiente === 'number' ? d.pendiente : 0,
    requiereMaterial: d?.requiereMaterial,
  };
}

/** Qué bajantes se ven como FANTASMA en el piso abierto: los de otro piso que atraviesan esta
 *  altura, dibujados punteados para saber por dónde pasa la tubería sin salir a dibujarla.
 *  Ej: viendo el sótano, se ve punteado el BAN2 del primer piso que pasa por allí. */
export function getBajantesFantasma(engine: IPlanoEngineCore): PlanoBajante[] {
  if (!engine.nivelActual) return [];
  const npt = engine.nivelActual.npt || 0;
  const lvl = engine.nivelActual.label || '';
  // El primer npt SUPERIOR al piso abierto es el mismo para todos los bajantes: se calcula
  // UNA vez (antes: filter+sort de nptLevels POR bajante dentro del filter).
  const superior = engine.nptLevels
    .filter((l) => (l.npt || 0) > npt)
    .sort((a, b) => (a.npt || 0) - (b.npt || 0))[0]?.npt;
  return engine.bajantes.filter((b) => {
    /* Lista blanca: solo verticales (bajante/montante) tienen fantasma entre pisos —
     * cajas, gabinetes, canales y equipos puntuales nunca (ped. usuario). Excepción: la
     * bomba con desplazamiento en este piso (anillo de desvío bomba→bajante superior que
     * graba sincronizarDesvioBomba) sí aparece como fantasma en ese piso. */
    if ((esVertical(b) || esBomba(b)) && b.desplazamientos?.[lvl]) return true;
    if (!esVertical(b)) return false;
    const base = Math.min(b.nptBase || 0, b.nptCima || 0);
    const cima = Math.max(b.nptBase || 0, b.nptCima || 0);
    if (npt >= base && npt <= cima) {
      // No mostrar el fantasma de dirección en el nivel del propio padre
      if (b.pisoBase === lvl) return false;
      return true;
    }
    if (superior === undefined) return false;
    // Un bajante que pertenece a ESTE piso (pisoBase = nivel actual) nunca es su propio
    // fantasma — renderBajantes ya dibuja su círculo y etiqueta. Sin este guard, un bajante
    // COPIADO entre pisos conservaba los nptBase/nptCima del piso origen y esta rama lo
    // listaba como fantasma: doble etiqueta (BAN1 Sube + BAN1 Baja) hasta editarlo a mano
    // (orig. usuario). Las otras dos ramas ya tienen su guard equivalente.
    if (b.pisoBase === lvl) return false;
    return b.nptBase === superior || b.nptCima === superior;
  }) as unknown as PlanoBajante[];
}

import { ACC_ABBR } from '../../utils/accessoryAbbreviations.ts';
import { APARATOS_DEF } from '../../constants/engineeringDataFixtures.ts';
import { purgarEstadoRamalesBorrados } from './deleteCascade.ts';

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
