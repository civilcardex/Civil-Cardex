/** Vista previa en canvas de un símbolo de accesorio RCI (Red Contra Incendio): reutiliza el motor
 *  real de dibujo del plano en vez de reinventar el glifo. Ej: accType 'VA' dibuja la válvula de
 *  alarma igual que en el dibujo. */
import { useEffect, useRef } from 'react';
import { drawExtremeAccessorySymbol } from '../../lib/PlanoEngine/renderers/renderAccessorySymbols.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../../lib/PlanoEngine/PlanoState.ts';

/** Motor mínimo para dibujar fuera del plano: solo lee zoom (escala) y lineWidthScale (grosor). */
const ENGINE_PREVIEW = { zoom: 1, lineWidthScale: 1 } as unknown as IPlanoEngineCore;

/** Ramal sintético: solo importa su red ('rci'), para que los especiales del proyecto se dibujen
 *  con su familia rci (drawRciSpecialSymbols). Ej: { net: 'rci' }. */
const RAMAL_PREVIEW = { net: 'rci' } as unknown as PlanoRamal;

/** Radio base de la miniatura: MENOS que el 9 del plano (drawRciSpecialSymbols lo amplía ×1.5, así
 *  que en el plano el símbolo es rad×1.5 pero en la miniatura no se sale del canvas). Con 6.5, el
 *  efectivo es 9.75 y la campana de VA (vástago ×1.4 + círculo ×0.35 = ×1.75) baja 17.06px desde
 *  el centro. Exportado para el test de límites (RCIRociador). Ej: RAD_PREVIEW_RCI = 6.5. */
export const RAD_PREVIEW_RCI = 6.5;

/** Desplazamiento vertical del centro de la miniatura (px, negativo = arriba): los glifos rci
 *  cuelgan hacia +py (vástagos de VA/VG, paleta de DF), así que el centro sube 2px para compensar
 *  y dejar margen abajo en canvas de 40/44/56px de alto. Ej: centro a 18px en canvas de 40px. */
export const DESPLAZAMIENTO_Y_PREVIEW_RCI = -2;

/** Canvas pequeño (56×56 CSS, dpr-aware) que pinta el símbolo con drawExtremeAccessorySymbol y
 *  args sintéticos centrados. Código vacío = símbolo genérico 'ESP' (fallback del motor).
 *  Ej: <RciSymbolPreview accType="DF" label="Detector de flujo (DF)" />. */
export function RciSymbolPreview({
  accType,
  label,
  width = 56,
  height = 56,
}: {
  accType: string;
  label: string;
  width?: number;
  height?: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(width * dpr);
    cv.height = Math.round(height * dpr);
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    try {
      drawExtremeAccessorySymbol({
        ctx,
        engine: ENGINE_PREVIEW,
        accType: accType.trim() || 'ESP',
        c: { x: width / 2, y: height / 2 + DESPLAZAMIENTO_Y_PREVIEW_RCI },
        dx: 1,
        dy: 0,
        px: 0,
        py: 1,
        outX: 0,
        outY: 1,
        rad: RAD_PREVIEW_RCI,
        ramal: RAMAL_PREVIEW,
      });
    } catch {
      // shortcut: preview decorativo — si un pintor nuevo lee algo del motor real que el stub no
      // tiene, se deja el hueco vacío antes que tumbar la tabla de edición.
    }
  }, [accType, width, height]);
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label}
      width={width}
      height={height}
      style={{
        width,
        height,
        display: 'block',
        border: '1px solid var(--line)',
        borderRadius: 4,
        background: 'var(--bg2)',
        boxSizing: 'border-box',
      }}
    />
  );
}
