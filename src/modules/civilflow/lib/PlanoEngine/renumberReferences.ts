import type { IPlanoEngineCore } from './PlanoState.ts';
import {
  ldesvioIdFor,
  renameBajanteAcrossFloorReferences,
} from '../../utils/associateBajanteAcrossFloors';

/** Actualiza, en el mismo orden de siempre, las referencias de un tronco renumerado:
 *  el padre y el rótulo T{n}{viejo} de sus tributarios, los rótulos T{n}{viejo} de
 *  tributarios separados por un split (division) y los pares mergesFrom (genealogia
 *  del split: anfitrion + entrantes) que apunten al id viejo. Ej: RAF3 pasa a RAF2 y
 *  T1RAF3 queda T1RAF2. */
export function actualizarReferenciasDeTroncoRenumerado(
  engine: IPlanoEngineCore,
  oldId: string,
  newId: string,
): void {
  // Actualizar padre y label de tributarios que apuntaban al viejo id
  engine.ramales
    .filter((t) => t.padre === oldId)
    .forEach((t) => {
      t.padre = newId;
      // Label T{n}{oldId} -> T{n}{newId}
      const m = t.label.match(/^T(\d+)(.+)$/);
      if (m && m[2] === oldId) {
        t.label = `T${m[1]}${newId}`;
      } else if (t.label.endsWith(oldId)) {
        t.label = t.label.slice(0, -oldId.length) + newId;
      }
    });
  // Tributarios cuyo label es T{n}{oldId} aunque su padre ya no sea oldId (por split), también deben renombrarse
  engine.ramales
    .filter((t) => t.tipo === 'tributario' && t.label.endsWith(oldId) && t.padre !== newId)
    .forEach((t) => {
      const m = t.label.match(/^T(\d+)(.+)$/);
      if (m && m[2] === oldId) {
        // Solo si el sufijo es exactamente oldId y el prefijo es T{n}
        // Verificar que el ramal padre actual tenga como raíz el oldId (vía rootTributarioLabel)
        // Para no renombrar tributarios de otros troncos que casualmente terminan igual
        const curPadreLabel = t.padre
          ? engine.ramales.find((rr) => rr.id === t.padre)?.label || ''
          : '';
        if (curPadreLabel === oldId || curPadreLabel.endsWith(oldId)) {
          t.label = `T${m[1]}${newId}`;
        }
      }
    });
  // Ítem 9/bug 1: un ramal renombrado puede ser parte de una DIVISIÓN (mergesFrom) — el
  // downstream de un split guarda [idUpstream, idDivisor]. Si se renombra cualquiera de ellos
  // sin migrar la referencia, el remerge posterior al borrar el divisor no encuentra el par
  // y el trazo queda partido en dos objetos (el bug reportado: "se borra solo uno de los
  // segmentos"). Se migran los mergesFrom de TODOS los ramales que apunten al id viejo.
  if (oldId !== newId) {
    for (const m of engine.ramales) {
      if (!m.mergesFrom) continue;
      m.mergesFrom = [
        m.mergesFrom[0] === oldId ? newId : m.mergesFrom[0],
        m.mergesFrom[1] === oldId ? newId : m.mergesFrom[1],
      ];
    }
  }
}

/** Arrastra todas las referencias de un bajante o montante renumerado, en el orden de
 *  siempre: ramal Ldesvio (LD_, ramal desvio entrepisos) y extremos ini/fin de la red,
 *  punteros descargaEnId/origenId entre pisos, desplazamientos del propio elemento,
 *  fantasmas XFG (fantasma entrepisos) y por último el guardado de los otros pisos.
 *  `oldCode`/`newCode` solo aplican a montantes (la creacion escribe el codigo en
 *  ini/fin); sin ellos el comportamiento es el de bajantes. Ej: BAN3 pasa a BAN2 y
 *  el LD_BAN3 y el puntero `piso|BAN3` quedan apuntando a BAN2. */
export function actualizarReferenciasDeBajanteRenumerado(
  engine: IPlanoEngineCore,
  opts: {
    bajante: IPlanoEngineCore['bajantes'][number];
    netId: string;
    thisPlanId: string;
    oldId: string;
    newId: string;
    oldCode: string;
    newCode: string;
  },
): void {
  const { bajante: b, netId, thisPlanId, oldId, newId, oldCode, newCode } = opts;
  // Al renumerar un bajante cambia su id, y TODAS las referencias a ese id (el ramal Ldesvio,
  // el fantasma del otro piso, los punteros descargaEnId/origenId) se buscan por el id viejo.
  // Si no se actualizan todas juntas, la asociación entre pisos queda huérfana para siempre:
  // cada búsqueda posterior usa el id NUEVO y nunca encuentra las referencias viejas.
  const oldLd = ldesvioIdFor(oldId);
  const newLd = ldesvioIdFor(newId);
  const oldPointer = `${thisPlanId}|${oldId}`;
  const newPointer = `${thisPlanId}|${newId}`;
  // Motor: extremos de ramal (la creación escribe el CÓDIGO en ini/fin; también por id
  // por si el doc viene de una era sin sufijo de red) y punteros de asociación.
  for (const r of engine.ramales) {
    if (r.net !== netId) continue;
    if (r.id === oldLd) r.id = newLd;
    if (oldCode && r.ini === oldCode) r.ini = newCode;
    if (oldCode && r.fin === oldCode) r.fin = newCode;
    if (r.ini === oldId) r.ini = newId;
    if (r.fin === oldId) r.fin = newId;
  }
  for (const other of engine.bajantes) {
    if (other.descargaEnId === oldPointer) other.descargaEnId = newPointer;
    if (other.origenId === oldPointer) other.origenId = newPointer;
  }
  if (b.desplazamientos) {
    for (const lvlKey of Object.keys(b.desplazamientos)) {
      if (b.desplazamientos[lvlKey]?.Ldesvio === oldLd) {
        b.desplazamientos[lvlKey] = { ...b.desplazamientos[lvlKey], Ldesvio: newLd };
      }
    }
  }
  for (const g of engine.crossFloorGhosts) {
    if (g.sourcePlanId === thisPlanId && g.sourceBajanteId === oldId) {
      g.sourceBajanteId = newId;
      g.id = `XFG_${newId}_${thisPlanId}`;
    }
    if (g.targetBajanteId === oldId) g.targetBajanteId = newId;
  }
  // También hay que actualizar el storage de los OTROS pisos (no están cargados en memoria,
  // así que los parches de arriba no los alcanzan) — se hace piso por piso leyendo y
  // reescribiendo sus datos guardados.
  renameBajanteAcrossFloorReferences(thisPlanId, oldId, newId);
}

/** Actualiza las referencias en memoria de un ramal renombrado por renameRamalId: su
 *  propio id, el padre, los pares mergesFrom (genealogia del split: anfitrion + entrantes)
 *  y los extremos ini/fin de los demás ramales, los recibeDeIds (ramales que llegan del
 *  bajante) y descargaEnId de los bajantes, y la seleccion si apuntaba al id viejo.
 *  Ej: RAC3 pasa a RAC7 y todo lo que apuntaba a RAC3 apunta a RAC7. */
export function actualizarReferenciasDeRamal(
  engine: IPlanoEngineCore,
  oldId: string,
  newId: string,
  oldLabel?: string,
): void {
  const replaceRef = (v: string | null | undefined): string | null | undefined => {
    if (v == null) return v;
    if (v === oldId || (oldLabel && v === oldLabel)) return newId;
    if (v.endsWith('|' + oldId)) return v.slice(0, v.length - oldId.length) + newId;
    if (oldLabel && v.endsWith('|' + oldLabel))
      return v.slice(0, v.length - oldLabel.length) + newId;
    return v;
  };
  for (const r of engine.ramales) {
    if (r.id === oldId) {
      r.id = newId;
      continue;
    }
    if (r.padre === oldId) r.padre = newId;
    if (r.mergesFrom)
      r.mergesFrom = [
        r.mergesFrom[0] === oldId ? newId : r.mergesFrom[0],
        r.mergesFrom[1] === oldId ? newId : r.mergesFrom[1],
      ];
    if (r.ini === oldId) r.ini = newId;
    if (r.fin === oldId) r.fin = newId;
  }
  for (const b of engine.bajantes) {
    if (b.recibeDeIds?.includes(oldId))
      b.recibeDeIds = b.recibeDeIds.map((x) => (x === oldId ? newId : x));
    if (b.descargaEnId) {
      const nd = replaceRef(b.descargaEnId);
      if (nd !== undefined) b.descargaEnId = nd;
    }
  }
  if (engine.selId === oldId) engine.selId = newId;
}
