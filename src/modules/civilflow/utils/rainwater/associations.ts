/**
 * Asociaciones del cálculo de aguas lluvias (ll (Lluvias)): qué ramales pertenecen a un canal,
 * qué bajantes alimentan cada ramal (BFS geométrica) y qué ids son tributarios.
 * Ej: canal CNL1-P1 marca R1-1 como suyo y el bajante BAN1 enlaza con el ramal R1-1.
 */
import { leerDocDePlan } from '../readPlanDrawing';
import type { Tramo } from '../../context/tramosReducer';
import type { BajanteRaw } from '../drawingSyncTypes.ts';
import { cmToPlanePx } from '../../lib/PlanoEngine/planoCoords.ts';
import { canalMarco, puntoEnCanalOBB } from '../../lib/PlanoEngine/channelAssociation';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { checkEndpointDe } from '../endpointResolver.ts';
import type { DrawingData, RawElement } from '../drawingSync.ts';

/**
 * Ramales DE los canales (orig. usuario): los marcados `esCanalId` y los que DESCARGAN en un
 * canal (extremo dentro del OBB — misma regla que el motor) — fuera de la tabla de diseño.
 * @returns claves `${id}-${planId}` (formato _key de tramos).
 */
export function computeCanalBajanteRamalKeys(plans: PlanItem[]): Set<string> {
  const keys = new Set<string>();
  for (const plan of plans || []) {
    if (plan.nivel == null) continue;
    const data = leerDocDePlan<DrawingData>(plan.id);
    if (!data) continue;
    const canales = (data.bajantes || []).filter(
      (b): b is BajanteRaw & { base?: number; longitud?: number; angulo?: number } =>
        b.net === 'll' && b.tipo === 'canal',
    );
    if (canales.length === 0) continue;
    // px de plano por cm, según la escala del propio documento.
    const pxPerCm = cmToPlanePx(Number(data.scaleM ?? 0.5), 1); // px de plano por cm — MISMA conversión que el engine (antes: invertida, rect 25-100x el canal)

    const enRectCanal = (p: number[]) =>
      canales.some((c) => {
        if (c.x == null || c.y == null) return false;
        // OBB (válido en diagonal): misma regla efectiva que el motor (canalMarco).
        return puntoEnCanalOBB(canalMarco(pxPerCm, c), p[0], p[1], 4);
      });

    for (const r of (data.ramales || []) as Array<RawElement & { esCanalId?: string | null }>) {
      if (r.net !== 'll' || !r.pts || r.pts.length < 2) continue;
      if (r.esCanalId) {
        keys.add(`${r.id}-${plan.id}`);
        continue;
      }
      // Cualquier extremo tocando el canal (llega, sale o conecta canal↔bajante): fuera de
      // Diseño de red y de "Ramales asociados" del chequeo.
      if (enRectCanal(r.pts[0]) || enRectCanal(r.pts[r.pts.length - 1])) {
        keys.add(`${r.id}-${plan.id}`);
      }
    }
  }
  return keys;
}

/** Mayor diámetro (en pulgadas) entre los ramales conectados al bajante (los de recibeDeIds/alimentaIds (ramales que llegan/salen del bajante)) en aguas lluvias (ll (Lluvias)). */
export function maxRamalPulgDeBajante(
  bajanteId: string,
  planId: string,
  tramosLl: Tramo[],
): number {
  const b = tramosLl.find(
    (t) => t.esBajante && t.id === bajanteId && String(t.planId ?? '') === String(planId),
  );
  let max = 0;
  for (const rid of b?.recibeDeIds || []) {
    const r = tramosLl.find(
      (t) => !t.esBajante && t.id === rid && String(t.planId ?? '') === String(planId),
    );
    if (r && (r.diamDisPulg || 0) > max) max = r.diamDisPulg || 0;
  }
  return max;
}

/**
 * Qué códigos de bajante alimentan cada ramal — la misma BFS de proximidad geométrica de la
 * tabla DisenoLluvias, compartida con la memoria para que ambas reporten lo mismo.
 * @returns mapa clave-de-ramal → códigos de bajante ('BAN2-P2').
 */
export function buildLlBajanteAssociations(
  tramosLl: Tramo[],
  plans: PlanItem[],
): Record<string, string[]> {
  // Set por clave: la pertenencia (¿ya enlazado?) era un .includes sobre un array que crece.
  const calculoMap = new Map<string, Set<string>>();
  const enlazar = (padre: string, hijo: string): void => {
    let set = calculoMap.get(padre);
    if (!set) {
      set = new Set<string>();
      calculoMap.set(padre, set);
    }
    set.add(hijo);
  };

  for (const plan of plans || []) {
    if (plan.nivel == null) continue;
    const data = leerDocDePlan<DrawingData>(plan.id);
    if (!data) continue;

    const ramales = (data.ramales || []).filter((r) => r.net === 'll');
    // Canales fuera: no son bajantes (glifo recolector) y un recibeDeIds legacy del canal no
    // debe contar como asociación de descarga.
    // Cajas CALL fuera: no son bajantes (glifo de captura) — ni endpoint de asociación ni chip.
    // Tolerante a bajantes viejos SIN campo tipo: excluir por tipo explícito, no exigir 'bajante'.
    const bajantes = (data.bajantes || []).filter(
      (b): b is BajanteRaw =>
        b.net === 'll' && b.tipo !== 'canal' && b.tipo !== 'caja_ll' && b.x != null && b.y != null,
    );

    // Set de los ramales que cada bajante recibe (el .includes dentro del bucle era O(n)).
    const recibePorBajante = new Map<string, Set<string>>();
    for (const b of bajantes) {
      if (b.id) recibePorBajante.set(b.id, new Set(b.recibeDeIds || []));
    }
    for (const r of ramales) {
      if (!r.pts || r.pts.length < 2) continue;
      const pStart = r.pts[0];
      const pEnd = r.pts[r.pts.length - 1];
      const rKey = `${r.id}-${plan.id}`;

      const connections = [
        checkEndpointDe(r, pEnd, pStart, pEnd, bajantes, recibePorBajante, ramales),
        checkEndpointDe(r, pStart, pStart, pEnd, bajantes, recibePorBajante, ramales),
      ].filter((c): c is { type: 'bajante' | 'ramal'; id: string } => c !== null);

      for (const connection of connections) {
        const targetKey = `${connection.id}-${plan.id}`;
        enlazar(targetKey, rKey);
      }
    }
  }

  const ramalToBajantes: Record<string, string[]> = {};
  // Las cajas (CALL) tienen tramo esBajante pero no son bajantes: fuera de las semillas
  // del BFS para que nunca salgan como chips "Bajantes asociados".
  const isCajaCode = (s: string) => s.startsWith('CALL');
  const bajanteKeys = tramosLl
    .filter(
      (t) =>
        t.esBajante &&
        t._key &&
        !isCajaCode(String(t.code ?? '')) &&
        !isCajaCode(String(t.id ?? '')),
    )
    .map((t) => ({ key: t._key!, code: t.code || t.id }));

  for (const b of bajanteKeys) {
    const queue = [b.key];
    const visited = new Set<string>();
    visited.add(b.key);

    while (queue.length > 0) {
      const node = queue.shift()!;
      const children = calculoMap.get(node) ?? new Set<string>();
      for (const child of children) {
        if (!visited.has(child)) {
          visited.add(child);
          queue.push(child);
          if (!ramalToBajantes[child]) ramalToBajantes[child] = [];
          if (!ramalToBajantes[child].includes(b.code)) {
            ramalToBajantes[child].push(b.code);
          }
        }
      }
    }
  }

  return ramalToBajantes;
}

/**
 * Ids de tributarios (de dónde BEBEN los tramos): los recibeDe + los id listados en la
 * descripción 'A+B'. @returns el Set para filtrar ramal vs tributario.
 */
export function getTributarioIds(
  tramos: Array<{ recibeDe?: string[]; descripcion?: string; id: string }>,
): Set<string> {
  const tribSet = new Set<string>();
  for (const t of tramos) {
    if (t.recibeDe) {
      for (const id of t.recibeDe) tribSet.add(id);
    }
    if (t.descripcion) {
      const ids = t.descripcion
        .split('+')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const id of ids) tribSet.add(id);
    }
  }
  return tribSet;
}
