// Harness de rendimiento WebGL/isometría en el NAVEGADOR: escena three.js con N cubos
// instanciados, mide FPS girando 3 s, draw calls y memoria de GPU (renderer.info),
// construcción y dispose, 5 ciclos abrir/cerrar y pérdida/restauración de contexto.
// Sin app, sin Supabase, sin red. Lo consume performance/browser/tests/webgl.spec.ts.
import * as THREE from 'three';

export interface WebglCaso {
  cubos: number;
  construccionMs: number;
  frames: number;
  segundos: number;
  fps: number;
  drawCalls: number;
  triangulos: number;
  geometrias: number;
  texturas: number;
  disposeMs: number;
  geometriasTrasDispose: number;
  texturasTrasDispose: number;
}

export interface WebglCiclo {
  ciclo: number;
  geometriasAntesDispose: number;
  geometriasTrasDispose: number;
  texturasTrasDispose: number;
}

export interface WebglContexto {
  extensionDisponible: boolean;
  perdido: boolean;
  restaurado: boolean;
  /** Desde restoreContext() hasta el evento webglcontextrestored (ms). */
  restauracionMs: number;
  /** Primer render tras restaurar: re-subida perezosa de recursos por three (ms). */
  primerFrameMs: number;
  pixelesNoNegros: number;
  /** Lo que three realmente hace, medido: recursos re-subidos en el primer render. */
  geometriasTrasRestaurar: number;
}

export interface WebglPerfResultado {
  navegador: string;
  glInfo: string;
  memoriaBase: { geometrias: number; texturas: number };
  casos: WebglCaso[];
  ciclos: WebglCiclo[];
  contexto: WebglContexto;
}

declare global {
  interface Window {
    __webglHarness: {
      run: (opciones?: {
        cubos?: number[];
        segundosFps?: number;
        ciclos?: number;
      }) => Promise<WebglPerfResultado>;
    };
  }
}

const ANCHO = 1280;
const ALTO = 720;

const redondear = (x: number, decimales: number): number => {
  const f = 10 ** decimales;
  return Math.round(x * f) / f;
};

function glInfo(gl: WebGL2RenderingContext): string {
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = debug
    ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
    : String(gl.getParameter(gl.RENDERER));
  const vendor = debug
    ? String(gl.getParameter(debug.UNMASKED_VENDOR_WEBGL))
    : String(gl.getParameter(gl.VENDOR));
  return `${vendor} / ${renderer} (${gl.getParameter(gl.VERSION)})`;
}

/** Escena isométrica mínima: cubos instanciados en una grilla 3D, luz ambiental + direccional. */
function crearEscena(cubos: number): {
  escena: THREE.Scene;
  camara: THREE.PerspectiveCamera;
  malla: THREE.InstancedMesh;
} {
  const escena = new THREE.Scene();
  escena.background = new THREE.Color(0x0b1220);
  const camara = new THREE.PerspectiveCamera(55, ANCHO / ALTO, 0.1, 2000);
  camara.position.set(0, 0, 70);
  escena.add(new THREE.AmbientLight(0xffffff, 1.2));
  const direccional = new THREE.DirectionalLight(0xffffff, 2);
  direccional.position.set(30, 40, 50);
  escena.add(direccional);
  const geometria = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.6 });
  const malla = new THREE.InstancedMesh(geometria, material, cubos);
  const dummy = new THREE.Object3D();
  const lado = Math.ceil(Math.cbrt(cubos));
  for (let i = 0; i < cubos; i++) {
    dummy.position.set(
      ((i % lado) - lado / 2) * 1.6,
      ((Math.floor(i / lado) % lado) - lado / 2) * 1.6,
      (Math.floor(i / (lado * lado)) - lado / 2) * 1.6,
    );
    dummy.rotation.set(i * 0.01, i * 0.02, 0);
    dummy.updateMatrix();
    malla.setMatrixAt(i, dummy.matrix);
  }
  malla.instanceMatrix.needsUpdate = true;
  escena.add(malla);
  return { escena, camara, malla };
}

function disposeEscena(escena: THREE.Scene, malla: THREE.InstancedMesh): void {
  escena.remove(malla);
  malla.geometry.dispose();
  (malla.material as THREE.Material).dispose();
  malla.dispose();
  escena.clear();
}

export async function run(opciones?: {
  cubos?: number[];
  segundosFps?: number;
  ciclos?: number;
}): Promise<WebglPerfResultado> {
  const estado = document.getElementById('estado');
  const cubosLista = opciones?.cubos ?? [500, 2000, 5000, 10000];
  const segundosFps = opciones?.segundosFps ?? 3;
  const ciclosN = opciones?.ciclos ?? 5;

  const canvas = document.getElementById('escena') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(ANCHO, ALTO, false);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const infoGl = glInfo(gl);
  const memoriaBase = {
    geometrias: renderer.info.memory.geometries,
    texturas: renderer.info.memory.textures,
  };

  const casos: WebglCaso[] = [];
  for (const cubos of cubosLista) {
    if (estado) estado.textContent = `Midiendo WebGL ${cubos} cubos…`;
    const t0 = performance.now();
    const { escena, camara, malla } = crearEscena(cubos);
    const construccionMs = performance.now() - t0;

    // FPS durante `segundosFps` girando la malla.
    const inicio = performance.now();
    let frames = 0;
    await new Promise<void>((resolve) => {
      const frame = (): void => {
        frames++;
        malla.rotation.y += 0.01;
        renderer.render(escena, camara);
        if (performance.now() - inicio < segundosFps * 1000) requestAnimationFrame(frame);
        else resolve();
      };
      requestAnimationFrame(frame);
    });
    const segundos = (performance.now() - inicio) / 1000;

    // Un render extra para leer info con la escena completa.
    renderer.render(escena, camara);
    const info = renderer.info;
    // Snapshot ANTES de dispose: renderer.info es un objeto vivo que dispose muta.
    const drawCalls = info.render.calls;
    const triangulos = info.render.triangles;
    const geometrias = info.memory.geometries;
    const texturas = info.memory.textures;
    const t1 = performance.now();
    disposeEscena(escena, malla);
    const disposeMs = performance.now() - t1;
    casos.push({
      cubos,
      construccionMs: redondear(construccionMs, 2),
      frames,
      segundos: redondear(segundos, 2),
      fps: redondear(frames / segundos, 1),
      drawCalls,
      triangulos,
      geometrias,
      texturas,
      disposeMs: redondear(disposeMs, 2),
      geometriasTrasDispose: info.memory.geometries,
      texturasTrasDispose: info.memory.textures,
    });
  }

  // 5 ciclos abrir/cerrar: renderer.info.memory no debe crecer monótonamente.
  const ciclos: WebglCiclo[] = [];
  for (let ciclo = 1; ciclo <= ciclosN; ciclo++) {
    if (estado) estado.textContent = `Ciclo WebGL ${ciclo}/${ciclosN}…`;
    const { escena, camara, malla } = crearEscena(500);
    renderer.render(escena, camara);
    const antes = renderer.info.memory.geometries;
    disposeEscena(escena, malla);
    ciclos.push({
      ciclo,
      geometriasAntesDispose: antes,
      geometriasTrasDispose: renderer.info.memory.geometries,
      texturasTrasDispose: renderer.info.memory.textures,
    });
  }

  // Pérdida/restauración de contexto con WEBGL_lose_context.
  if (estado) estado.textContent = 'Simulando pérdida de contexto WebGL…';
  const contexto = await medirContexto(renderer, gl);

  renderer.dispose();
  renderer.forceContextLoss();
  if (estado) estado.textContent = 'Listo.';
  return {
    navegador: navigator.userAgent,
    glInfo: infoGl,
    memoriaBase,
    casos,
    ciclos,
    contexto,
  };
}

function esperarEvento(objetivo: EventTarget, tipo: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const temporizador = setTimeout(() => {
      objetivo.removeEventListener(tipo, alOcurrir);
      resolve(false);
    }, timeoutMs);
    const alOcurrir = (): void => {
      clearTimeout(temporizador);
      objetivo.removeEventListener(tipo, alOcurrir);
      resolve(true);
    };
    objetivo.addEventListener(tipo, alOcurrir, { once: true });
  });
}

/**
 * three.js enruta webglcontextlost/restored: al perder el contexto marca el renderer como
 * perdido y los render pasan a ser no-ops; al restaurar re-inicializa el estado GL y los
 * recursos (geometrías, texturas, programas) se re-suben de forma perezosa en el próximo
 * render. Aquí se mide exactamente eso: evento de restauración, costo del primer render y
 * que el framebuffer vuelva a tener píxeles del cubo (clear negro + cualquier no-negro).
 */
async function medirContexto(
  renderer: THREE.WebGLRenderer,
  gl: WebGL2RenderingContext,
): Promise<WebglContexto> {
  const canvas = renderer.domElement;
  const ext = gl.getExtension('WEBGL_lose_context');
  const { escena, camara, malla } = crearEscena(500);
  renderer.render(escena, camara);
  if (!ext) {
    disposeEscena(escena, malla);
    return {
      extensionDisponible: false,
      perdido: false,
      restaurado: false,
      restauracionMs: 0,
      primerFrameMs: 0,
      pixelesNoNegros: 0,
      geometriasTrasRestaurar: renderer.info.memory.geometries,
    };
  }

  const perdidoP = esperarEvento(canvas, 'webglcontextlost', 2000);
  ext.loseContext();
  const perdido = await perdidoP;
  // Chrome exige que el evento lost termine de despacharse (macrotarea) antes de restaurar.
  await new Promise((resolve) => setTimeout(resolve, 0));

  const restauradoP = esperarEvento(canvas, 'webglcontextrestored', 15000);
  const t0 = performance.now();
  let errorRestaurar = '';
  try {
    ext.restoreContext();
  } catch (error) {
    errorRestaurar = String(error);
  }
  const restaurado = await restauradoP;
  const restauracionMs = performance.now() - t0;
  if (!restaurado) {
    console.error('contexto no restaurado', { errorRestaurar, isLost: gl.isContextLost() });
  }

  // Clear negro para que cualquier píxel no-negro demuestre que la escena volvió a dibujar.
  renderer.setClearColor(0x000000, 1);
  escena.background = null;
  const t1 = performance.now();
  renderer.render(escena, camara);
  const primerFrameMs = performance.now() - t1;
  const pixeles = new Uint8Array(ANCHO * ALTO * 4);
  gl.readPixels(0, 0, ANCHO, ALTO, gl.RGBA, gl.UNSIGNED_BYTE, pixeles);
  let pixelesNoNegros = 0;
  for (let i = 0; i < pixeles.length; i += 4) {
    if (pixeles[i] + pixeles[i + 1] + pixeles[i + 2] > 0) pixelesNoNegros++;
  }
  const geometriasTrasRestaurar = renderer.info.memory.geometries;
  disposeEscena(escena, malla);
  return {
    extensionDisponible: true,
    perdido,
    restaurado,
    restauracionMs: redondear(restauracionMs, 1),
    primerFrameMs: redondear(primerFrameMs, 1),
    pixelesNoNegros,
    geometriasTrasRestaurar,
  };
}

window.__webglHarness = { run };
