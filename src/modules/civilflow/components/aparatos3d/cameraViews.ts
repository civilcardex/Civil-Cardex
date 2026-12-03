import type * as THREE_NS from 'three';
import type { Aparatos3DApi } from './useAparatos3DScene.ts';
import { animarCamaraHacia, aspectDe, proyeccionEsquinas } from '../shared/controls3d';
import { FOV_3D } from '../shared/config3d';

// Vistas de cámara — port fiel del original: ISO vuelve a persp interpolada (700 ms, ease-out
// cúbico); FRENTE/LATERAL/PLANTA encuadran la orto sobre el modelo activo con margen 8 %.

export type VistaKey = 'iso' | 'front' | 'side' | 'top';
// Derivado del canon (antes literal 50: divergía en silencio si FOV_3D cambiaba).
const TAN_HALF_FOV = Math.tan((FOV_3D / 2) * (Math.PI / 180));

/** Box3 del grupo activo (o del ensamble si no hay selección). */
function cajaActiva(api: Aparatos3DApi): THREE_NS.Box3 {
  const THREE = api.THREE;
  const box = new THREE.Box3();
  if (api.grupoActivo) box.setFromObject(api.grupoActivo);
  else for (const g of api.grupos.values()) box.expandByObject(g);
  if (box.isEmpty()) box.set(new THREE.Vector3(-5, -5, -5), new THREE.Vector3(5, 5, 5));
  return box;
}

/** Distancia de encuadre ISO del original: max(alto/2·tan, ancho/2·tan/aspect, mr/tan)·1.2. */
function distIso(api: Aparatos3DApi, box: THREE_NS.Box3): number {
  const size = box.getSize(new api.THREE.Vector3());
  const aspect = aspectDe(api.renderer.domElement);
  const dH = size.y / 2 / TAN_HALF_FOV;
  const dW = size.x / 2 / (TAN_HALF_FOV * aspect);
  const dR = api.mr / TAN_HALF_FOV;
  return Math.max(dH, dW, dR) * 1.2;
}

/** Vuelve a la cámara persp (las vistas ISO/animadas la usan). */
function activarPersp(api: Aparatos3DApi): void {
  api.orthoOn = false;
  api.controls.object = api.camP;
}

/** Muestra un aparato recién elegido en el siguiente cuadro, ya centrado. */
export function encuadrarAparato(api: Aparatos3DApi, box: THREE_NS.Box3): void {
  if (api.cancelAnim != null) cancelAnimationFrame(api.cancelAnim);
  api.cancelAnim = null;
  api.reencuadreOrto = null;
  activarPersp(api);
  const { pos, tgt } = poseIso(api, box);
  api.camP.position.copy(pos);
  api.controls.target.copy(tgt);
  api.camP.lookAt(tgt);
  api.pedirFrame();
}

/** Encuadre orto del original: proyecta las 8 esquinas de la caja sobre los ejes right/up de
 *  la vista, centra y fija halfW/halfH con margen 8 %, corregido por aspect. */
function encuadreOrto(
  api: Aparatos3DApi,
  box: THREE_NS.Box3,
  right: THREE_NS.Vector3,
  up: THREE_NS.Vector3,
): { halfW: number; halfH: number; radius: number } {
  const THREE = api.THREE;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const { minR, maxR, minU, maxU } = proyeccionEsquinas(
    (x, y, z) => new THREE.Vector3(x, y, z),
    box.min,
    box.max,
    center,
    right,
    up,
  );
  let halfW = Math.max(Math.abs(minR), Math.abs(maxR)) * 1.08;
  let halfH = Math.max(Math.abs(minU), Math.abs(maxU)) * 1.08;
  const aspect = aspectDe(api.renderer.domElement);
  if (halfW / halfH < aspect) halfW = halfH * aspect;
  else halfH = halfW / aspect;
  return { halfW, halfH, radius: size.length() / 2 || api.mr };
}

/** Cambia a la vista ortográfica FRENTE/LATERAL/PLANTA del aparato activo, encuadrada con
 *  margen 8 %. Ej: clic «FRENTE» -> la tina se ve de frente completa. */
export function vistaOrto(
  api: Aparatos3DApi,
  key: 'front' | 'side' | 'top',
  marcarBoton?: (k: VistaKey) => void,
): void {
  const THREE = api.THREE;
  const box = cajaActiva(api);
  const center = box.getCenter(new THREE.Vector3());
  const posVec =
    key === 'front'
      ? new THREE.Vector3(0, 0, 1)
      : key === 'side'
        ? new THREE.Vector3(1, 0, 0)
        : new THREE.Vector3(0, 1, 0);
  const up = key === 'top' ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  const right = key === 'side' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const { halfW, halfH, radius } = encuadreOrto(api, box, right, up);
  const camO = api.camO;
  camO.left = -halfW;
  camO.right = halfW;
  camO.top = halfH;
  camO.bottom = -halfH;
  camO.near = -radius * 20;
  camO.far = radius * 20;
  camO.up = up.clone();
  camO.position.copy(center).addScaledVector(posVec, radius * 5);
  camO.lookAt(center);
  camO.updateProjectionMatrix();
  api.orthoOn = true;
  api.controls.object = camO;
  api.controls.target.copy(center);
  // En resize se re-encuadra la misma vista.
  api.reencuadreOrto = () => vistaOrto(api, key, marcarBoton);
  api.pedirFrame();
  marcarBoton?.(key);
}

/** Pose ISO (pos + target) para una caja: dirección (1,1,1) a la distancia de encuadre. */
export function poseIso(
  api: Aparatos3DApi,
  box: THREE_NS.Box3,
): { pos: THREE_NS.Vector3; tgt: THREE_NS.Vector3 } {
  const THREE = api.THREE;
  const center = box.getCenter(new THREE.Vector3());
  const dir = new THREE.Vector3(1, 1, 1).normalize();
  const dist = distIso(api, box);
  return { pos: center.clone().addScaledVector(dir, dist), tgt: center };
}

/** Vista ISO (persp): dirección (1,1,1) normalizada a la distancia de encuadre del original. */
export function vistaIso(api: Aparatos3DApi, marcarBoton?: (k: VistaKey) => void): void {
  api.reencuadreOrto = null;
  const { pos, tgt } = poseIso(api, cajaActiva(api));
  if (api.orthoOn) activarPersp(api);
  animarCamaraHacia(api, pos, tgt);
  marcarBoton?.('iso');
}

/** Reset (⟳): vuelve a la pose ISO por defecto calculada al terminar la carga. */
export function resetVista(api: Aparatos3DApi, marcarBoton?: (k: VistaKey) => void): void {
  if (!api.defPos || !api.defTgt) {
    vistaIso(api, marcarBoton);
    return;
  }
  if (api.orthoOn) activarPersp(api);
  animarCamaraHacia(api, api.defPos.clone(), api.defTgt.clone());
  marcarBoton?.('iso');
}
