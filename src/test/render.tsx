import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { aplicarStubsDom } from './domStubs';

/**
 * Harness de render para los tests de componente (entorno jsdom por archivo:
 * `// @vitest-environment jsdom`).
 *
 * No usa @testing-library: createRoot + React.act basta para montar, consultar el DOM y
 * desmontar. Los stubs de jsdom (ResizeObserver, matchMedia, canvas 2D) se aplican solos.
 */

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

export interface RenderResult {
  container: HTMLElement;
  unmount: () => Promise<void>;
  /** Espera a que se vacíen los efectos y las microtareas pendientes. */
  flush: () => Promise<void>;
}

/** Monta un componente en un div suelto y devuelve sus utilidades (async: el primer
 *  render de React 19 es concurrente y necesita `act` para quedar despejado). */
export async function renderEnJsdom(ui: React.ReactNode): Promise<RenderResult> {
  aplicarStubsDom();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  const flush = async () => {
    await act(async () => {
      await Promise.resolve();
    });
  };
  const unmount = async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  };
  await act(async () => {
    root.render(ui);
  });
  return { container, unmount, flush };
}

/**
 * Monta y deja montado (con flush ya aplicado): devuelve el contenedor para
 * inspeccionarlo. Ojo: NO desmonta — es para tests de una sola mirada.
 */
export async function renderYVer(ui: React.ReactNode): Promise<HTMLElement> {
  const r = await renderEnJsdom(ui);
  await r.flush();
  return r.container;
}

/**
 * React 17+ mapea `onBlur` al evento `focusout` (no a `blur`) y `onChange` a `input`:
 * disparar los eventos del DOM a mano sin esos nombres NO llega al handler.
 */
// ponytail: escribirEnInput/blurEnInput borradas (auditoría ponytail) — 0 tests reales las
// usaban (solo el self-test). Si un test de formulario las necesita, resucitar del historial.
