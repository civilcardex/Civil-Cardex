import type { RefObject } from 'react';
import { btnVista } from './viewButtons';

/** Chrome COMPARTIDO de los visores 3D con canvas (cuarto de bombas RCI, red RCI y aparatos):
 *  overlay de carga con barra de progreso, overlay de error con reintento, cluster de
 *  vistas + reset y gizmo de ejes. El armado de escena y los pies de selección quedan en
 *  cada visor. Ej: <Visor3DOverlays ready pct={pct} error={error} vista={vista} ... />. */

const OVERLAY_BG = '#0d1117';

/** Overlays de carga y error. Pintarlos SIEMPRE (deciden solos por ready/error). */
export function Visor3DCargaError(props: {
  ready: boolean;
  error: string | null;
  pct: number;
  /** Texto de carga; vacío/ausente -> "Procesando modelo 3D…" (aparatos no
   *  tiene texto propio ni estado de error). */
  cargaTxt?: string;
  /** Fuente mono del visor (cada visor tiene la suya). */
  mono: string;
  /** Reintentar tras un fallo. Opcional: con error=null el botón nunca se pinta. */
  onReintentar?: () => void;
}): React.JSX.Element {
  const { ready, error, pct, cargaTxt, mono, onReintentar } = props;
  return (
    <>
      {!ready && error == null && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: OVERLAY_BG,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 16,
            zIndex: 200,
          }}
        >
          <span
            style={{
              fontSize: '0.72rem',
              color: '#7d8590',
              letterSpacing: '.04em',
              fontFamily: mono,
            }}
          >
            {cargaTxt || 'Procesando modelo 3D…'}
          </span>
          <div
            style={{
              width: 200,
              height: 2,
              background: '#30363d',
              borderRadius: 1,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                height: '100%',
                background: '#1f6feb',
                width: `${pct}%`,
                transition: 'width .3s',
                borderRadius: 1,
              }}
            />
          </div>
        </div>
      )}

      {error != null && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: OVERLAY_BG,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            zIndex: 200,
          }}
        >
          <span
            style={{
              fontSize: '0.72rem',
              color: '#f85149',
              letterSpacing: '.04em',
              fontFamily: mono,
              maxWidth: 320,
              textAlign: 'center',
            }}
          >
            {error}
          </span>
          <button type="button" style={btnVista(false)} onClick={onReintentar}>
            Reintentar
          </button>
        </div>
      )}
    </>
  );
}

/** Cluster "vista" + botón ⟳ de reset (bottom-left) y gizmo de ejes (bottom-right). */
export function Visor3DVistaYGizmo<K extends string>(props: {
  vista: K;
  /** Claves/etiquetas de vista del visor (BOTONES_VISTA compartido). */
  botones: ReadonlyArray<{ key: K; label: string }>;
  onVista: (key: K) => void;
  onReset: () => void;
  gizmoRef: RefObject<HTMLCanvasElement | null>;
  /** Rótulo "vista" en mayúsculas (default). Aparatos lo pinta en minúscula. */
  rotuloMayusculas?: boolean;
  /** Botón ⟳ en azul destacado (default). Aparatos usa el color inactivo de btnVista. */
  resetDestacado?: boolean;
}): React.JSX.Element {
  const { vista, botones, onVista, onReset, gizmoRef, rotuloMayusculas, resetDestacado } = props;
  return (
    <>
      {/* Cluster de vistas + reset */}
      <div
        style={{
          position: 'absolute',
          bottom: 20,
          left: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
          zIndex: 100,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            fontSize: '0.60rem',
            color: '#7d8590',
            marginBottom: 2,
            letterSpacing: '.04em',
            textTransform: rotuloMayusculas === false ? 'none' : 'uppercase',
          }}
        >
          vista
        </div>
        <div style={{ display: 'flex', gap: 4, pointerEvents: 'auto' }}>
          {botones.map((b) => (
            <button
              key={b.key}
              type="button"
              style={btnVista(vista === b.key)}
              onClick={() => onVista(b.key)}
            >
              {b.label}
            </button>
          ))}
          <span
            style={{
              width: 1,
              background: '#30363d',
              margin: '0 2px',
              display: 'inline-block',
              height: 26,
            }}
          />
          <button
            type="button"
            style={
              resetDestacado === false ? btnVista(false) : { ...btnVista(false), color: '#388bfd' }
            }
            onClick={onReset}
            title="Resetear vista"
          >
            ⟳
          </button>
        </div>
      </div>

      {/* Gizmo de ejes */}
      <canvas
        ref={gizmoRef}
        width={80}
        height={80}
        style={{
          position: 'absolute',
          bottom: 80,
          right: 16,
          width: 80,
          height: 80,
          zIndex: 100,
          pointerEvents: 'none',
          opacity: 0.85,
        }}
      />
    </>
  );
}
