import { GAS } from '../../../constants/engineeringDataGas.ts';
import { normalizeDnLabel } from '../../../utils/formatUtils.ts';
import { diamPulgFromLabel } from '../../../utils/diamInchesFromLabel.ts';
import { inchPartOfDiametro } from '../../../lib/PlanoEngine/drawingUtils.ts';
import {
  INODORO_APP_ID,
  sanDiamLabelAllowedForApparatus,
  SAN_INODORO_MIN_MSG,
} from '../../../utils/sanitaryDiamCompat.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoElement, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';
import { SELECT_CENTER_STYLE, ramalHasCodoReventilado } from './context.ts';

/** Campo Diámetro del ramal: en gas (red de Gas) sale del material elegido; en las demás redes, de la
 *  lista de diámetros de su red (regla del inodoro e invariante ramal ≥ accesorio). Ej: con accesorio de 1/2" no admite 3/8". */
export function RamalDiametroField({
  isGas,
  currentDiam,
  currentMat,
  diamList,
  activeNet,
  selElement,
  engineRef,
  setDiamSel,
  setSelElement,
}: {
  isGas: boolean;
  currentDiam: string;
  currentMat: string;
  diamList: Array<{ n: string }>;
  activeNet: string;
  selElement: PlanoRamal | null;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  setDiamSel: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setSelElement: React.Dispatch<React.SetStateAction<PlanoElement | null>>;
}) {
  return (
    <div>
      <div className="tramo-label">Diámetro</div>
      {isGas ? (
        <select
          value={currentDiam}
          aria-label="Diámetro"
          onChange={(e) => {
            const dn = e.target.value;
            // Invariante: ramal.diam >= accesorio.diam, igual que en el menú contextual.
            // Leer datos frescos del engine — el snapshot selElement puede estar stale
            // si el usuario cambió el diámetro desde otro componente.
            const fresh = engineRef.current
              ? selElement
                ? engineRef.current.ramales.find((r) => r.id === selElement.id)
                : engineRef.current.ramales.findLast((r) => r.net === activeNet && !r.mergesFrom)
              : null;
            const aI = (fresh?.diametroInicio as string) || '';
            const aF = (fresh?.diametroFin as string) || '';
            const aNum = Math.max(
              aI ? diamPulgFromLabel(inchPartOfDiametro(aI)) : 0,
              aF ? diamPulgFromLabel(inchPartOfDiametro(aF)) : 0,
            );
            if (dn && aNum > 0 && diamPulgFromLabel(inchPartOfDiametro(dn)) < aNum) {
              const aINum = aI ? diamPulgFromLabel(inchPartOfDiametro(aI)) : 0;
              const aFNum = aF ? diamPulgFromLabel(inchPartOfDiametro(aF)) : 0;
              const blockEnd = aINum >= aFNum ? 'INICIO' : 'FIN';
              const blockDiam = aINum >= aFNum ? aI : aF;
              engineRef.current?.triggerAlert(
                'Diámetro no permitido',
                `El diámetro del ramal no puede ser menor al del accesorio conectado en el extremo ${blockEnd} (${blockDiam}). Reduce el diámetro del accesorio o selecciona un ramal mayor.`,
              );
              return;
            }
            setDiamSel((prev) => ({ ...prev, [activeNet]: dn }));
            // NO sobrescribir diametroInicio/Fin: el accesorio tiene su propio selector de
            // diámetro (ExtremeAccessoryEditor) y la invariante ramal >= accesorio permite
            // accesorios más angostos que el ramal. Forzarlos al diámetro del ramal hacía
            // que el segundo cambio de diámetro alertara siempre: el accesorio quedaba con
            // el valor anterior del ramal y bloqueaba cualquier reducción posterior.
            if (engineRef.current && selElement) {
              engineRef.current.updateSelected({ diametro: dn });
              setSelElement({ ...selElement, diametro: dn });
            } else if (engineRef.current && !selElement) {
              const eng = engineRef.current;
              const lastRamal = eng.ramales.findLast((r) => r.net === activeNet && !r.mergesFrom);
              if (lastRamal) {
                eng.selId = lastRamal.id;
                eng.updateSelected({ diametro: dn });
                const { _labelBox, ...rest } = lastRamal;
                setSelElement({ ...rest, diametro: dn });
              }
            }
          }}
          style={SELECT_CENTER_STYLE}
        >
          {(() => {
            const gasMat = GAS.find((g) => g.mat === currentMat);
            return gasMat ? (
              gasMat.rows.map((r) => (
                <option key={r.dn} value={r.dn}>
                  {normalizeDnLabel(r.dn)}
                </option>
              ))
            ) : (
              <option value="">—</option>
            );
          })()}
        </select>
      ) : diamList.length > 0 ? (
        <select
          value={currentDiam}
          aria-label="Diámetro"
          onChange={(e) => {
            const v = e.target.value;
            const targetRamal =
              selElement ||
              (engineRef.current &&
                engineRef.current.ramales.findLast((r) => r.net === activeNet && !r.mergesFrom));
            // Ítem 6/7/8: regla central (inodoro → 4" mínimo)
            if (
              activeNet === 'san' &&
              diamPulgFromLabel(v) > 0 &&
              !sanDiamLabelAllowedForApparatus(v, INODORO_APP_ID)
            ) {
              const checkId = targetRamal?.id || (selElement as unknown as { id?: string })?.id;
              if (checkId) {
                const planId =
                  (engineRef.current as unknown as { _loadedPlanId?: string })?._loadedPlanId ?? '';
                const key = `san_${checkId}_${planId || ''}`;
                try {
                  const counts = JSON.parse(
                    localStorage.getItem('civilflow_aparatos_by_tramo_v2') || '{}',
                  );
                  if ((counts[key]?.['san'] || 0) > 0) {
                    engineRef.current?.triggerAlert('Diámetro no permitido', SAN_INODORO_MIN_MSG);
                    return;
                  }
                } catch (_e) {
                  void _e;
                }
              }
            }
            if (
              activeNet === 'san' &&
              (diamPulgFromLabel(v) < 3 || diamPulgFromLabel(v) > 4) &&
              targetRamal?.tipo === 'ramal' &&
              ramalHasCodoReventilado(targetRamal)
            ) {
              engineRef.current?.triggerAlert(
                'Diámetro no permitido',
                'La tubería principal sanitaria con codo reventilado solo admite diámetro de 3" o 4".',
              );
              return;
            }
            // Invariante: ramal.diam >= accesorio.diam, igual que en el menú contextual.
            {
              // Leer datos frescos del engine — el snapshot selElement puede estar stale.
              const fresh = engineRef.current
                ? selElement
                  ? engineRef.current.ramales.find((r) => r.id === selElement.id)
                  : engineRef.current.ramales.findLast((r) => r.net === activeNet && !r.mergesFrom)
                : null;
              const aI = (fresh?.diametroInicio as string) || '';
              const aF = (fresh?.diametroFin as string) || '';
              const aNum = Math.max(
                aI ? diamPulgFromLabel(inchPartOfDiametro(aI)) : 0,
                aF ? diamPulgFromLabel(inchPartOfDiametro(aF)) : 0,
              );
              if (v && aNum > 0 && diamPulgFromLabel(inchPartOfDiametro(v)) < aNum) {
                const aINum = aI ? diamPulgFromLabel(inchPartOfDiametro(aI)) : 0;
                const aFNum = aF ? diamPulgFromLabel(inchPartOfDiametro(aF)) : 0;
                const blockEnd = aINum >= aFNum ? 'INICIO' : 'FIN';
                const blockDiam = aINum >= aFNum ? aI : aF;
                engineRef.current?.triggerAlert(
                  'Diámetro no permitido',
                  `El diámetro del ramal no puede ser menor al del accesorio conectado en el extremo ${blockEnd} (${blockDiam}). Reduce el diámetro del accesorio o selecciona un ramal mayor.`,
                );
                return;
              }
            }
            setDiamSel((prev) => ({ ...prev, [activeNet]: v }));
            // NO sobrescribir diametroInicio/Fin — ver comentario en la rama GAS.
            if (engineRef.current && selElement) {
              engineRef.current.updateSelected({ diametro: v });
              setSelElement({ ...selElement, diametro: v });
            } else if (engineRef.current && !selElement) {
              const eng = engineRef.current;
              const lastRamal = eng.ramales.findLast((r) => r.net === activeNet && !r.mergesFrom);
              if (lastRamal) {
                eng.selId = lastRamal.id;
                eng.updateSelected({ diametro: v });
                const { _labelBox, ...rest } = lastRamal;
                setSelElement({ ...rest, diametro: v });
              }
            }
          }}
          style={SELECT_CENTER_STYLE}
        >
          <option value="">Sin diámetro</option>
          {diamList.map((d) => {
            return (
              <option key={d.n} value={d.n}>
                {normalizeDnLabel(d.n)}
              </option>
            );
          })}
        </select>
      ) : (
        <div
          style={{
            padding: '4px 6px',
            background: '#1e2024',
            border: '1px solid #3a494a',
            borderRadius: 3,
            color: '#8AB4D6',
            fontSize: 12,
            fontFamily: "'Geist',monospace",
          }}
        >
          — Sin opciones —
        </div>
      )}
    </div>
  );
}
