/** Canvas sin navegador para probar el motor. Ej: measureText devuelve 10 px. */
export function makeCanvas(): HTMLCanvasElement {
  const noop = () => {};
  const context = new Proxy(
    {},
    {
      get: (_target, key) =>
        key === 'canvas' ? null : key === 'measureText' ? () => ({ width: 10 }) : noop,
      set: () => true,
    },
  );
  return {
    width: 800,
    height: 600,
    style: {},
    getContext: () => context,
    addEventListener: noop,
    removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  } as unknown as HTMLCanvasElement;
}

/** Completa las API (interfaces de programación) de navegador que usa el motor en Vitest; `??=` no pisa un entorno real ya presente. Ej: el `Image` de reserva dispara `onerror` al asignarle `src`. */
export function installCanvasGlobals(): void {
  const global = globalThis as Record<string, unknown>;
  const noop = () => {};
  global.document ??= {
    addEventListener: noop,
    removeEventListener: noop,
    createElement: makeCanvas,
  };
  global.window ??= {
    addEventListener: noop,
    removeEventListener: noop,
    dispatchEvent: noop,
    devicePixelRatio: 1,
  };
  global.Image ??= class {
    onload = noop;
    onerror = noop;
    set src(_url: string) {
      this.onerror();
    }
  };
}
