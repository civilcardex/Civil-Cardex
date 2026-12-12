// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, createElement, useState } from 'react';
import { escalaRasterSiguiente, usePlanRaster } from './usePlanRaster.ts';
import { renderEnJsdom, type RenderResult } from '../../../../../test/render.tsx';

// Decisión pura del re-raster del modal de recorte (sin canvas ni PDF): mismos umbrales
// que el efecto de dibujo original — margen del 20%, lado ≤9000px, área ≤40MP, escala ≤8.
//
// El hook se prueba con un pdfjs falso (getPdfjs mockeado): montar el motor real en jsdom
// exigiría worker + canvas 2D reales, así que la página falsa solo cuenta renders y deja
// cada `render()` en vuelo hasta que el test lo resuelve (1000×500 puntos PDF base).

interface Diferido {
  promise: Promise<void>;
  resolver: () => void;
}

function diferido(): Diferido {
  let resolver: () => void = () => {};
  const promise = new Promise<void>((resolve) => {
    resolver = resolve;
  });
  return { promise, resolver };
}

const pdfFalso = vi.hoisted(() => ({
  pagina: null as unknown,
  fallar: false,
}));

vi.mock('../../../utils/lazyPdfjs.ts', () => ({
  getPdfjs: async () => ({
    getDocument: () => ({
      promise: pdfFalso.fallar
        ? Promise.reject(new Error('PDF falso roto'))
        : Promise.resolve({ getPage: async () => pdfFalso.pagina }),
    }),
  }),
}));

/** Página falsa: viewport = base 1000×500 × escala; cada render queda pendiente hasta resolverlo. */
function crearPaginaFalsa() {
  const pendientes: Diferido[] = [];
  const conteo = { renders: 0 };
  const pagina = {
    getViewport: ({ scale }: { scale: number }) => ({ width: 1000 * scale, height: 500 * scale }),
    render: () => {
      conteo.renders += 1;
      const d = diferido();
      pendientes.push(d);
      return { promise: d.promise };
    },
  };
  return {
    pagina,
    conteo,
    resolverSiguiente: () => pendientes.shift()?.resolver(),
  };
}

/** File falso: cada llamada es una identidad distinta (el hook reacciona a la identidad). */
function archivoFalso(): File {
  return { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File;
}

type ResultadoRaster = ReturnType<typeof usePlanRaster>;

async function montarRaster(fileInicial: File) {
  const holder: {
    actual: ResultadoRaster | null;
    cambiarArchivo: ((f: File) => void) | null;
  } = { actual: null, cambiarArchivo: null };
  function Sonda() {
    const [file, setFile] = useState(fileInicial);
    holder.cambiarArchivo = setFile;
    holder.actual = usePlanRaster(file);
    return null;
  }
  const r: RenderResult = await renderEnJsdom(createElement(Sonda));
  // La carga encadena varios await (arrayBuffer → pdfjs → página → render): se vacían
  // microtareas en bucle hasta que el estado se asienta.
  const vaciar = async () => {
    for (let i = 0; i < 30; i += 1) await r.flush();
  };
  const cambiarArchivo = async (f: File) => {
    await act(async () => {
      holder.cambiarArchivo?.(f);
    });
    await vaciar();
  };
  return { holder, r, vaciar, cambiarArchivo };
}

describe('usePlanRaster', () => {
  beforeEach(() => {
    pdfFalso.pagina = null;
    pdfFalso.fallar = false;
    // Densidad fijada: el re-raster del hook multiplica el zoom (puntos PDF) por el dpr.
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true });
  });

  it('al cambiar de planFile resetea loadError (y el canvas viejo) antes de cargar el nuevo', async () => {
    pdfFalso.fallar = true;
    const { holder, r, vaciar, cambiarArchivo } = await montarRaster(archivoFalso());
    try {
      await vaciar();
      expect(holder.actual?.loadError).toBe('No se pudo cargar el plano.');
      expect(holder.actual?.pageCanvas).toBeNull();

      // Archivo válido con el render todavía en vuelo: el error viejo debe caer al cambiar
      // de archivo, no cuando el nuevo termine de cargar.
      const falsa = crearPaginaFalsa();
      pdfFalso.fallar = false;
      pdfFalso.pagina = falsa.pagina;
      await cambiarArchivo(archivoFalso());
      expect(holder.actual?.loadError).toBeNull();
      expect(holder.actual?.pageCanvas).toBeNull(); // no se sigue mostrando el plano anterior
      expect(holder.actual?.rasterScale).toBe(0);
      expect(falsa.conteo.renders).toBe(1);

      await act(async () => {
        falsa.resolverSiguiente();
      });
      await vaciar();
      expect(holder.actual?.loadError).toBeNull();
      expect(holder.actual?.pageCanvas).not.toBeNull();
      expect(holder.actual?.rasterScale).toBe(2);
    } finally {
      await r.unmount();
    }
  });

  it('dos rasterizarSiHaceFalta durante el render inicial no lanzan un render concurrente', async () => {
    const falsa = crearPaginaFalsa();
    pdfFalso.pagina = falsa.pagina;
    const { holder, r, vaciar } = await montarRaster(archivoFalso());
    try {
      await vaciar();
      expect(falsa.conteo.renders).toBe(1);
      expect(holder.actual?.pageCanvas).toBeNull();
      expect(holder.actual?.rasterScale).toBe(0);

      // La página viva aún no se publicó (paginaRef.page null hasta que el inicial termina),
      // así que ni con zoom de sobra entra un segundo render.
      await act(async () => {
        holder.actual?.rasterizarSiHaceFalta(10);
        holder.actual?.rasterizarSiHaceFalta(10);
      });
      await vaciar();
      expect(falsa.conteo.renders).toBe(1);

      await act(async () => {
        falsa.resolverSiguiente();
      });
      await vaciar();
      expect(falsa.conteo.renders).toBe(1);
      expect(holder.actual?.pageCanvas).not.toBeNull();
      expect(holder.actual?.rasterScale).toBe(2);
    } finally {
      await r.unmount();
    }
  });

  it('rasterScale: 2 tras la carga inicial y la escala nueva tras el re-raster', async () => {
    const falsa = crearPaginaFalsa();
    pdfFalso.pagina = falsa.pagina;
    const { holder, r, vaciar } = await montarRaster(archivoFalso());
    try {
      await vaciar();
      await act(async () => {
        falsa.resolverSiguiente();
      });
      await vaciar();
      expect(holder.actual?.rasterScale).toBe(2);
      expect(holder.actual?.pageCanvas?.width).toBe(2000);
      expect(holder.actual?.pageCanvas?.height).toBe(1000);

      // Zoom 3 en puntos PDF con dpr 1: necesita 3 > 2×1,2 → nueva escala 3×1,25 = 3,75.
      await act(async () => {
        holder.actual?.rasterizarSiHaceFalta(3);
      });
      expect(falsa.conteo.renders).toBe(2);
      expect(holder.actual?.rasterScale).toBe(2); // en vuelo aún manda la escala anterior

      await act(async () => {
        falsa.resolverSiguiente();
      });
      await vaciar();
      expect(holder.actual?.rasterScale).toBeCloseTo(3.75, 6);
      expect(holder.actual?.pageCanvas?.width).toBe(3750);
      expect(holder.actual?.pageCanvas?.height).toBe(1875);
      expect(falsa.conteo.renders).toBe(2);
    } finally {
      await r.unmount();
    }
  });
});

const base = {
  dpr: 1,
  escalaActual: 2,
  baseW: 1000,
  baseH: 500,
  rasterizando: false,
  tienePagina: true,
};

describe('escalaRasterSiguiente', () => {
  it('sin margen del 20% sobre la escala actual no re-rasteriza', () => {
    expect(escalaRasterSiguiente({ ...base, zoom: 2.4 })).toBeNull();
    expect(escalaRasterSiguiente({ ...base, zoom: 2 })).toBeNull();
  });

  it('con margen pide la densidad necesaria con 25% extra', () => {
    // zoom 3 × dpr 1 = 3 > 2×1,2 → 3×1,25 = 3,75.
    expect(escalaRasterSiguiente({ ...base, zoom: 3 })).toBeCloseTo(3.75, 6);
    // zoom 3 × dpr 2 = 6 > 2,4 → 7,5.
    expect(escalaRasterSiguiente({ ...base, zoom: 3, dpr: 2 })).toBeCloseTo(7.5, 6);
  });

  it('acota al presupuesto: escala ≤8, lado ≤9000px y área ≤40MP', () => {
    // Escala 8 ya está en el tope absoluto.
    expect(escalaRasterSiguiente({ ...base, zoom: 42, escalaActual: 8 })).toBeNull();
    // Página 9000×4500: tope por lado = 1 → escala actual 2 no está bajo el tope.
    expect(escalaRasterSiguiente({ ...base, zoom: 42, baseW: 9000, baseH: 4500 })).toBeNull();
    expect(escalaRasterSiguiente({ ...base, zoom: 42 })).toBe(8);
  });

  it('un re-raster en curso o sin página viva no dispara otro', () => {
    expect(escalaRasterSiguiente({ ...base, zoom: 3, rasterizando: true })).toBeNull();
    expect(escalaRasterSiguiente({ ...base, zoom: 3, tienePagina: false })).toBeNull();
  });

  it('zoom no finito nunca pide escala (sin NaN)', () => {
    expect(escalaRasterSiguiente({ ...base, zoom: NaN })).toBeNull();
    expect(escalaRasterSiguiente({ ...base, zoom: Infinity })).toBe(8);
  });
});
