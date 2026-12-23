/**
 * Distribución de caudal de aguas lluvias (ll (Lluvias)) por la cadena bajante→canal→ramal:
 * calcula el Q (Caudal, L/s) propio de cada tramo y acumula el de los bajantes asociados.
 * Ej: ramal R1-1 asociado a BAN1 con material de cubierta → Q = área total · I · C / 3600.
 */
import { leerDocDePlan } from '../readPlanDrawing';
import type { Tramo } from '../../context/tramosReducer';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { cDeCubierta } from '../../constants/engineeringDataMaterials.ts';
import { chequeoBajanteLluvia } from '../calcRainwater.ts';
import { areaParcialBajanteLl, qBajanteLl, type BajanteLl } from './tributaryAreas.ts';
import type { DrawingData } from '../drawingSync.ts';

interface AreaRaw {
  areaM2?: number;
}

// Caudal (LPS) que llega a cada tramo — escorrentía propia para un bajante, escorrentía del área
// acumulada para un ramal colector vía sus bajantes asociados. Compartido con la exportación de
// memoria.
/**
 * Q (Caudal, L/s) por clave de tramo de aguas lluvias: baja la lluvia acumulada (áreas de
 * áreas-dibujo + overrides manuales repartidos) por la cadena bajante→canal→ramal.
 * @returns mapa _key de tramo → Q en L/s (0 donde no llueve nada acumulado).
 */
export function computeLlQMap(
  tramosLl: Tramo[],
  plans: PlanItem[],
  bajantesLl: BajanteLl[],
  associations: Record<string, string[]>,
): Record<string, number> {
  const areaAcumMap: Record<string, number> = {};
  for (const plan of plans || []) {
    if (plan.nivel == null) continue;
    // Viaja por la cache de leerDocDePlan (los paneles leen los mismos pisos ×4-6 por render).
    const data = leerDocDePlan<DrawingData & { areas?: AreaRaw[] }>(plan.id);
    if (!data) continue;
    const totalArea = (data.areas || []).reduce((s, a) => s + (a.areaM2 || 0), 0);
    areaAcumMap[String(plan.nivel)] = totalArea;
  }

  // Índices de lookup una vez (hoy: .find dentro de bucles ×2 — 400 tramos × 800 = 1M comparaciones).
  // Precedencia nueva vs el .find viejo (equivalente con códigos canónicos): gana t.id
  // sobre t.code y, en colisión entre dos bajantes, el ÚLTIMO insertado (no el primero).
  const manualPorClave = new Map<string, BajanteLl>();
  for (const b of bajantesLl) {
    if (b.bajante) manualPorClave.set(b.bajante, b);
    if (b.id) manualPorClave.set(b.id, b);
  }
  const tramoPorClave = new Map<string, Tramo>();
  for (const tb of tramosLl) {
    if (tb.code) tramoPorClave.set(tb.code, tb);
    if (tb.id) tramoPorClave.set(tb.id, tb);
  }

  const ownQMap: Record<string, number> = {};
  for (const t of tramosLl) {
    if (!t._key) continue;
    // Mismo cálculo que el panel (qBajanteLl): una sola precedencia. El caudal manual del
    // dibujo (t.qLps) también queda gated por el material del override (requisito absoluto).
    const manual = manualPorClave.get(t.id || '') ?? manualPorClave.get(t.code || '') ?? undefined;
    const conMaterial = !!cDeCubierta(manual?.materialCubierta ?? '');
    const ownQ = qBajanteLl(t, manual) || (conMaterial ? t.qLps || 0 : 0);
    ownQMap[t._key] = ownQ;
  }

  const totalQMap: Record<string, number> = {};
  for (const t of tramosLl) {
    if (!t._key) continue;

    let total = 0;
    if (t.tipo === 'ramal' && !t.esBajante) {
      const associatedCodes = associations[t._key] || [];
      for (const code of associatedCodes) {
        const bajante = manualPorClave.get(code);
        const trBaj = tramoPorClave.get(code);

        // Área TOTAL (orig. usuario) = Parcial + Otras. Parcial con la MISMA fórmula
        // compartida del chequeo de bajantes y del canal (areaParcialBajanteLl: área
        // dibujada del tramo bajante > override manual) — antes: manual primero, y el Q
        // del mismo bajante divergía entre "Diseño de red" y "Chequeo bajantes". El total
        // del piso queda como ÚLTIMO fallback (sin dibujo ni override).
        const areaParcial =
          areaParcialBajanteLl(trBaj?.area_m2, undefined, bajante) ||
          areaAcumMap[String(trBaj?.piso)] ||
          0;
        const areaTotal = areaParcial + (bajante?.areaOtras ?? 0);

        if (bajante) {
          // C SOLO del material de cubierta (requisito absoluto): sin material → C=0 → sin Q.
          const Q = chequeoBajanteLluvia({
            areaAcumulada: areaTotal,
            intensidad: bajante.intensidad ?? 100,
            coeficienteC: cDeCubierta(bajante.materialCubierta ?? '') ?? 0,
          }).Q;
          total += Q;
        }
        // (fallback trBaj con C=1 retirado — requisito absoluto del material: sin fila de
        // override no hay material conocido y el bajante no aporta Q.)
      }
      // Caudal manual del ramal (dibujo) también gated: sin material en NINGÚN bajante
      // asociado no hay Q (decisión del usuario).
      const algunMaterial = associatedCodes.some((code) => {
        const b = manualPorClave.get(code);
        return !!cDeCubierta(b?.materialCubierta ?? '');
      });
      if (total === 0 && t.qLps && algunMaterial) {
        total = t.qLps;
      }
    } else {
      total = ownQMap[t._key] || 0;
    }
    totalQMap[t._key] = total;
  }
  return totalQMap;
}
