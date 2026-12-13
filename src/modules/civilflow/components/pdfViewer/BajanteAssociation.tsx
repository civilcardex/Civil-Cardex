/** Panel de asociación entre pisos del bajante/montante seleccionado: hacia dónde descarga (piso inferior) y de quién recibe (piso superior), con aviso de desalineación;
 * para una bomba muestra su sección de bajantes asociadas. Ej: BAN2-P1 → "Destino: BAN1-P0". */
import React from 'react';
import { splitPtr } from '../../utils/keys.ts';
import { writeBajantePropToDrawing } from '../../utils/writeDiameterToDrawing.ts';
import {
  applyBajanteAssociation,
  clearBajanteAssociation,
  isAligned,
  type AssocEndpoint,
} from '../../utils/bajanteAssociation';
import {
  confirmacionDesalineado,
  endpointActual,
  endpointFromPtr,
  gruposDestino,
  gruposOrigen,
} from './pumpOriginChoices.ts';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoBajante, PlanoElement } from '../../lib/PlanoEngine/PlanoState.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import type { LowerFloorRamales } from './drawingElementContextMenu/context.ts';
import { BombaAsociarBajantesSection } from './drawingElementContextMenu/pumpMenu';
const BajanteAsociacion_S1: React.CSSProperties = {
  width: '100%',
  padding: '4px 6px',
  background: '#1e2024',
  border: '1px solid #3a494a',
  borderRadius: 3,
  color: '#e2e2e8',
  fontSize: 12,
  fontFamily: "'Geist',monospace",
  cursor: 'pointer',
  boxSizing: 'border-box',
};

interface BajanteAsociacionProps {
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  selectedNivel: number | null;
  pisoLbl: (n: number) => string;
  lowerFloorsRamales: LowerFloorRamales[];
  upperFloorGroup: LowerFloorRamales | null;
  planosCtx: { plans: PlanItem[] };
  engineRef: React.RefObject<PlanoEngine | null>;
  triggerConfirm: (
    title: string,
    message: string,
    onConfirm: () => void,
    confirmLabel?: string,
  ) => void;
}

export default function BajanteAsociacion({
  selElement: rawSelElement,
  setSelElement,
  selectedNivel,
  pisoLbl,
  lowerFloorsRamales,
  upperFloorGroup,
  planosCtx,
  engineRef,
  triggerConfirm,
}: BajanteAsociacionProps) {
  // BOMBA seleccionada (orig. usuario): lista de bajantes del piso superior a asociar — misma
  // sección que el menú contextual de la bomba, con el mismo aviso de desalineación.
  if (rawSelElement && (rawSelElement as { tipo?: string }).tipo === 'bomba') {
    return (
      <BombaAsociarBajantesSection
        engineRef={engineRef}
        plans={planosCtx.plans}
        bomba={rawSelElement as unknown as PlanoBajante}
        triggerConfirm={triggerConfirm}
        onChanged={() => setSelElement({ ...(rawSelElement as unknown as PlanoBajante) })}
      />
    );
  }
  if (!(
    rawSelElement &&
    ((rawSelElement as { tipo?: string }).tipo === 'bajante' ||
      (rawSelElement as { tipo?: string }).tipo === 'montante') &&
    !engineRef.current?._isGhostSel
  )) {
    return null;
  }
  const selElement = rawSelElement as PlanoBajante;

  const currentPlanId = String(engineRef.current?._loadedPlanId ?? '');
  const currentEndpoint = (): AssocEndpoint =>
    endpointActual(
      selElement,
      currentPlanId,
      selectedNivel,
      Number(engineRef.current?.nivelActual?.npt ?? 0),
    );

  const associate = (v: string | null) => {
    if (!engineRef.current) return;
    const eng = engineRef.current;
    const prevV = selElement.descargaEnId;

    if (!v) {
      if (prevV)
        clearBajanteAssociation(
          eng,
          currentPlanId,
          selElement.id,
          selElement.net || 'san',
          prevV,
          planosCtx.plans,
        );
      eng.updateElementById(selElement.id, { descargaEnId: null });
      setSelElement({ ...selElement, descargaEnId: null });
      writeBajantePropToDrawing(
        `${selElement.id}-${currentPlanId}`,
        selElement.net || 'san',
        'descargaEnId',
        null,
        planosCtx.plans,
      );
      eng.render();
      return;
    }

    const [targetPlanId] = splitPtr(v, '');
    const targetGroup = lowerFloorsRamales.find((g) => String(g.planId) === targetPlanId);
    const targetPlan = planosCtx.plans.find((pl) => String(pl.id) === targetPlanId);
    const source = currentEndpoint();
    const target = endpointFromPtr(v, targetGroup ?? null, planosCtx.plans, source.net);
    if (!target) return;

    const commit = () => {
      if (prevV)
        clearBajanteAssociation(
          eng,
          currentPlanId,
          selElement.id,
          selElement.net || 'san',
          prevV,
          planosCtx.plans,
        );
      applyBajanteAssociation(eng, source, target, planosCtx.plans);
      setSelElement({
        ...selElement,
        descargaEnId: v,
        direccion: target.npt < source.npt ? 'baja' : 'sube',
      });
    };

    if (isAligned(source, target)) {
      commit();
      return;
    }
    const confirmacion = confirmacionDesalineado({
      variante: 'destino',
      source,
      target,
      nivelSource: selectedNivel,
      nivelTarget: targetPlan?.nivel,
    });
    triggerConfirm(confirmacion.title, confirmacion.message, commit, 'Aceptar');
  };

  // Espejo de associate() de arriba, pero para el selector "Origen" del piso inmediato superior:
  // desde el punto de vista del modelo compartido de asociación es la misma operación con
  // source/target intercambiados: el bajante ORIGEN (piso superior) pasa a ser la fuente (se le
  // asigna su descargaEnId) y el bajante seleccionado pasa a ser el destino (recibe el puntero
  // inverso origenId).
  const associateOrigin = (v: string | null) => {
    if (!engineRef.current) return;
    const eng = engineRef.current;
    const target = currentEndpoint();
    const prevOrigen = selElement.origenId;

    if (!v) {
      if (prevOrigen) {
        const [prevPlanId, prevBajId] = splitPtr(prevOrigen, '');
        if (prevPlanId && prevBajId)
          clearBajanteAssociation(
            eng,
            prevPlanId,
            prevBajId,
            selElement.net || 'san',
            `${currentPlanId}|${selElement.id}`,
            planosCtx.plans,
          );
      }
      eng.updateElementById(selElement.id, { origenId: null });
      setSelElement({ ...selElement, origenId: null });
      writeBajantePropToDrawing(
        `${selElement.id}-${currentPlanId}`,
        selElement.net || 'san',
        'origenId',
        null,
        planosCtx.plans,
      );
      eng.render();
      return;
    }

    const [originPlanId, originBajanteId] = splitPtr(v, '');
    const originPlan = planosCtx.plans.find((pl) => String(pl.id) === originPlanId);
    const source = endpointFromPtr(v, upperFloorGroup, planosCtx.plans, target.net);
    if (!source) {
      // Antes se retornaba en silencio: el desplegable parecía aceptar la selección (origenId se
      // escribía igualmente arriba) pero nunca aparecía el fantasma/Ldesvio, sin ningún indicio
      // de que algo fallara. Ahora se muestra el error en lugar de fallar de forma invisible.
      engineRef.current.triggerAlert(
        'No se pudo asociar',
        `No se encontró el bajante de origen (${originBajanteId}) en el piso superior. Intenta reabrir el panel o recargar el piso.`,
      );
      return;
    }

    const commit = () => {
      if (prevOrigen) {
        const [prevPlanId, prevBajId] = splitPtr(prevOrigen, '');
        if (prevPlanId && prevBajId)
          clearBajanteAssociation(
            eng,
            prevPlanId,
            prevBajId,
            selElement.net || 'san',
            `${currentPlanId}|${selElement.id}`,
            planosCtx.plans,
          );
      }
      applyBajanteAssociation(eng, source, target, planosCtx.plans);
      setSelElement({ ...selElement, origenId: v });
    };

    if (isAligned(source, target)) {
      commit();
      return;
    }
    const confirmacion = confirmacionDesalineado({
      variante: 'origen',
      source,
      target,
      nivelSource: originPlan?.nivel,
      nivelTarget: selectedNivel,
    });
    triggerConfirm(confirmacion.title, confirmacion.message, commit, 'Aceptar');
  };

  return (
    <div
      style={{
        padding: '10px 12px 8px',
        borderBottom: '1px solid #3a494a',
        opacity: 1,
        pointerEvents: 'auto',
      }}
    >
      <div
        style={{
          fontFamily: "'Geist',monospace",
          fontSize: 12,
          color: '#849495',
          marginBottom: 6,
          textTransform: 'uppercase',
          letterSpacing: 1,
        }}
      >
        Asociación de bajante
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div>
          <div
            style={{
              fontSize: 12,
              color: '#6b8cae',
              fontFamily: "'Geist',monospace",
              marginBottom: 2,
              textTransform: 'uppercase',
              letterSpacing: 0.5,
            }}
          >
            Origen (piso actual)
          </div>
          <div
            style={{
              padding: '4px 6px',
              background: '#1e2024',
              border: '1px solid #3a494a',
              borderRadius: 3,
              color: '#6b8cae',
              fontSize: 12,
              fontFamily: "'Geist',monospace",
            }}
          >
            {selectedNivel !== null ? pisoLbl(selectedNivel) : '—'}
          </div>
        </div>
        <div>
          <div
            style={{
              fontSize: 12,
              color: '#6b8cae',
              fontFamily: "'Geist',monospace",
              marginBottom: 2,
              textTransform: 'uppercase',
              letterSpacing: 0.5,
            }}
          >
            Destino
          </div>
          <div style={{ position: 'relative', width: '100%' }}>
            <select
              aria-label="Seleccionar destino de descarga"
              value={selElement.descargaEnId || ''}
              onChange={(e) => associate(e.target.value || null)}
              style={{
                ...BajanteAsociacion_S1,
                paddingRight: selElement.descargaEnId ? 26 : undefined,
              }}
            >
              <option value="">Sin destino</option>
              {gruposDestino(lowerFloorsRamales, planosCtx.plans, pisoLbl, selElement.id).map(
                (group) => (
                  <optgroup key={group.planId} label={group.label}>
                    {group.options.map((o) => (
                      <option key={o.value} value={o.value} disabled={o.disabled}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ),
              )}
            </select>
            {selElement.descargaEnId && (
              <button
                type="button"
                aria-label="Quitar asociación"
                onClick={() => associate(null)}
                style={{
                  position: 'absolute',
                  right: 4,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  padding: '1px 5px',
                  background: '#1e2024',
                  border: '1px solid var(--line)',
                  borderRadius: 2,
                  color: 'var(--txt3)',
                  cursor: 'pointer',
                  fontSize: 11,
                  lineHeight: 1.2,
                }}
              >
                ✕
              </button>
            )}
          </div>
        </div>
        {upperFloorGroup && (
          <div>
            <div
              style={{
                fontSize: 12,
                color: '#6b8cae',
                fontFamily: "'Geist',monospace",
                marginBottom: 2,
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              Origen (piso superior)
            </div>
            <div style={{ position: 'relative', width: '100%' }}>
              <select
                aria-label="Seleccionar origen de descarga"
                value={selElement.origenId || ''}
                onChange={(e) => associateOrigin(e.target.value || null)}
                style={{
                  ...BajanteAsociacion_S1,
                  paddingRight: selElement.origenId ? 26 : undefined,
                }}
              >
                <option value="">Sin origen</option>
                {gruposOrigen(upperFloorGroup, planosCtx.plans, pisoLbl).map((group) => (
                  <optgroup key={group.planId} label={group.label}>
                    {group.options.map((o) => (
                      <option key={o.value} value={o.value} disabled={o.disabled}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {selElement.origenId && (
                <button
                  type="button"
                  aria-label="Quitar origen"
                  onClick={() => associateOrigin(null)}
                  style={{
                    position: 'absolute',
                    right: 4,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    padding: '1px 5px',
                    background: '#1e2024',
                    border: '1px solid var(--line)',
                    borderRadius: 2,
                    color: 'var(--txt3)',
                    cursor: 'pointer',
                    fontSize: 11,
                    lineHeight: 1.2,
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
