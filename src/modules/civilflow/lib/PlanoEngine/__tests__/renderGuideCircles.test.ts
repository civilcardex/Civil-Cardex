/** Círculos guía de cobertura por ramal: radio sqrt((S/2)²+(L/2)²); el flag `circulosOcultos`
 *  del ramal vivo debe apagar SOLO sus círculos en el render, y `updateElementById` (la vía
 *  del menú/panel) debe dejarlo escrito en ese mismo ramal. Ej: S=4, L=3 → radio 2,5 m. */
import { describe, expect, it, vi } from 'vitest';
import { renderGuideLines } from '../renderers/renderGuideLines.ts';
import { updateElementById } from '../PlanoEngineSelectionEdit.ts';
import { ramalesDelMismoRociador } from '../RCIAutoDraw.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

/** Canvas mínimo: solo se espía el arco de los círculos guía. */
function ctxFalso(): { ctx: CanvasRenderingContext2D; arc: ReturnType<typeof vi.fn> } {
  const arc = vi.fn();
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc,
    setLineDash: vi.fn(),
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    shadowColor: '',
    shadowBlur: 0,
  } as unknown as CanvasRenderingContext2D;
  return { ctx, arc };
}

const RAMAL = (o: Partial<PlanoRamal> = {}): PlanoRamal =>
  ({
    id: 'RRCI1',
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    pts: [
      [100, 100],
      [400, 100],
    ],
    totalL: 0,
    label: 'RRCI1',
    ini: '',
    fin: '',
    piso: '1',
    dz: '',
    uc: 0,
    labelX: 0,
    labelY: 0,
    labelAngle: 0,
    material: 'Acero SCH 40',
    diametro: '2"',
    pendiente: 2,
    accesorioInicio: 'rociador#1',
    circulosOcultos: false,
    ...o,
  }) as PlanoRamal;

/** Motor mínimo que leen renderGuideLines y updateElementById. */
function motor(ramales: PlanoRamal[]): IPlanoEngineCore {
  return {
    ramales,
    bajantes: [],
    dims: [],
    textAnnots: [],
    areas: [],
    crossFloorGhosts: [],
    guideLines: [
      {
        id: 'G1',
        net: 'rci',
        esMuro: true,
        pts: [
          [0, 0],
          [500, 0],
        ],
      },
    ],
    sRci: 4,
    lRci: 3,
    scaleM: 0.05,
    zoom: 1,
    lineWidthScale: 1,
    selId: null,
    multiSel: [],
    nivelActual: { label: 'P1', n: 1, npt: 0 },
    toCvs: (x: number, y: number) => ({ x, y }),
    render: vi.fn(),
    _markDirty: vi.fn(),
    _emitSelect: vi.fn(),
    _emitStatus: vi.fn(),
    _hiddenNets: new Set<string>(),
    _loadedPlanId: '1',
  } as unknown as IPlanoEngineCore;
}

describe('círculos guía S por ramal (render + toggle)', () => {
  it('el flag del ramal apaga sus arcos y updateElementById lo escribe', () => {
    const ramal = RAMAL();
    const eng = motor([ramal]);
    const { ctx, arc } = ctxFalso();

    renderGuideLines(ctx, eng);
    expect(arc).toHaveBeenCalledTimes(1); // 1 rociador de inicio
    /* Radio de cobertura sqrt((4/2)²+(3/2)²)=2,5 m → cmToCanvasPx(250 cm) a escala 0.05. */
    expect(arc.mock.calls[0][2]).toBeCloseTo(((250 / 100) * 96) / (2.54 * 0.05), 5);

    arc.mockClear();
    updateElementById(eng, 'RRCI1', { circulosOcultos: true });
    expect(ramal.circulosOcultos).toBe(true);
    renderGuideLines(ctx, eng);
    expect(arc).not.toHaveBeenCalled();
  });

  it('sin flag explícito: apagados por defecto (ningún arco)', () => {
    const eng = motor([RAMAL({ circulosOcultos: undefined })]);
    const { ctx, arc } = ctxFalso();
    renderGuideLines(ctx, eng);
    expect(arc).not.toHaveBeenCalled();
  });

  it('dos ramales: ocultar uno deja los círculos del otro', () => {
    const a = RAMAL();
    const b = RAMAL({
      id: 'RRCI2',
      label: 'RRCI2',
      pts: [
        [100, 200],
        [400, 200],
      ],
    });
    const eng = motor([a, b]);
    const { ctx, arc } = ctxFalso();
    updateElementById(eng, 'RRCI1', { circulosOcultos: true });
    renderGuideLines(ctx, eng);
    expect(arc).toHaveBeenCalledTimes(1); // solo el de RRCI2
  });

  it('duplicado por id: el toggle alcanza a TODAS las copias del ramal', () => {
    const a = RAMAL();
    const b = RAMAL(); // mismo id, otra copia legacy en el array
    const eng = motor([a, b]);
    const objetivos = ramalesDelMismoRociador(eng, a);
    expect(objetivos).toHaveLength(2);
    // updateElementById muda la PRIMERA copia; el helper cubre la otra que también dibuja.
    for (const o of objetivos) o.circulosOcultos = true;
    const { ctx, arc } = ctxFalso();
    renderGuideLines(ctx, eng);
    expect(arc).not.toHaveBeenCalled();
  });

  it('rociador compartido entre ramales distintos: el toggle alcanza ambos', () => {
    const a = RAMAL();
    const b = RAMAL({
      id: 'RRCI2',
      label: 'RRCI2',
      accesorioInicio: 'rociador#13',
      pts: [
        [100, 100],
        [400, 300],
      ],
    });
    const c = RAMAL({
      id: 'RRCI3',
      label: 'RRCI3',
      accesorioInicio: 'rociador#14',
      pts: [
        [700, 700],
        [900, 700],
      ],
    });
    const eng = motor([a, b, c]);
    expect(ramalesDelMismoRociador(eng, a).map((x) => x.id)).toEqual(['RRCI1', 'RRCI2']);
  });
});
