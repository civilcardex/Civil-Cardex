import { NETS } from './PlanoState.ts';
import type { IPlanoEngineCore } from './PlanoState.ts';
import {
  APARATOS_BY_TRAMO_KEY,
  APARATOS_HEREDADOS_KEY,
  APARATOS_HEREDADOS_TRIB_KEY,
  APARATOS_RESIDUO_BAK_KEY,
  BAJADAS_RECEPTORAS_KEY,
  HYDRO_DATA_STORAGE_KEY,
  GAS_ACC_KEY,
} from '../../constants/storage-keys.ts';
import { mezclarMax } from '../../utils/propagation/counting.ts';
import { isLdesvioRamalId } from '../../utils/associateBajanteAcrossFloors';
import { keyPlanSuffixOf, isPlanKeyFor, numDeBajante } from '../../utils/keys.ts';
import { EV_STORAGE } from '../../utils/fixtureEvents.ts';
import {
  construirAsignacionesIds,
  numerosOcupadosPorLdesvio,
  ordenarRamalesPorNumero,
} from './ramalIdMap.ts';
import {
  almacenDefecto,
  crearMigradorDeClaves,
  limpiarClavesHuerfanas,
  migrarClave,
  migrarClavesDeMontante,
  type AlmacenRedes,
} from './renumberStorage.ts';
import {
  actualizarReferenciasDeBajanteRenumerado,
  actualizarReferenciasDeRamal,
  actualizarReferenciasDeTroncoRenumerado,
} from './renumberReferences.ts';
export { keyPlanSuffixOf, isPlanKeyFor };
export type { AlmacenRedes } from './renumberStorage.ts';

/** Renumera ramales y tributarios de una red sin huecos (RAF1, RAF3, RAF4 → RAF1, RAF2, RAF3) y arrastra las claves de UD (Unidades de Desagüe) de cada uno, para que los conteos no queden en el id viejo.
 * Ej: tras borrar RAF2, el RAF3 pasa a RAF2 sin perder sus aparatos.
 */
export function _renumberRamales(
  engine: IPlanoEngineCore,
  netId: string,
  almacen: AlmacenRedes = almacenDefecto(),
): void {
  const net = NETS.find((n) => n.id === netId);
  if (!net) return;
  const pfx = net.lbl;
  const ownPlan = engine._loadedPlanId ?? null;
  const ramalesNet = engine.ramales.filter(
    (r) => r.net === netId && r.tipo !== 'tributario' && !isLdesvioRamalId(r.id),
  );
  ordenarRamalesPorNumero(ramalesNet, pfx);
  const ocupados = numerosOcupadosPorLdesvio(engine.ramales, netId, pfx);
  const { asignaciones, usados } = construirAsignacionesIds(ramalesNet, pfx, ocupados);
  const keepIds = new Set(ramalesNet.map((r) => r.id));

  limpiarClavesHuerfanas(almacen, 'aparatos_by_tramo_v2', ownPlan, netId, pfx, keepIds);
  limpiarClavesHuerfanas(almacen, 'tramo_hidro_data_v3', ownPlan, netId, pfx, keepIds);
  // Los libros de la propagación viajan con el disco: sin esto, renumerar dejaba sus
  // claves huérfanas y lo propagado se volvía "manual" (fase A sin memoria) — la Σ
  // explotaba (orig. usuario: ducha/tina ×4 con filas en 1).
  limpiarClavesHuerfanas(almacen, APARATOS_HEREDADOS_KEY, ownPlan, netId, pfx, keepIds);
  limpiarClavesHuerfanas(almacen, APARATOS_HEREDADOS_TRIB_KEY, ownPlan, netId, pfx, keepIds);
  limpiarClavesHuerfanas(almacen, APARATOS_RESIDUO_BAK_KEY, ownPlan, netId, pfx, keepIds);
  // Libro de bajadas receptoras: mismas claves `${net}_${id}_${pid}` (valores numéricos) —
  // sin esto la marca de bajada quedaba huérfana tras el renumerado y la poda la tiraba.
  limpiarClavesHuerfanas(almacen, BAJADAS_RECEPTORAS_KEY, ownPlan, netId, pfx, keepIds);

  const migrador = crearMigradorDeClaves(almacen, ownPlan);
  for (const { ramal: r, oldId, newId } of asignaciones) {
    if (oldId !== newId) {
      migrador.migrarClaves('aparatos_by_tramo_v2', oldId, newId);
      migrador.migrarClaves('tramo_hidro_data_v3', oldId, newId);
      // También migrar GAS y otros hidro que usan id directo
      migrador.migrarClaves('gas_accesorios', oldId, newId);
      // Libros de propagación (misma fusión por suma que el resto del bloque).
      migrador.migrarClaves(APARATOS_HEREDADOS_KEY, oldId, newId);
      migrador.migrarClaves(APARATOS_HEREDADOS_TRIB_KEY, oldId, newId);
    }
    r.id = newId;
    r.label = newId;
    actualizarReferenciasDeTroncoRenumerado(engine, oldId, newId);
  }
  migrador.guardarCambios();
  let maxN = 0;
  for (const n of usados) if (n > maxN) maxN = n;
  engine._netCounts[netId].ramal = maxN;
  try {
    window.dispatchEvent(new Event(EV_STORAGE));
  } catch {
    /* ignore */
  }
}

/** Renumera los bajantes de una red sin huecos (BAN1, BAN3 → BAN1, BAN2) y actualiza
 *  las referencias a ellos, incluidas las de otros pisos y las del menú de asociación.
 *  Ej: al borrar BAN1, el BAN3 pasa a BAN2 y conserva sus enlaces. */
export function _renumberBajantes(engine: IPlanoEngineCore, netId: string): void {
  const net = NETS.find((n) => n.id === netId);
  const pfx = net ? net.bmPfx : 'BAJ';
  const bajantesNet = engine.bajantes.filter((b) => b.tipo === 'bajante' && b.net === netId);
  bajantesNet.sort((a, b) => {
    const na = numDeBajante(a.id, pfx);
    const nb = numDeBajante(b.id, pfx);
    return na - nb;
  });
  const thisPlanId = String(engine._loadedPlanId ?? '');
  bajantesNet.forEach((b, i) => {
    const oldId = b.id;
    const newId = pfx + (i + 1);
    if (oldId === newId) return;
    b.id = newId;
    b.code = newId;
    actualizarReferenciasDeBajanteRenumerado(engine, {
      bajante: b,
      netId,
      thisPlanId,
      oldId,
      newId,
      oldCode: '',
      newCode: '',
    });
  });
}

/** Renumera los montantes de cada red con consecutivo propio y MUEVE todo lo que cuelga del id: extremos ini/fin de ramal, punteros entre pisos, LDesvio (LD_, ramal desvio entrepisos), anillos, fantasmas XFG (fantasma entrepisos) y claves de UD (Unidades de Desague) del piso cargado. Ej: al borrar MAC1, MAC3 pasa a MAC2 sin perder una referencia. */
export function _renumberMontantes(
  engine: IPlanoEngineCore,
  almacen: AlmacenRedes = almacenDefecto(),
): void {
  const nets = Array.from(
    new Set(engine.bajantes.filter((b) => b.tipo === 'montante').map((b) => b.net || 'af')),
  );
  const thisPlanId = String(engine._loadedPlanId ?? '');
  for (const netId of nets) {
    const netDef = NETS.find((n) => n.id === netId);
    const pfx =
      netDef?.bmType === 'montante' ? netDef?.bmPfx || 'MON' : 'M' + (netDef?.lbl || 'MON');
    const montantes = engine.bajantes.filter(
      (b) => b.tipo === 'montante' && (b.net || 'af') === netId,
    );
    montantes.sort((a, b) => {
      const na = numDeBajante(a.code || a.id, pfx);
      const nb = numDeBajante(b.code || b.id, pfx);
      return na - nb;
    });
    montantes.forEach((b, i) => {
      const oldId = b.id;
      const newId = `${pfx}${i + 1}_${netId}`;
      const oldCode = b.code || '';
      const newCode = `${pfx}${i + 1}`;
      if (oldId === newId && oldCode === newCode) return;
      b.id = newId;
      b.code = newCode;
      actualizarReferenciasDeBajanteRenumerado(engine, {
        bajante: b,
        netId,
        thisPlanId,
        oldId,
        newId,
        oldCode,
        newCode,
      });
      migrarClavesDeMontante(almacen, netId, thisPlanId, oldId, newId);
    });
  }
  try {
    window.dispatchEvent(new Event(EV_STORAGE));
  } catch {
    /* ignore */
  }
}

/** Renombra el id de un ramal en el motor y en lo guardado: mueve sus claves de
 *  UD (Unidades de Desague) e hidráulica y las referencias de otros ramales,
 *  para que nada siga apuntando al id viejo. Ej: renameRamalId(engine, 'RAC3', 'RAC7') deja RAC7 con la carga de RAC3. */
export function renameRamalId(
  engine: IPlanoEngineCore,
  oldId: string,
  newId: string,
  oldLabel?: string,
  almacen: AlmacenRedes = almacenDefecto(),
): void {
  if (!oldId || !newId || oldId === newId) return;
  actualizarReferenciasDeRamal(engine, oldId, newId, oldLabel);
  // Storage del plano cargado: las claves son `${net}_${ramalId}_${planId}`.
  const planId = engine._loadedPlanId;
  if (planId != null) {
    const netOf = (id: string) => engine.ramales.find((r) => r.id === id)?.net || '';
    const net = netOf(newId);
    if (net) {
      // Aparatos: { aparatoId: cantidad }. El id nuevo casi nunca tiene clave propia — se MUEVE
      // tal cual; solo si el destino ya tenía datos independientes se suma (sumar siempre
      // duplicaba las UD al deshacer y reconvertir el mismo tributario).
      migrarClave(
        APARATOS_BY_TRAMO_KEY,
        `${net}_${oldId}_${planId}`,
        `${net}_${newId}_${planId}`,
        undefined,
        almacen,
      );
      // Libros de la propagación (mapas aparato→n como aparatos): misma migración
      // mover-o-MAX — sin esto lo propagado se volvía "manual" tras convertir (Σ ×N).
      for (const bk of [APARATOS_HEREDADOS_KEY, APARATOS_HEREDADOS_TRIB_KEY]) {
        migrarClave(
          bk,
          `${net}_${oldId}_${planId}`,
          `${net}_${newId}_${planId}`,
          undefined,
          almacen,
        );
      }
      // Libro de bajadas receptoras: valores NUMÉRICOS (1) — mover la marca tal cual,
      // conservando el destino si ya estaba marcado (mover-o-dejar, no MAX de objetos).
      migrarClave<Record<string, number>>(
        BAJADAS_RECEPTORAS_KEY,
        `${net}_${oldId}_${planId}`,
        `${net}_${newId}_${planId}`,
        (dst) => dst,
      );
      // Hidro guarda { accesorios, Lh }: fusionar accesorios por suma y conservar
      // escalares del destino si existen.
      migrarClave<{
        accesorios?: Record<string, number>;
        Lh?: number;
      }>(
        HYDRO_DATA_STORAGE_KEY,
        `${net}_${oldId}_${planId}`,
        `${net}_${newId}_${planId}`,
        (dst, src) => ({
          // Mismo ramal, dos copias: MAX por accesorio y por escalar (sumar duplicaba).
          accesorios: mezclarMax(dst.accesorios || {}, src.accesorios || {}),
          Lh: Math.max(dst.Lh ?? 0, src.Lh ?? 0),
        }),
      );
    }
  }
  // Gas usa claves de ramal peladas (sin red ni plano) — misma migración mover-o-sumar que
  // aparatos/hidro.
  migrarClave(GAS_ACC_KEY, oldId, newId, undefined, almacen);
  // FixturesPanel cachea el mapa de aparatos/hidro/gas en estado de React y lo re-escribe
  // entero en cada cambio (saveAll en un effect). Sin este evento — que el storage nativo NO
  // dispara en la misma pestaña — su copia stale resucitaba la clave vieja y borraba la
  // migrada: las UD del ramal convertido se reseteaban (orig. usuario). Mismo patrón que
  // _renumberRamales.
  try {
    window.dispatchEvent(new Event(EV_STORAGE));
  } catch {
    /* ignore */
  }
}

/** Compacta los rótulos automáticos AREA<n> de cada red (AREA1, AREA3 → AREA1, AREA2)
 *  y deja intactos los rótulos escritos a mano, para que borrar un área no deje
 *  saltos ni pierda nombres. Ej: en una red solo con AREA1 y AREA3 → AREA1 y AREA2. */
export function _renumberAreas(engine: IPlanoEngineCore): void {
  engine.areas.sort((a, b) => {
    const na =
      parseInt((a.id || '').replace('AR', ''), 10) ||
      parseInt((a.label || '').replace('AREA', ''), 10) ||
      0;
    const nb =
      parseInt((b.id || '').replace('AR', ''), 10) ||
      parseInt((b.label || '').replace('AREA', ''), 10) ||
      0;
    return na - nb;
  });
  // Numeración POR RED (orig. usuario): cada red numera sus áreas AREA1..N de forma
  // independiente — borrar/crear en una red no altera la serie de las demás.
  const porRed = new Map<string, IPlanoEngineCore['areas']>();
  engine.areas.forEach((a) => {
    const k = a.net || '';
    const arr = porRed.get(k) || [];
    arr.push(a);
    porRed.set(k, arr);
  });
  porRed.forEach((arr) => {
    arr.forEach((a, i) => {
      // Solo compactar labels AUTO (AREA n): pisar labels personalizados del usuario
      // (sector de rejillas: "COCINA", "TERRAZA"…) borraba su nombre al borrar un área
      // (orig. usuario: "se renombran todas las otras áreas").
      if (/^AREA\d+$/.test(a.label || '')) a.label = 'AREA' + (i + 1);
    });
  });
}
