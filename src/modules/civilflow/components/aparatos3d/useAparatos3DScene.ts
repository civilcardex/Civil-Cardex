import { useEffect, useRef } from 'react';
import type * as THREE_NS from 'three';
import { dibujarGizmoEjes } from './axisGizmo.ts';
import { attachAntiAutoscroll } from '../shared/controls3d';
import { disposeEscena, montarEscena } from '../shared/threeStage';
import type { EscenaBase } from '../shared/threeStage';
import { devError } from '../../../../utils/devError.ts';

export type Three = typeof THREE_NS;
type Grupo3D = THREE_NS.Group;

/** API imperativa de la escena — vive en un ref; los handlers de UI la leen directo. */
export interface Aparatos3DApi {
  /** Pide un cuadro (lo usa el tween de cámara compartido, render bajo demanda). */
  pedirFrame: () => void;
  THREE: Three;
  scene: THREE_NS.Scene;
  camP: THREE_NS.PerspectiveCamera;
  camO: THREE_NS.OrthographicCamera;
  controls: EscenaBase['controls'];
  renderer: THREE_NS.WebGLRenderer;
  keyLight: THREE_NS.DirectionalLight;
  fillLight: THREE_NS.DirectionalLight;
  /** Grupos GLB por modelKey (todos visible=false hasta que se selecciona un aparato). */
  grupos: Map<string, Grupo3D>;
  grupoActivo: Grupo3D | null;
  /** Centro/radio del modelo activo (o del ensamble completo antes de seleccionar). */
  mc: THREE_NS.Vector3;
  mr: number;
  /** Pose ISO por defecto (calculada al terminar la carga del catálogo). */
  defPos: THREE_NS.Vector3 | null;
  defTgt: THREE_NS.Vector3 | null;
  orthoOn: boolean;
  /** Re-encuadre de la vista orto activa (se re-corre en resize). */
  reencuadreOrto: (() => void) | null;
  cancelAnim: number | null;
  /** Recalcula tamaño del renderer/aspect tras un resize del contenedor. */
  ajustar?: () => void;
}

export type Aparatos3DApiRef = React.MutableRefObject<Aparatos3DApi | null>;

/** Monta el visor de aparatos sobre threeStage y pinta solo cuando cambia la escena o se mueve la cámara; conserva el drawing buffer (captura PNG) y sombras básicas (algunos drivers rechazan el sampler de comparación y dejan el modelo en blanco).
 * Ej: desmonte en la carrera de StrictMode -> reutiliza el mismo canvas/contexto en vez de perderlo con forceContextLoss. */
export function useAparatos3DScene(
  wrapRef: React.RefObject<HTMLDivElement | null>,
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  gizmoRef: React.RefObject<HTMLCanvasElement | null>,
): Aparatos3DApiRef {
  const apiRef = useRef<Aparatos3DApi | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    let cancelled = false;
    let detachAntiAutoscroll: (() => void) | null = null;
    let raf = 0;
    let restaurarColor: (() => void) | null = null;
    const ro = new ResizeObserver(() => apiRef.current?.ajustar?.());

    (async () => {
      // Base común (preserveDrawingBuffer: captura PNG del visor; cmLegacy: pipeline r128).
      const base = await montarEscena(canvas, {
        maxDistance: 200,
        preserveDrawingBuffer: true,
        fillPos: [-10, 5, -6],
        cmLegacy: true,
        // Evita sampler2DShadow: algunos drivers rechazan la textura de comparación y dejan el modelo en blanco.
        sombrasBasicas: true,
        sombrasEstaticas: true,
      });
      if (cancelled) {
        // CANCELLADO del race de StrictMode: sin forceContextLoss — el remonte siguiente
        // reutiliza este MISMO canvas y su contexto (con force loss moría con
        // «precision» de null y la isometría quedaba vacía).
        disposeEscena(base, undefined, false);
        return;
      }
      restaurarColor = base.restaurarColor;
      const { THREE, scene, camP, camO, controls, renderer, keyLight, fillLight } = base;
      scene.add(keyLight.target);

      // Botón central sin autoscroll nativo de Chrome (compite con el pan que acabamos de
      // asignarle).
      detachAntiAutoscroll = attachAntiAutoscroll(canvas);

      const api: Aparatos3DApi = {
        THREE,
        scene,
        camP,
        camO,
        controls,
        renderer,
        keyLight,
        fillLight,
        grupos: new Map(),
        grupoActivo: null,
        mc: new THREE.Vector3(),
        mr: 5,
        defPos: null,
        defTgt: null,
        orthoOn: false,
        reencuadreOrto: null,
        cancelAnim: null,
        pedirFrame,
      };
      apiRef.current = api;

      const ajustar = () => {
        const w = Math.max(1, wrap.clientWidth);
        const h = Math.max(1, wrap.clientHeight);
        renderer.setSize(w, h, false);
        camP.aspect = w / h;
        camP.updateProjectionMatrix();
        // La orto se re-encuadra con su propia fórmula (el original solo tocaba aspect en persp).
        api.reencuadreOrto?.();
        pedirFrame();
      };
      api.ajustar = ajustar;
      ajustar();
      ro.observe(wrap);

      const camActiva = (): THREE_NS.Camera => (api.orthoOn ? camO : camP);
      function pedirFrame(): void {
        if (!raf) raf = requestAnimationFrame(loop);
      }
      function loop(): void {
        raf = 0;
        const moved = controls.update();
        const cam = camActiva();
        dibujarGizmoEjes(gizmoRef.current, cam);
        renderer.render(scene, cam);
        if (moved) pedirFrame();
      }
      controls.addEventListener('change', pedirFrame);
      pedirFrame();
    })().catch((e: unknown) => devError('[aparatos3d] init escena', e));

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      detachAntiAutoscroll?.();
      disposeEscena(apiRef.current, restaurarColor ?? undefined);
      apiRef.current = null;
      // Limitación conocida: ColorManagement es un flag GLOBAL del singleton three — si
      // dos visores 3D llegaran a convivir montados, el desmonte de este re-activaría CM
      // bajo los pies del otro. Hoy cada visor vive en su ruta (montaje exclusivo).
    };
    // Montaje único de la escena (el api es imperativo; Strict Mode remonta y re-crea limpio).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return apiRef;
}

/** Centra el mapa de sombras en el modelo sin cambiar la dirección de la luz principal. */
export function colocarRigLuz(api: Aparatos3DApi, mc: THREE_NS.Vector3, mr: number): void {
  api.mc.copy(mc);
  api.mr = mr;
  const { keyLight, renderer } = api;
  keyLight.target.position.copy(mc);
  keyLight.position
    .set(8, 16, 10)
    .setLength(mr * 3)
    .add(mc);
  const shadow = keyLight.shadow;
  const alcance = mr * 1.15;
  shadow.camera.left = -alcance;
  shadow.camera.right = alcance;
  shadow.camera.top = alcance;
  shadow.camera.bottom = -alcance;
  shadow.camera.near = mr;
  shadow.camera.far = mr * 5;
  shadow.camera.updateProjectionMatrix();
  shadow.bias = -0.0002;
  shadow.normalBias = mr * 0.005;
  renderer.shadowMap.needsUpdate = true;
  api.camP.near = mr * 0.001;
  api.camP.far = mr * 200;
  api.camP.updateProjectionMatrix();
}
