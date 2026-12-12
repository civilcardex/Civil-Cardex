import { describe, it, expect, vi, beforeAll } from 'vitest';
import { installCanvasGlobals, makeCanvas } from './canvasFixture.ts';
import PlanoEngineCtor from '../PlanoEngine.ts';
import { handleKeyDown, moverCursorTeclado } from '../handleKeyDown.ts';
import { TOOL_DOWN } from '../planoToolDispatch.ts';
import { zoomAnclado } from '../planoCamera.ts';
import { snapAngle } from '../planoCoords.ts';
import type { IPlanoEngineCore } from '../PlanoState.ts';

// Split mecánico del hub (planoCoords/planoCamera/handleKeyDown): el contrato importa —
// guard de foco, modificadores del navegador respetados y zoom anclado con clamp.

function makeEngine(): IPlanoEngineCore & { setTool: ReturnType<typeof vi.fn> } {
  const eng = {
    tool: 'sel',
    activeNet: 'll',
    activeNetworks: new Set(['recolectora']),
    activeRamal: null,
    activeArea: null,
    multiSel: [],
    selId: null,
    _guideStart: null,
    _dimStart: null,
    _canalStart: null,
    setTool: vi.fn(),
    finishRamal: vi.fn(),
    finishArea: vi.fn(),
    cancelRamal: vi.fn(),
    cancelArea: vi.fn(),
    undoLast: vi.fn(),
    redoLast: vi.fn(),
    deleteSelected: vi.fn(),
    getSelected: vi.fn(() => null),
    _emitSelect: vi.fn(),
    render: vi.fn(),
    toCvs: (x: number, y: number) => ({ x, y }),
    _selPointCvs: undefined,
  };
  return eng as never as IPlanoEngineCore & { setTool: ReturnType<typeof vi.fn> };
}

/** Tecla falsa definida solo por tagName: sirve para INPUT/SELECT/BUTTON/CANVAS sin closest(). Ej: 'l' en INPUT no debe disparar herramienta. */
function key(
  k: string,
  opts: Partial<{ ctrl: boolean; alt: boolean; meta: boolean; shift: boolean; tag: string }> = {},
): KeyboardEvent {
  return {
    key: k,
    ctrlKey: opts.ctrl ?? false,
    metaKey: opts.meta ?? false,
    altKey: opts.alt ?? false,
    shiftKey: opts.shift ?? false,
    target: { tagName: opts.tag ?? 'CANVAS' },
    preventDefault: vi.fn(),
  } as unknown as KeyboardEvent;
}

/** Tecla falsa con target completo: hace falta para los casos H-14 que dependen de closest() (dialog/[role=button]) o de isContentEditable. */
function keyConTarget(k: string, target: unknown): KeyboardEvent {
  return {
    key: k,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    target,
    preventDefault: vi.fn(),
  } as unknown as KeyboardEvent;
}

describe('handleKeyDown — guard de foco y modificadores', () => {
  it('con foco en INPUT los atajos de herramienta no disparan', () => {
    const eng = makeEngine();
    handleKeyDown(eng, key('l', { tag: 'INPUT' }));
    expect(eng.setTool).not.toHaveBeenCalled();
  });

  it("'l' con red ll + recolectora → herramienta canal", () => {
    const eng = makeEngine();
    handleKeyDown(eng, key('l'));
    expect(eng.setTool).toHaveBeenCalledWith('canal');
  });

  it('Ctrl+L es del navegador: no cambia herramienta', () => {
    const eng = makeEngine();
    handleKeyDown(eng, key('l', { ctrl: true }));
    expect(eng.setTool).not.toHaveBeenCalled();
  });

  it('Ctrl+Z con foco en SELECT sí deshace (un select no edita texto)', () => {
    const eng = makeEngine();
    handleKeyDown(eng, key('z', { ctrl: true, tag: 'SELECT' }));
    expect(eng.undoLast).toHaveBeenCalled();
  });

  it('H-14: con un dialog abierto (closest en el target) ninguna tecla muta el plano', () => {
    const eng = makeEngine();
    const target = {
      tagName: 'BUTTON',
      closest: (sel: string) => (sel.includes('dialog') ? {} : null),
    };
    handleKeyDown(eng, keyConTarget('s', target));
    expect(eng.setTool).not.toHaveBeenCalled();
  });

  it('H-14: Space y Delete sobre un BUTTON son del botón, no del motor', () => {
    const eng = makeEngine();
    eng.selId = 'RS1';
    handleKeyDown(eng, key(' ', { tag: 'BUTTON' }));
    expect(eng.setTool).not.toHaveBeenCalled();
    handleKeyDown(eng, key('delete', { tag: 'BUTTON' }));
    expect(eng.deleteSelected).not.toHaveBeenCalled();
  });

  it('H-14: Space sobre [role=button] y Delete en contenteditable tampoco se interceptan', () => {
    const eng = makeEngine();
    eng.selId = 'RS1';
    const rolBoton = {
      tagName: 'DIV',
      closest: (sel: string) => (sel.includes('[role="button"]') ? {} : null),
    };
    handleKeyDown(eng, keyConTarget(' ', rolBoton));
    expect(eng.setTool).not.toHaveBeenCalled();
    handleKeyDown(eng, keyConTarget('delete', { tagName: 'DIV', isContentEditable: true }));
    expect(eng.deleteSelected).not.toHaveBeenCalled();
  });

  it('H-14: Escape cancela el área en curso aunque el foco no esté en el lienzo', () => {
    const eng = makeEngine();
    eng.activeArea = { pts: [[0, 0]] } as never;
    handleKeyDown(eng, key('escape', { tag: 'BUTTON' }));
    expect(eng.cancelArea).toHaveBeenCalled();
    expect(eng.setTool).not.toHaveBeenCalled();
  });
});

describe('H-04 · cursor virtual y colocación por teclado', () => {
  function cursorEngine(over: Record<string, unknown> = {}) {
    const eng = {
      ...makeEngine(),
      tool: 'line',
      mouseX: 100,
      mouseY: 100,
      bajantes: [{ id: 'B1', code: 'BAJ1', x: 0, y: 0 }],
      ramales: [
        {
          id: 'R1',
          label: 'RS1',
          pts: [
            [200, 200],
            [300, 300],
          ],
        },
      ],
      scheduleRender: vi.fn(),
      _emitStatus: vi.fn(),
      toPlane: (x: number, y: number) => ({ x, y }),
      ...over,
    };
    return eng as unknown as IPlanoEngineCore & { _emitStatus: ReturnType<typeof vi.fn> };
  }

  it('moverCursorTeclado: mueve el cursor el paso indicado sin ancla cercana', () => {
    const eng = cursorEngine();
    expect(moverCursorTeclado(eng, 10, -10)).toEqual({ x: 110, y: 90, ancla: null });
    expect(eng.mouseX).toBe(110);
  });

  it('moverCursorTeclado: mover no engancha (anuncia el ancla cercana); colocar sí engancha', () => {
    const eng = cursorEngine({ mouseX: 0, mouseY: 5 });
    expect(moverCursorTeclado(eng, 0, -10)).toEqual({ x: 0, y: -5, ancla: 'BAJ1' });
    expect(moverCursorTeclado(eng, 0, 0, true)).toEqual({ x: 0, y: 0, ancla: 'BAJ1' });
    const eng2 = cursorEngine({ mouseX: 296, mouseY: 303 });
    expect(moverCursorTeclado(eng2, 10, 0, true).ancla).toBe('RS1');
  });

  it('H-14: al enganchar, la mejor ancla se elige midiendo desde el origen del paso (sin mutarlo)', () => {
    const eng = cursorEngine({
      mouseX: 100,
      mouseY: 100,
      _hiddenNets: new Set<string>(),
      bajantes: [
        { id: 'A', code: 'AAA', x: 106, y: 100, net: 'af' },
        { id: 'B', code: 'BBB', x: 111, y: 100, net: 'af' },
      ],
      ramales: [],
    });
    // Destino (110,100): BBB dista 1 y AAA 4. Si el primer match moviera la medida, ganaría AAA.
    expect(moverCursorTeclado(eng, 10, 0, true)).toEqual({ x: 111, y: 100, ancla: 'BBB' });
  });

  it('H-14: las anclas de redes ocultas (_hiddenNets) no se anuncian ni enganchan', () => {
    const eng = cursorEngine({
      mouseX: 0,
      mouseY: 5,
      _hiddenNets: new Set(['san']),
      bajantes: [{ id: 'B1', code: 'BAJ1', x: 0, y: 0, net: 'san' }],
      ramales: [
        {
          id: 'R1',
          label: 'RS1',
          net: 'san',
          pts: [
            [0, 0],
            [50, 50],
          ],
        },
      ],
    });
    expect(moverCursorTeclado(eng, 0, -10, true)).toEqual({ x: 0, y: -5, ancla: null });
  });

  it('flechas: anuncian cursor y ancla en la región de estado sin enganchar el cursor', () => {
    const eng = cursorEngine({ mouseX: 0, mouseY: 5 });
    handleKeyDown(eng, key('arrowup'));
    expect(eng.mouseY).toBe(-5);
    expect(eng._emitStatus).toHaveBeenCalledWith(expect.stringContaining('ancla BAJ1'));
    expect(eng.scheduleRender).toHaveBeenCalled();
  });

  it('Enter sin trazo en curso coloca el primer punto con la herramienta en el cursor', () => {
    const eng = cursorEngine();
    const espia = vi.spyOn(TOOL_DOWN, 'line').mockImplementation(() => {});
    try {
      handleKeyDown(eng, key('enter'));
      expect(espia).toHaveBeenCalledWith(eng, 100, 100, 100, 100);
    } finally {
      espia.mockRestore();
    }
  });

  it('Shift+Enter con trazo activo añade un vértice sin cerrar; Enter solo cierra', () => {
    const finishRamal = vi.fn();
    const eng = cursorEngine({ activeRamal: { pts: [[0, 0]] }, finishRamal });
    const espia = vi.spyOn(TOOL_DOWN, 'line').mockImplementation(() => {});
    try {
      handleKeyDown(eng, key('enter', { shift: true }));
      expect(espia).toHaveBeenCalledTimes(1);
      expect(finishRamal).not.toHaveBeenCalled();
      handleKeyDown(eng, key('enter'));
      expect(finishRamal).toHaveBeenCalledTimes(1);
    } finally {
      espia.mockRestore();
    }
  });

  it('en una herramienta sin cursor (sel) las flechas no mueven nada', () => {
    const eng = cursorEngine({ tool: 'sel' });
    handleKeyDown(eng, key('arrowright'));
    expect(eng.mouseX).toBe(100);
    expect(eng._emitStatus).not.toHaveBeenCalled();
  });

  it('R-01: con el foco en un BOTÓN, Enter no dispara el despacho de dibujo (no borra)', () => {
    const espia = vi.spyOn(TOOL_DOWN, 'erase').mockImplementation(() => {});
    try {
      const eng = cursorEngine({ tool: 'erase' });
      handleKeyDown(eng, key('enter', { tag: 'BUTTON' }));
      expect(espia).not.toHaveBeenCalled();
    } finally {
      espia.mockRestore();
    }
  });

  it('R-01: Enter sobre el lienzo sigue colocando el punto', () => {
    const espia = vi.spyOn(TOOL_DOWN, 'line').mockImplementation(() => {});
    try {
      const eng = cursorEngine({ tool: 'line' });
      handleKeyDown(eng, key('enter'));
      expect(espia).toHaveBeenCalledTimes(1);
    } finally {
      espia.mockRestore();
    }
  });
});

describe('zoomAnclado', () => {
  const cam = () => ({ zoom: 1, offX: 0, offY: 0, render: vi.fn() });

  it('duplica el zoom manteniendo fijo el punto ancla del canvas', () => {
    const c = cam();
    c.offX = 100;
    // Punto (150,50) del canvas: en plane es (50,-100); tras zoom 2 debe seguir en 150,50.
    zoomAnclado(c, 2, 150, 50);
    expect(c.zoom).toBe(2);
    expect(150 * 1 - (150 - 100) * 2).toBe(c.offX);
    expect(c.render).toHaveBeenCalled();
    // Inversa: el punto de plano bajo el ancla no cambia.
    const px = (150 - 100) / 1;
    expect((150 - c.offX) / 2).toBeCloseTo(px, 6);
  });

  it('clampa a los límites 0.05–6', () => {
    const c = cam();
    zoomAnclado(c, 99, 0, 0);
    expect(c.zoom).toBe(6);
    zoomAnclado(c, 0.001, 0, 0);
    expect(c.zoom).toBe(0.05);
  });

  it('zoom igual tras el clamp: no-op sin render', () => {
    const c = cam();
    zoomAnclado(c, 1, 0, 0);
    expect(c.render).not.toHaveBeenCalled();
  });
});

describe('snapAngle (puro)', () => {
  it('pega a 45° en san y a 90° en tributarios af/ac', () => {
    // 30° real → 45° en san (la distancia al origen se conserva).
    const san = snapAngle(0, 0, 100, Math.tan((30 * Math.PI) / 180) * 100, 'san');
    const dist = Math.hypot(100, Math.tan((30 * Math.PI) / 180) * 100);
    expect(san.x).toBeCloseTo(san.y, 6); // a 45°: x == y
    expect(san.x).toBeCloseTo(dist * Math.SQRT1_2, 6);
    // 60° real → 90° en tributario af (45° sería ambiguo: equidista de 0° y 90°).
    const af = snapAngle(0, 0, 100, Math.tan((60 * Math.PI) / 180) * 100, 'af', 'tributario');
    expect(af.x).toBeCloseTo(0, 6);
    expect(af.y).toBeCloseTo(200, 6);
  });
});

describe('H-07 · PlanoEngine.finishRamal (instancia real) devuelve el boolean del motor', () => {
  beforeAll(installCanvasGlobals);

  function makeRealEngine() {
    const canv = makeCanvas();
    const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
    return new PlanoEngineCtor(cw as never, null, canv);
  }

  it('sin trazo en curso devuelve false (el mock de ViewerDrawingActions lo ocultaba)', () => {
    const eng = makeRealEngine();
    expect(eng.finishRamal()).toBe(false);
  });

  it('con un trazo de 2 puntos devuelve true y crea el ramal', () => {
    const eng = makeRealEngine();
    eng.activeNet = 'af';
    eng.activeRamal = {
      net: 'af',
      tipo: 'ramal',
      padre: null,
      pts: [
        [0, 0],
        [100, 0],
      ],
      totalL: 0,
    };
    expect(eng.finishRamal()).toBe(true);
    expect(eng.ramales).toHaveLength(1);
    expect(eng.ramales[0]?.pts).toEqual([
      [0, 0],
      [100, 0],
    ]);
  });
});
