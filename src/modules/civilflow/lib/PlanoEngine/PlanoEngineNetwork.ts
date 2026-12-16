import type { PlanoRamal, PlanoBajante } from './PlanoState.ts';
import type { IPlanoEngineCore } from './PlanoState.ts';
import { invalidarIndiceGeometria } from './renderers/frameIndex.ts';
import { esBomba, esVertical } from './nodeTypes.ts';
import { purgarEstadoRamalesBorrados } from './deleteCascade.ts';

export {
  _renumberRamales,
  _renumberBajantes,
  _renumberMontantes,
  _renumberAreas,
} from './networkRenumber.ts';
export { calcSanitaryAccessories, calcHydroAccessories } from './networkSanitary.ts';
export { setNetHidden, setNetLocked } from './networkVisibility.ts';
export {
  findCodoReventiladoLinks,
  podarReferenciasStaleDeBajantes,
  autoDetectRamalConnections,
  ensureRpCntRamal,
} from './networkConnections.ts';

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
