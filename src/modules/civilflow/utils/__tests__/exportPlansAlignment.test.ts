// @vitest-environment jsdom
/** Alineación del PDF exportado: usa `escalaDeLamina` (docs legados v<7), dpr exacto sin
 *  distorsión `sw/w` en hojas con tamaño decimal, `_loadedPlanId` y fallback de `definedScale`. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = {
  getViewportScales: [] as number[],
  pageW: 1190.55,
  pageH: 841.89,
  jsPdfSave: vi.fn(),
  jsPdfAddImage: vi.fn(),
  jsPdfOpts: null as unknown,
  storage: new Map<string, unknown>(),
  transforms: [] as number[][],
  engineLoadedPlanIds: [] as unknown[],
  engineDefinedScales: [] as number[],
};

vi.mock('../lazyPdfjs', () => ({
  getPdfjs: async () => ({
    getDocument: () => ({
      promise: Promise.resolve({
        getPage: async () => ({
          getViewport: ({ scale }: { scale: number }) => {
            mockState.getViewportScales.push(scale);
            return {
              width: mockState.pageW * scale,
              height: mockState.pageH * scale,
            };
          },
          render: () => ({ promise: Promise.resolve() }),
        }),
      }),
      destroy: async () => {},
    }),
  }),
}));

vi.mock('jspdf', () => ({
  jsPDF: class {
    constructor(opts: unknown) {
      mockState.jsPdfOpts = opts;
    }
    addPage() {}
    addImage(...args: unknown[]) {
      mockState.jsPdfAddImage(...args);
    }
    save(...args: unknown[]) {
      mockState.jsPdfSave(...args);
    }
  },
}));

vi.mock('../../services/storageService.ts', () => ({
  loadFromStorage: (key: string, fallback: unknown) =>
    mockState.storage.has(key) ? mockState.storage.get(key) : fallback,
  saveToStorage: (key: string, val: unknown) => {
    mockState.storage.set(key, val);
  },
  trazosDocHasContent: (d: { ramales?: unknown[]; bajantes?: unknown[] } | null) =>
    Boolean(d && ((d.ramales?.length ?? 0) > 0 || (d.bajantes?.length ?? 0) > 0)),
}));

vi.mock('../../lib/PlanoEngine/PlanoEngine.ts', () => ({
  default: class {
    dpr = 1;
    zoom = 1;
    offX = 0;
    offY = 0;
    definedScaleM = 0;
    _loadedPlanId: unknown = null;
    nivelActual: unknown = null;
    nptLevels: unknown[] = [];
    ramales: Array<{ net: string }> = [];
    bajantes: Array<{ net: string }> = [];
    areas: Array<{ net?: string }> = [];
    crossFloorGhosts: Array<{ net: string }> = [];
    _hiddenNets = new Set<string>();
    ctx: { setTransform: (...args: number[]) => void };
    canv: HTMLCanvasElement;
    constructor(_cw: HTMLElement, _wrap: HTMLElement | null, canv: HTMLCanvasElement) {
      this.canv = canv;
      this.ctx = canv.getContext('2d')!;
    }
    setPageSize() {}
    resizeCanvas(w: number, h: number) {
      this.canv.width = Math.floor(w * this.dpr);
      this.canv.height = Math.floor(h * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    loadWork(raw: string) {
      const d = JSON.parse(raw) as { definedScaleM?: number };
      this.definedScaleM = d.definedScaleM || 0;
      mockState.engineLoadedPlanIds.push(this._loadedPlanId);
    }
    setDefinedScaleM(v: number) {
      this.definedScaleM = v;
      mockState.engineDefinedScales.push(v);
    }
    render() {}
    destroy() {}
  },
}));

import { downloadPlanosPdf, escalaExportLamina, tamanoPaginaExport } from '../exportPlans.ts';

describe('alineación de exportación de planos', () => {
  beforeEach(() => {
    mockState.getViewportScales = [];
    mockState.pageW = 1190.55;
    mockState.pageH = 841.89;
    mockState.jsPdfSave.mockReset();
    mockState.jsPdfAddImage.mockReset();
    mockState.jsPdfOpts = null;
    mockState.storage.clear();
    mockState.transforms = [];
    mockState.engineLoadedPlanIds = [];
    mockState.engineDefinedScales = [];

    // Contexto 2D mínimo en jsdom para registrar las llamadas setTransform del motor.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      return {
        setTransform: (...args: number[]) => {
          mockState.transforms.push(args);
        },
        fillStyle: '#fff',
        fillRect: () => {},
        drawImage: () => {},
      } as unknown as CanvasRenderingContext2D;
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,ok');
  });

  it('usa escala 1 en docs v>=7 y scaleM en docs legados v<7 con contenido', () => {
    mockState.storage.set('trazos_moderno', { v: 7, scaleM: 0.4, ts: 1, ramales: [{}] });
    mockState.storage.set('trazos_legado', { v: 6, scaleM: 0.65, ts: 1, ramales: [{}] });
    expect(escalaExportLamina('moderno')).toBe(1);
    expect(escalaExportLamina('legado')).toBe(0.65);
    expect(escalaExportLamina('inexistente')).toBe(1);
  });

  it('tamanoPaginaExport normaliza al nativo: misma hoja a escala 1 o a escala 2 da igual tamaño', () => {
    expect(tamanoPaginaExport(2268, 3401, 2)).toEqual({ w: 1134, h: 1701 });
    expect(tamanoPaginaExport(1134, 1701, 1)).toEqual({ w: 1134, h: 1701 });
    expect(tamanoPaginaExport(1134, 1701, 0)).toEqual({ w: 1134, h: 1701 });
  });

  it('alinea PDF y overlay a escala de lámina y dpr=3 exacto, fijando _loadedPlanId y definedScale', async () => {
    mockState.storage.set('trazos_p1', { v: 6, scaleM: 0.5, ts: 1, ramales: [{}] });
    const plan = {
      id: 'p1',
      name: 'Piso 1.pdf',
      status: 'confirmed',
      nivel: 1,
      definedScale: 0.75,
      file: { arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File,
    };
    await downloadPlanosPdf([plan] as never, [{ id: '1', n: 1, npt: 0 } as never]);

    // pdf.js recibe laminaScale (0.5) y laminaScale * RENDER_SCALE (1.5)
    expect(mockState.getViewportScales).toEqual([0.5, 1.5]);
    // Transform exacto (3, 0, 0, 3, 0, 0) — sin deriva sw/Math.floor(w)
    expect(mockState.transforms).toContainEqual([3, 0, 0, 3, 0, 0]);
    expect(mockState.engineLoadedPlanIds).toEqual(['p1']);
    expect(mockState.engineDefinedScales).toEqual([0.75]);
    /* Formato de página nativo (sin escala de lámina): 1190,55×841,89 → 1191×842 para TODOS los pisos. */
    expect(mockState.jsPdfOpts).toEqual({
      orientation: 'landscape',
      unit: 'px',
      format: [1191, 842],
    });
    expect(mockState.jsPdfSave).toHaveBeenCalledTimes(1);
  });
});
