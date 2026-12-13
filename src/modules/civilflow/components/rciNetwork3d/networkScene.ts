import type * as THREE_NS from 'three';

/** Escena base del mini visor de la red: renderer, cámaras y luces ya creados. */
export interface EscenaMiniRed {
  renderer: THREE_NS.WebGLRenderer;
  scene: THREE_NS.Scene;
  camP: THREE_NS.PerspectiveCamera;
  camO: THREE_NS.OrthographicCamera;
  liberar: () => void;
}

/**
 * Prepara la vista tridimensional de la red (renderer, cámaras y luces) y devuelve
 * `liberar` para soltar solo esos recursos al cerrarla.
 * Ej: al abrir otra red, llamar antes a `liberar` de la anterior para que quede una sola vista activa.
 */
export function crearEscenaMiniRed(
  THREE: typeof THREE_NS,
  canvas: HTMLCanvasElement,
): EscenaMiniRed {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x161b22);
  const camP = new THREE.PerspectiveCamera(50, 1, 0.01, 200);
  const camO = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100);
  // Luces del HTML 1394-1397 (r128 legacy → ×π, igual que el visor principal).
  const LEG = Math.PI;
  scene.add(new THREE.AmbientLight(0xffffff, 0.45 * LEG));
  const d1 = new THREE.DirectionalLight(0xffffff, 1.5 * LEG);
  d1.position.set(4, 8, 5);
  const d2 = new THREE.DirectionalLight(0x88aaff, 0.4 * LEG);
  d2.position.set(-5, 2, -4);
  const d3 = new THREE.DirectionalLight(0xffffff, 0.3 * LEG);
  d3.position.set(1, -3, -6);
  scene.add(d1, d2, d3);

  return {
    renderer,
    scene,
    camP,
    camO,
    liberar: () => liberarEscenaMiniRed(renderer, scene),
  };
}

/** Libera geometrías/materiales de la escena y el contexto del renderer; no toca recursos ajenos. Ej: se llama una vez al desmontar el mini visor. */
export function liberarEscenaMiniRed(
  renderer: THREE_NS.WebGLRenderer | null,
  scene: THREE_NS.Scene | null,
): void {
  if (scene) {
    scene.traverse((obj) => {
      const mesh = obj as import('three').Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as
        import('three').Material | import('three').Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
    scene.clear();
  }
  if (renderer) {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
