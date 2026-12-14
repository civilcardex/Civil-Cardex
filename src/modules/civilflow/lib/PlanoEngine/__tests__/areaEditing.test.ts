import { describe, expect, it, vi } from 'vitest';
import { makeRealEngine, makeStubEngine } from './engineTestKit.ts';
import { installCanvasGlobals } from './canvasFixture.ts';
import { mkRamal } from './ramalFixtures.ts';
import { handleSelectDown } from '../handleMouseDown.ts';
import { handleDragUp } from '../handleDragUp.ts';
import { dragAreaVertex } from '../drags/dragAnnotations.ts';
import { renderAreas } from '../renderers/renderAreas.ts';
import { updateElementById, updateSelected } from '../PlanoEngineSelectionEdit.ts';
import { fijarFluyeRociador } from '../RCIAutoDraw.ts';
import { conteoRociadores } from '../../../utils/rci/extractNetwork/puras.ts';
import { _calcPolyArea } from '../drawingUtils.ts';

function preparar(zoom = 1) {
  const area = {
    id: 'AR1',
    net: 'rci',
    label: '',
    color: '',
    labelAngle: 0,
    labelX: 50,
    labelY: 50,
    areaM2: 0,
    pts: [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ],
    _polyBox: { x: 30, y: 20, w: 100 * zoom, h: 100 * zoom },
  };
  return makeStubEngine([], {
    activeNet: 'rci',
    conversores: true,
    extra: {
      tool: 'sel',
      areas: [area],
      selId: area.id,
      multiSel: [],
      _lockedNets: new Set(),
      scaleM: 1,
      zoom,
      toPlane: (x, y) => ({ x: (x - 30) / zoom, y: (y - 20) / zoom }),
      toCvs: (x, y) => ({ x: x * zoom + 30, y: y * zoom + 20 }),
      _markDirty: vi.fn(),
      _emitSelect: vi.fn(),
      scheduleRender: vi.fn(),
    },
  });
}

describe('esquinas del área seleccionada', () => {
  it.each([0.5, 1, 4])('agarra por fuera sin mover el polígono ni saltar con zoom %s', (zoom) => {
    const eng = preparar(zoom);
    const area = eng.areas[0];
    eng.ramales = [
      mkRamal('RRCI1', 'rci', [
        [0, 0],
        [100, 0],
      ]),
    ];
    handleSelectDown(eng, 26, 17);
    expect(eng.areaPtDrag?.idx).toBe(0);
    expect(eng.areaDrag).toBeFalsy();
    expect(eng.ptDrag).toBeFalsy();
    dragAreaVertex(eng, 26, 17);
    expect(area.pts[0]).toEqual([0, 0]);
    dragAreaVertex(eng, 26 - zoom * 20, 17 + zoom * 12);
    expect(area.pts).toEqual([
      [-20, 12],
      [100, 0],
      [100, 100],
      [0, 100],
    ]);
    expect(area.areaM2).toBe(_calcPolyArea(eng, area.pts));
    expect([area.labelX, area.labelY]).toEqual([45, 53]);
    handleDragUp(eng);
    expect(eng.areaPtDrag).toBeNull();
    expect(eng._emitSelect).toHaveBeenCalledWith(area);
    expect(eng._markDirty).toHaveBeenCalledTimes(1);
  });

  it('elige la esquina más próxima y respeta la etiqueta colocada a mano', () => {
    const eng = preparar();
    const area = eng.areas[0];
    area.labelMoved = true;
    area.pts[1] = [8, 0];
    handleSelectDown(eng, 37, 20);
    expect(eng.areaPtDrag?.idx).toBe(1);
    dragAreaVertex(eng, 29, 20);
    expect(area.pts[1]).toEqual([8, 0]);
    dragAreaVertex(eng, 54, 20);
    expect(area.pts[1]).toEqual([25, 0]);
    expect([area.labelX, area.labelY]).toEqual([50, 50]);
  });

  it('el espacio vacío de un área en L no inicia el arrastre', () => {
    const eng = preparar();
    eng.areas[0].pts = [
      [0, 0],
      [100, 0],
      [100, 30],
      [30, 30],
      [30, 100],
      [0, 100],
    ];
    handleSelectDown(eng, 110, 100);
    expect(eng.areaDrag).toBeFalsy();
    expect(eng.areaPtDrag).toBeFalsy();
  });

  it.each([0.5, 4])('los tiradores conservan su tamaño en pantalla con zoom %s', (zoom) => {
    const eng = preparar(zoom);
    handleSelectDown(eng, 30, 20);
    const arc = vi.fn();
    const ctx = new Proxy({ arc }, { get: (obj, k) => (k === 'arc' ? obj.arc : () => {}) });
    renderAreas(ctx as unknown as CanvasRenderingContext2D, eng);
    expect(arc.mock.calls.map((c) => c[2])).toEqual([6, 4.5, 4.5, 4.5]);
  });
});

describe('definir el rectángulo de fuego', () => {
  it('deshace y rehace la definición y el flujo en un solo paso', () => {
    installCanvasGlobals();
    const eng = makeRealEngine();
    eng.activeNet = 'rci';
    eng.areas = preparar().areas;
    eng.ramales = [
      mkRamal(
        'RRCI1',
        'rci',
        [
          [10, 10],
          [30, 10],
          [50, 10],
        ],
        {
          accesorioInicio: 'rociadorNF#1',
          accMed: { accMed1: 'rociadorNF#2' },
        },
      ),
    ];
    eng._markDirty();
    eng.updateElementById('AR1', { esRectFuego: true });
    expect(eng.ramales[0].accesorioInicio).toBe('rociador#1');
    eng.undoLast();
    expect(eng.areas[0].esRectFuego).toBeFalsy();
    expect(eng.ramales[0].accesorioInicio).toBe('rociadorNF#1');
    expect(eng.ramales[0].accMed?.accMed1).toBe('rociadorNF#2');
    eng.redoLast();
    expect(eng.areas[0].esRectFuego).toBe(true);
    expect(eng.ramales[0].accMed?.accMed1).toBe('rociador#2');
  });

  it.each(['panel', 'menú'])(
    'activa solo los rociadores del polígono y su borde desde el %s',
    (origen) => {
      const eng = preparar();
      const area = eng.areas[0];
      area.pts = [
        [100, 100],
        [30, 100],
        [30, 30],
        [0, 30],
        [0, 0],
        [100, 0],
      ];
      const ramal = mkRamal(
        'RRCI1',
        'rci',
        [
          [20, 20],
          [20, 60],
          [50, 60],
          [60, 60],
          [100, 60],
        ],
        {
          accesorioInicio: 'rociadorNF#7',
          accMed: { accMed1: 'rociadorNF#8', accMed2: 'rociadorSecoNF#9', accMed3: 'codo90rc' },
          accesorioFin: 'rociadorMontanteNF#10',
        },
      );
      const ajeno = mkRamal(
        'RRCI2',
        'rci',
        [
          [10, 10],
          [110, 10],
        ],
        {
          piso: '2',
          accesorioInicio: 'rociadorNF#11',
        },
      );
      const fuera = mkRamal(
        'RRCI3',
        'rci',
        [
          [110, 10],
          [120, 10],
        ],
        {
          accesorioInicio: 'rociador#12',
          accesorioFin: 'rociadorNF#13',
        },
      );
      eng.ramales = [ramal, ajeno, fuera];
      const definir = (esRectFuego: boolean) => {
        if (origen === 'panel') updateSelected(eng, { esRectFuego });
        else updateElementById(eng, area.id, { esRectFuego });
      };
      definir(true);
      expect(eng._markDirty).toHaveBeenCalledTimes(1);
      expect(area.esRectFuego).toBe(true);
      expect(ramal.accesorioInicio).toBe('rociador#7');
      expect(ramal.accesorioFin).toBe('rociadorMontante#10');
      expect(ramal.accMed).toEqual({
        accMed1: 'rociadorNF#8',
        accMed2: 'rociadorSeco#9',
        accMed3: 'codo90rc',
      });
      expect(conteoRociadores({ ...ramal })).toEqual({ dib: 4, fluyen: 3 });
      expect(ajeno.accesorioInicio).toBe('rociadorNF#11');
      expect(fuera.accesorioInicio).toBe('rociador#12');
      expect(fuera.accesorioFin).toBe('rociadorNF#13');
      updateElementById(eng, ramal.id, {
        accMed: { ...ramal.accMed, accMed2: fijarFluyeRociador(ramal.accMed!.accMed2, false) },
      });
      definir(true);
      updateSelected(eng, { color: 'red' });
      definir(false);
      expect(ramal.accMed?.accMed2).toBe('rociadorSecoNF#9');
      expect(conteoRociadores({ ...ramal }).fluyen).toBe(2);
      definir(true);
      expect(ramal.accMed?.accMed2).toBe('rociadorSeco#9');
    },
  );
});
