/** Controles de calibración del plano: barra superior de estado (nombre, escala leída en pantalla, zoom y botón Ajustar) y panel derecho (nivel, origen, ejes y guardar), envolviendo el visor como children.
 *  Solo muestra y pide acciones: la única confirmación de la escala sigue siendo guardarConfig en el padre, así que un factor inválido nunca se guarda desde aquí.
 *  Ej: Δ X/Y >5 % se ve ámbar en la barra, pero guardar lo rechaza el padre. */
import type { ReactNode } from 'react';
import { escalaDePapel } from '../../utils/planScale.ts';
import { PlanoConfigurator_S2 } from './PlanConfigurator.styles.ts';
import { PanelCalibracion, type PanelCalibracionProps } from './CalibrationPanel';

export interface PlanCalibrationControlsProps extends Omit<
  PanelCalibracionProps,
  'onQuitarOrigen' | 'onQuitarFactorX' | 'onQuitarFactorY'
> {
  /** Nombre del plano, a la izquierda de la barra superior. */
  planName: string;
  /** Zoom de pantalla del visor (%), solo lectura: la rueda y Ajustar lo cambian en el padre. */
  zoom: number;
  /** Encuadra la lámina en el contenedor (botón «⊞ Ajustar» de la barra). */
  onFitView: () => void;
  /** Visor del plano (lienzo + overlay), que este componente ubica a la izquierda del panel. */
  children: ReactNode;
  /** Quitar el origen/factor desde el panel: estos setters reponen el estado que el padre comparte con el visor. */
  onSetOrigen: (v: { x_px: number; y_px: number } | null) => void;
  onSetFactorX: (v: number | null) => void;
  onSetFactorY: (v: number | null) => void;
  onSetScaleM: (v: number | null) => void;
}

/** Barra de estado + panel de configuración alrededor del visor; recibe los callback del padre y no guarda nada por su cuenta. */
export function PlanCalibrationControls({
  planName,
  zoom,
  onFitView,
  children,
  cal,
  planNivel,
  planId,
  pisos,
  plans,
  isPdf,
  saved,
  hasSaved,
  onUpdateNivel,
  onSetDefinedScale,
  onSetPreScale,
  onActivarOrigen,
  onSetLenX,
  onSetLenY,
  onActivarCalX,
  onActivarCalY,
  onGuardar,
  onMarcarModificado,
  onSetOrigen,
  onSetFactorX,
  onSetFactorY,
  onSetScaleM,
}: PlanCalibrationControlsProps) {
  const { scaleM, factorX, factorY } = cal;
  const diffPct = factorX && factorY && scaleM ? (Math.abs(factorX - factorY) / scaleM) * 100 : 0;

  return (
    <>
      {/* Barra de estado */}
      <div style={PlanoConfigurator_S2}>
        <span
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: 'var(--txt)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: 230,
          }}
        >
          {planName}
        </span>
        {scaleM && (
          <>
            <span style={{ fontSize: 13, color: 'var(--txt2)', fontFamily: 'monospace' }}>
              ✓ 1 cm ={' '}
              <strong style={{ color: 'var(--acc)' }}>
                {escalaDePapel(scaleM, isPdf).toFixed(4)} m
              </strong>
            </span>
            {factorX && factorY && (
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  fontFamily: 'monospace',
                  color: diffPct > 5 ? '#f59e0b' : 'var(--ok)',
                }}
              >
                Δ {diffPct.toFixed(1)}% {diffPct <= 5 ? '✓' : '⚠'}
              </span>
            )}
          </>
        )}
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 12, color: 'var(--txt4)' }}>{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={onFitView}
          title="Ajustar vista"
          style={{
            padding: '2px 8px',
            background: 'var(--bg3)',
            border: '1px solid var(--line)',
            borderRadius: 3,
            color: 'var(--txt3)',
            cursor: 'pointer',
            fontSize: 12,
          }}
        >
          ⊞ Ajustar
        </button>
      </div>

      {/* Área principal: visor (children) + panel de configuración */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', overflow: 'hidden' }}>
        {children}

        {/* Derecha: panel de configuración - compacto */}
        <PanelCalibracion
          cal={cal}
          planNivel={planNivel}
          planId={planId}
          pisos={pisos}
          plans={plans}
          isPdf={isPdf}
          saved={saved}
          hasSaved={hasSaved}
          onUpdateNivel={onUpdateNivel}
          onSetDefinedScale={onSetDefinedScale}
          onSetPreScale={onSetPreScale}
          onActivarOrigen={onActivarOrigen}
          onQuitarOrigen={() => {
            onSetOrigen(null);
            onMarcarModificado();
          }}
          onSetLenX={onSetLenX}
          onSetLenY={onSetLenY}
          onActivarCalX={onActivarCalX}
          onActivarCalY={onActivarCalY}
          onQuitarFactorX={() => {
            onSetFactorX(null);
            onSetLenX('');
            if (factorY) {
              onSetScaleM(factorY);
              onSetDefinedScale(escalaDePapel(factorY, isPdf));
            } else {
              onSetScaleM(null);
              onSetDefinedScale(null);
            }
            onMarcarModificado();
          }}
          onQuitarFactorY={() => {
            onSetFactorY(null);
            onSetLenY('');
            if (factorX) {
              onSetScaleM(factorX);
              onSetDefinedScale(escalaDePapel(factorX, isPdf));
            } else {
              onSetScaleM(null);
              onSetDefinedScale(null);
            }
            onMarcarModificado();
          }}
          onGuardar={onGuardar}
          onMarcarModificado={onMarcarModificado}
        />
      </div>
    </>
  );
}
