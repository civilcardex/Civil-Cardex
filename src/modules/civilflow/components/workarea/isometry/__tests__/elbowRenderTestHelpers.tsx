// Arnés compartido de los tests del codo en isometría (elbowRender.test.tsx y hermano
// entre pisos). Cada llamada crea lienzo, llamadas y objetos nuevos: sin estado entre casos.

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useIsometriaRender } from '../useIsometryRender.ts';
import { project } from '../geometry.ts';
import type { IsoRamal, IsoBajante } from '../geometry.ts';

type Op = { op: string; args: unknown[] };

/** Raíces vivas creadas por `montar`: se guardan con su contenedor para desmontarlas al
 *  cerrar cada test (afterEach -> `desmontarTodos`) en vez de dejarlas colgando. */
const montados: { root: Root; cont: HTMLElement }[] = [];

/** Desmonta y retira del DOM todas las raíces creadas por `montar` desde el último cleanup. */
export function desmontarTodos() {
  for (const { root, cont } of montados.splice(0)) {
    act(() => {
      root.unmount();
    });
    cont.remove();
  }
}

/** Tangencia T1 del empalme: el moveTo inmediatamente anterior a su bezierCurveTo (el resto de
 *  moveTo son de otras tuberías, del triángulo de la flecha o de las etiquetas). */
export function t1DelEmpalme(calls: Op[]): number[] {
  const i = calls.findIndex((c) => c.op === 'bezierCurveTo');
  for (let j = i - 1; j >= 0; j--) {
    if (calls[j].op === 'moveTo') return calls[j].args as number[];
  }
  return [];
}

export function mkCanvas() {
  const calls: Op[] = [];
  const ctx = new Proxy(
    {},
    {
      get: (_t, k) => {
        if (k === 'canvas') return null;
        if (k === 'measureText') return () => ({ width: 10 });
        return (...args: unknown[]) => {
          calls.push({ op: String(k), args });
        };
      },
      set: () => true,
    },
  ) as unknown as CanvasRenderingContext2D;
  const canvas = {
    width: 800,
    height: 600,
    style: {},
    getContext: () => ctx,
    addEventListener: () => {},
    removeEventListener: () => {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
  return { canvas, calls };
}

export function montar(
  ramales: IsoRamal[],
  bajantes: IsoBajante[],
  nptMap: Record<number, number> = { 0: 0 },
) {
  const { canvas, calls } = mkCanvas();
  const props = {
    canvasRef: { current: canvas as unknown as HTMLCanvasElement },
    planImagesRef: { current: new Map() },
    dataByNet: { af: { ramales, bajantes } },
    activeNets: new Set(['af']),
    profByNet: { af: 0 },
    nptMap,
    pisos: [],
    rotZ: 45,
    rotX: -45,
    scaleZ: 1,
    zoom: 1,
    offX: 0,
    offY: 0,
    size: { w: 800, h: 600 },
    selTramo: null,
    showPlanos: false,
    confirmedPlanos: [],
    renderTick: 0,
    getIsoCoords: (x: number, y: number) => ({ x, y }),
    getZPix: (z: number) => z,
    pisosVisibles: null,
  };
  const cont = document.createElement('div');
  document.body.appendChild(cont);
  const Probe = () => useIsometriaRender(props) as never;
  const root = createRoot(cont);
  montados.push({ root, cont });
  act(() => {
    root.render(<Probe />);
  });
  return calls;
}

export function ramalHacia(pts: number[][], fin: string): IsoRamal {
  return {
    id: 'RAF1',
    net: 'af',
    tipo: 'ramal',
    pts,
    label: 'RAF1',
    ini: '',
    fin,
    planNivel: 0,
    planId: '1',
  } as unknown as IsoRamal;
}

export function montante(direccion: 'sube' | 'baja'): IsoBajante {
  return {
    id: 'MAF1_af',
    net: 'af',
    tipo: 'montante',
    code: 'MAF1',
    x: 100,
    y: 100,
    pisoBase: 'P1',
    pisoCima: 'P1',
    nptBase: 0,
    nptCima: 0,
    hVert: 0,
    dNominal: '1/2"',
    recibeDeIds: ['RAF1'],
    alimentaIds: [],
    descargaEnId: null,
    ucAcum: 0,
    ucExtra: 0,
    area_m2: 0,
    desplazamientos: {},
    direccion,
    planNivel: 0,
    planId: '1',
  } as unknown as IsoBajante;
}

// El vértice en PANTALLA del bajante de prueba (100,100) a z=0 con la cámara del harness.
export const UNION = project(100, 100, 0, 45, -45, 1, 1, 0, 0, 400, 300);
