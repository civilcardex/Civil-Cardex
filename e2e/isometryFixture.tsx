import { createRoot } from 'react-dom/client';
import DetalleAparatosViewer from '../src/modules/civilflow/components/aparatos3d/DetailAparatosViewer.tsx';
import { ProjectProvider } from '../src/modules/civilflow/context/ProjectContext.tsx';
import { IsometriaGeneral } from '../src/modules/civilflow/components/workarea/IsometryGeneral.tsx';
import type { useWorkAreaState } from '../src/modules/civilflow/components/useWorkAreaState.ts';
import '../src/modules/civilflow/components/workarea/isometry.css';

/** Dos escenas según la query: sin parámetros, la isometría general con UN plano ya
 *  confirmado (sin él, el aviso «No hay planos» cubre el lienzo); con `?aparatos`, el
 *  detalle de aparatos 3D. Lo consume isometryTablet.spec.ts, solo con red local. */

const state = {
  /* Un plano CONFIRMADO con nivel: sin esto el aviso «No hay planos para dibujar» cubre el
   * lienzo (ped. 2026-11-26) y los gestos de la prueba no tienen canvas utilizable. */
  plans: [
    {
      id: 1,
      name: 'Plano de prueba',
      status: 'confirmed',
      nivel: 1,
      scale: 100,
      file: new File([], 'plano.pdf', { type: 'application/pdf' }),
    },
  ],
  pisos: [],
  profs: [],
  redes: new Set(['af']),
} as unknown as ReturnType<typeof useWorkAreaState>;

const aparatos = new URLSearchParams(location.search).has('aparatos');
createRoot(document.getElementById('root')!).render(
  <div className="iso-workspace" style={{ display: 'flex', height: '95dvh' }}>
    {aparatos ? (
      <ProjectProvider>
        <DetalleAparatosViewer />
      </ProjectProvider>
    ) : (
      <IsometriaGeneral state={state} />
    )}
  </div>,
);
