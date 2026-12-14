/** Visor 3D de detalle de un aparato sanitario (canvas three.js con sidebar y controles).
 *  Ej: doble clic en un aparato del catálogo -> inspección en 3D con cámara orbital. */
import { useCallback, useRef, useState } from 'react';
import AparatosSidebar from './AparatosSidebar.tsx';
import { MONO_3D } from '../shared/config3d';
import { COMPONENTS } from './aparatos3dData.ts';
import { colocarRigLuz, useAparatos3DScene } from './useAparatos3DScene.ts';
import { useGlbCatalogo } from './useGlbCatalog.ts';
import { encuadrarAparato, resetVista, vistaIso, vistaOrto, type VistaKey } from './cameraViews.ts';
import { BOTONES_VISTA } from '../shared/viewButtons';
import { Visor3DCargaError, Visor3DVistaYGizmo } from '../shared/viewer3DOverlays.tsx';

// Visor 3D "Detalle Aparatos" — port del HTML standalone a React + three 0.185 (GLTFLoader y
// OrbitControls de three/examples sustituyen el parser y controles hechos a mano del original;
// los GLB en public/models/aparatos/ son byte-exactos del adjunto).

export default function DetalleAparatosViewer(): React.JSX.Element {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gizmoRef = useRef<HTMLCanvasElement>(null);
  const apiRef = useAparatos3DScene(wrapRef, canvasRef, gizmoRef);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pct, setPct] = useState(0);
  const [ready, setReady] = useState(false);
  const [vista, setVista] = useState<VistaKey>('iso');

  useGlbCatalogo(apiRef, {
    onProgress: setPct,
    onReady: () => setReady(true),
  });

  // Toggle del original: clic sobre el aparato activo lo deselecciona (overlay vuelve; el
  // modelo queda visible detrás, como showModelForComp(null)).
  const handleSelect = useCallback(
    (id: number | null) => {
      const api = apiRef.current;
      setSelectedId(id);
      if (!api || id == null) return;
      const comp = COMPONENTS.find((c) => c.id === id);
      if (!comp) return;
      const grupo = api.grupos.get(comp.modelKey);
      if (!grupo) return;
      api.grupos.forEach((g) => {
        g.visible = false;
      });
      // Carrera de montaje (StrictMode/HMR): el grupo pudo quedar en una escena anterior
      // que nadie renderiza. add() re-parenta a la escena viva (idempotente).
      if (grupo.parent !== api.scene) api.scene.add(grupo);
      grupo.visible = true;
      api.grupoActivo = grupo;
      const THREE = api.THREE;
      const box = new THREE.Box3().setFromObject(grupo);
      const mc = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      colocarRigLuz(api, mc, size.length() / 2 || api.mr);
      encuadrarAparato(api, box);
      setVista('iso');
    },
    [apiRef],
  );

  const handleReset = useCallback(() => {
    const api = apiRef.current;
    if (api) resetVista(api, setVista);
  }, [apiRef]);

  const handleVista = useCallback(
    (k: VistaKey) => {
      const api = apiRef.current;
      if (!api) return;
      if (k === 'iso') vistaIso(api, setVista);
      else vistaOrto(api, k, setVista);
    },
    [apiRef],
  );

  return (
    <div
      data-tour="iso-panel iso-viewer-sidebar"
      style={{
        display: 'flex',
        flex: 1,
        minHeight: 0,
        position: 'relative',
        background: '#0d1117',
      }}
    >
      <AparatosSidebar selectedId={selectedId} onSelect={handleSelect} />

      <div
        ref={wrapRef}
        data-tour="iso-canvas"
        style={{ flex: 1, minWidth: 0, minHeight: 0, position: 'relative' }}
      >
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block' }} />

        {!selectedId && ready && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              background: '#0d1117',
              zIndex: 50,
              pointerEvents: 'none',
            }}
          >
            <div style={{ fontSize: '3rem', opacity: 0.18, marginBottom: 16 }}>⊙</div>
            <div
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: '0.85rem',
                color: '#7d8590',
                letterSpacing: '.08em',
                textAlign: 'center',
                lineHeight: 1.8,
              }}
            >
              Seleccione un aparato
              <br />
              para visualizar su detalle de instalación
            </div>
            <div
              style={{
                fontSize: '0.62rem',
                color: '#7d8590',
                opacity: 0.6,
                marginTop: 6,
                letterSpacing: '.05em',
              }}
            >
              ← use el listado de la izquierda
            </div>
          </div>
        )}

        <Visor3DCargaError ready={ready} error={null} pct={pct} mono={MONO_3D} />

        <Visor3DVistaYGizmo
          vista={vista}
          botones={BOTONES_VISTA}
          onVista={handleVista}
          onReset={handleReset}
          gizmoRef={gizmoRef}
          rotuloMayusculas={false}
          resetDestacado={false}
        />
      </div>
    </div>
  );
}
