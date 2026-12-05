/** Barrido automático tras cada cambio del visor: alerta (una vez por ramal) si un aparato queda en extremo inviable y sube el diámetro de un bajante/montante menor que su ramal conectado. Ej: conectar un ramal de 4" a un montante de 3" lo cura a 4" sin preguntar. */
import { useRef } from 'react';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoRamal } from '../../lib/PlanoEngine/PlanoState.ts';
import { aparatoEnExtremoInvalido } from '../../lib/PlanoEngine/PlanoEngineDrawing.ts';
import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';

/** Celda del índice de extremos: la conexión geométrica se acepta a <2.0 → vecindario 3×3. */
const CELDA_EXTREMO = 2;

const claveCelda = (cx: number, cy: number): string => `${cx},${cy}`;

interface UseViewerDirtySweepRes {
  /** Barre el motor buscando aparatos en extremo inviables (alerta 1× por ramal) y sube el
   *  diámetro de bajantes/montantes por debajo de su ramal conectado. Silencio durante la
   *  ventana de supresión. */
  barreAparatos: (eng: PlanoEngine) => void;
  /** Abre la ventana anti-alerta por un borrado y limpia el dedupe de los ids (el renumerado
   *  reutiliza ids y no debe heredar la supresión del ramal borrado). */
  suprimirPorBorrado: (ids: string[]) => void;
}

/** Sweep del onDirty del visor: alertas de aparato inviable + auto-bump de diámetros. */
export function useViewerDirtySweep(): UseViewerDirtySweepRes {
  // Ítem 2 (rev 2): dedupe de la alerta de estado inviable — el ramal se alerta UNA vez por
  // sesión mientras siga inválido (se rehabilita al corregirse).
  const aparatoFlowAlertedRef = useRef<Set<string>>(new Set());
  // Orig. usuario: al BORRAR un ramal no debe salir la alerta — los estados intermedios
  // del borrado (splits a medio re-unir, renumerado) disparaban el sweep. Ventana de
  // supresión + limpieza del dedupe para los ids borrados (el renumerado los reutiliza).
  const suprimirAparatoSweepHastaRef = useRef(0);

  const barreAparatos = (eng: PlanoEngine): void => {
    if (Date.now() >= suprimirAparatoSweepHastaRef.current) {
      for (const r of eng.ramales) {
        // El chequeo solo puede fallar en af/ac/gas CON aparato en un extremo: en el resto
        // siempre da false y lo único que hacía era limpiar el dedupe (se conserva abajo).
        if (
          (r.net !== 'af' && r.net !== 'ac' && r.net !== 'gas') ||
          (!r.aparatoInicio && !r.aparatoFin)
        ) {
          aparatoFlowAlertedRef.current.delete(r.id);
          continue;
        }
        if (aparatoEnExtremoInvalido(eng.ramales, eng.bajantes, r, eng.nivelActual?.label)) {
          if (!aparatoFlowAlertedRef.current.has(r.id)) {
            aparatoFlowAlertedRef.current.add(r.id);
            eng.triggerAlert(
              'Aparato no permitido',
              `El ramal ${r.label || r.id} tiene un aparato en un extremo inválido: está conectado a la red (T/Y/bajante) o el flujo va en su contra. El aparato solo va en el extremo libre hacia el que apunta el flujo. Quita el aparato, invierte la dirección del ramal o muévelo al extremo correcto.`,
            );
          }
        } else {
          aparatoFlowAlertedRef.current.delete(r.id);
        }
      }
      // Diámetro de bajante/montante por debajo del ramal conectado (orig. usuario): NO
      // alerta — se SUBE solo al mayor ramal conectado. El cambio manual del montante por
      // debajo sí bloquea con alerta (pushBajanteDiameterToRamales); esto cura estados
      // residuales que escaparon por cualquier vía.
      // Índices de UNA pasada: id→ramal, pulgadas ya parseadas y extremos por celda de 2. Antes
      // cada bajante recorría TODOS los ramales y re-parseaba su diámetro (O(B·R) parses).
      const porId = new Map<string, PlanoRamal[]>();
      const pulgadas = new Map<PlanoRamal, number>();
      const orden = new Map<PlanoRamal, number>();
      const extremos = new Map<string, PlanoRamal[]>();
      eng.ramales.forEach((r, n) => {
        orden.set(r, n);
        if (!porId.has(r.id)) porId.set(r.id, []); // TODAS las copias: un id duplicado legacy no se pierde
        porId.get(r.id)!.push(r);
        const dIn = r.diametro ? diamPulgFromLabel(String(r.diametro).replace(/-/g, ' ')) : 0;
        pulgadas.set(r, dIn);
        if (!dIn || !r.pts || r.pts.length < 2) return;
        for (const pt of [r.pts[0], r.pts[r.pts.length - 1]]) {
          const k = `${r.net}|${claveCelda(Math.floor(pt[0] / CELDA_EXTREMO), Math.floor(pt[1] / CELDA_EXTREMO))}`;
          const lista = extremos.get(k);
          if (lista) lista.push(r);
          else extremos.set(k, [r]);
        }
      });
      for (const b of eng.bajantes) {
        if ((b.tipo !== 'bajante' && b.tipo !== 'montante') || b.isFantasma) continue;
        const bIn = b.dNominal ? diamPulgFromLabel(String(b.dNominal).replace(/-/g, ' ')) : 0;
        if (!(bIn > 0)) continue;
        const ids = new Set([...(b.recibeDeIds || []), ...(b.alimentaIds || [])]);
        // Solo puede conectar un ramal de la MISMA red unido por id o con un extremo a <2.0:
        // esos son exactamente los candidatos del índice.
        const candidatos = new Set<PlanoRamal>();
        for (const id of ids) {
          for (const r of porId.get(id) ?? []) if (r.net === b.net) candidatos.add(r);
        }
        const cx = Math.floor(b.x / CELDA_EXTREMO);
        const cy = Math.floor(b.y / CELDA_EXTREMO);
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const lista = extremos.get(`${b.net}|${claveCelda(cx + dx, cy + dy)}`);
            if (lista) for (const r of lista) candidatos.add(r);
          }
        }
        let topDiam = 0;
        let topLabel = '';
        // Orden del motor: con diámetros iguales gana el primero, como el barrido original.
        for (const r of [...candidatos].sort(
          (a, b2) => (orden.get(a) ?? 0) - (orden.get(b2) ?? 0),
        )) {
          const rIn = pulgadas.get(r) ?? 0;
          if (!(rIn > bIn)) continue;
          const conectado =
            ids.has(r.id) ||
            (r.pts != null &&
              r.pts.length >= 2 &&
              (Math.hypot(r.pts[0][0] - b.x, r.pts[0][1] - b.y) < 2.0 ||
                Math.hypot(r.pts[r.pts.length - 1][0] - b.x, r.pts[r.pts.length - 1][1] - b.y) <
                  2.0));
          if (conectado && rIn > topDiam) {
            topDiam = rIn;
            topLabel = r.diametro || '';
          }
        }
        if (topLabel) b.dNominal = topLabel;
      }
    }
  };

  const suprimirPorBorrado = (ids: string[]): void => {
    suprimirAparatoSweepHastaRef.current = Date.now() + 2000;
    for (const id of ids) aparatoFlowAlertedRef.current.delete(id);
  };

  return { barreAparatos, suprimirPorBorrado };
}
