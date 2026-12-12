import { describe, it, expect, beforeAll } from 'vitest';
import { installCanvasGlobals, makeCanvas } from './canvasFixture.ts';
import { deleteSelected } from '../deleteSelected.ts';
import { updateSelected } from '../PlanoEngineSelection.ts';
import { _trySelRamalDrag } from '../mouseDownDrags.ts';
import { handleCanalDown, commitCanalAncho } from '../drawingCreations.ts';
import { canalIdDe } from '../nodeTypes.ts';
import PlanoEngineCtor from '../PlanoEngine.ts';

import type PlanoEngine from '../PlanoEngine.ts';

// 8 ítems canal/lluvias: diagonal + base-corta + renumber + etiqueta persistente.

beforeAll(() => {
  installCanvasGlobals();
  const globals = globalThis as Record<string, unknown>;
  globals.requestAnimationFrame ??= () => 0;
});

function makeEngine(): PlanoEngine {
  const canv = makeCanvas();
  const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
  const eng = new PlanoEngineCtor(cw as never, null, canv);
  eng.activeNetworks = new Set(['ll', 'recolectora']);
  eng.nivelActual = { label: 'P1', n: 1, npt: 0 } as never;
  return eng;
}

describe('renumeración de canales al borrar (ítem 6)', () => {
  function crear(eng: PlanoEngine, x1: number, y1: number, x2: number, y2: number): string {
    (eng as { _canalStart: unknown })._canalStart = null;
    handleCanalDown(eng as never, x1, y1);
    handleCanalDown(eng as never, x2, y2);
    // 3er clic: el ancho ya no sale del arrastre (modo eje para toda orientación).
    commitCanalAncho(eng as never, (x1 + x2) / 2, y2 + 50);
    const last = eng.bajantes[eng.bajantes.length - 1];
    return last.id;
  }

  it('borrar el intermedio compacta y el próximo no duplica', () => {
    const eng = makeEngine();
    // Canales de 300x40cm a scaleM 0.5: 300cm → ~448px. Separados en X.
    const a = crear(eng, 0, 0, 500, 60);
    const b = crear(eng, 600, 0, 1100, 60);
    const c = crear(eng, 1200, 0, 1700, 60);
    expect([a, b, c]).toEqual(['CNL1-P1', 'CNL2-P1', 'CNL3-P1']);
    // Ramal del canal intermedio + bajante con canalId, para verificar cascada/remap.
    eng.ramales.push({
      id: 'RX',
      net: 'll',
      tipo: 'ramal',
      pts: [
        [700, 10],
        [700, 400],
      ],
      esCanalId: b,
      label: 'RS9',
      labelX: 700,
      labelY: 200,
      labelAngle: 0,
      totalL: 1,
    } as never);
    eng.bajantes.push({
      id: 'BAN9-P1',
      code: 'BAN9-P1',
      net: 'll',
      tipo: 'bajante',
      x: 700,
      y: 400,
      canalId: b,
      recibeDeIds: ['RX'],
      alimentaIds: [],
    } as never);
    // Ruta individual (selId): cascada + compacta.
    eng.selId = b;
    deleteSelected(eng as never);
    const ids = eng.bajantes.filter((x) => x.tipo === 'canal').map((x) => x.id);
    expect(ids).toEqual(['CNL1-P1', 'CNL2-P1']);
    expect(eng.ramales.some((r) => r.id === 'RX')).toBe(false);
    const ban = eng.bajantes.find((x) => x.id === 'BAN9-P1');
    expect(canalIdDe(ban) ?? null).toBeNull();
    // El próximo nace CNL3 (max+1), sin duplicar.
    const d = crear(eng, 1800, 0, 2300, 60);
    expect(d).toBe('CNL3-P1');
    expect(new Set(eng.bajantes.map((x) => x.id)).size).toBe(eng.bajantes.length);
  });

  it('ruta en conjunto también compacta y remapea esCanalId del sobreviviente', () => {
    const eng = makeEngine();
    crear(eng, 0, 0, 500, 60);
    crear(eng, 600, 0, 1100, 60);
    eng.ramales.push({
      id: 'RY',
      net: 'll',
      tipo: 'ramal',
      pts: [
        [700, 10],
        [700, 400],
      ],
      esCanalId: 'CNL2-P1',
      label: 'RS9',
      labelX: 700,
      labelY: 200,
      labelAngle: 0,
      totalL: 1,
    } as never);
    deleteSelected(eng as never, ['CNL2-P1']);
    // CNL2 borrado: su ramal cae; CNL1 sobrevive (sin tocar).
    expect(eng.bajantes.filter((x) => x.tipo === 'canal').map((x) => x.id)).toEqual(['CNL1-P1']);
    expect(eng.ramales.some((r) => r.id === 'RY')).toBe(false);
  });
});

describe('etiqueta manual intacta (ítem 2)', () => {
  function ramalFijo(labelMoved?: boolean) {
    return {
      id: 'RS1',
      net: 'll',
      tipo: 'ramal',
      label: 'RS1',
      pts: [
        [0, 0],
        [100, 0],
      ],
      labelX: 999,
      labelY: 888,
      labelAngle: 0,
      labelMoved,
      totalL: 5,
    } as never;
  }

  it('updateSelected con pts NO recentra si labelMoved', () => {
    const eng = makeEngine();
    eng.ramales.push(ramalFijo(true));
    eng.selId = 'RS1';
    updateSelected(eng as never, {
      pts: [
        [0, 0],
        [200, 0],
      ],
    });
    const r = eng.ramales[0] as { labelX: number; labelY: number };
    expect(r.labelX).toBe(999);
    expect(r.labelY).toBe(888);
  });

  it('updateSelected con pts SÍ recentra si nunca se movió', () => {
    const eng = makeEngine();
    eng.ramales.push(ramalFijo(false));
    eng.selId = 'RS1';
    updateSelected(eng as never, {
      pts: [
        [0, 0],
        [200, 0],
      ],
    });
    const r = eng.ramales[0] as { labelX: number; labelY: number };
    expect(r.labelX).toBe(100);
    expect(r.labelY).toBe(0);
  });

  it('_trySelRamalDrag cede ante la etiqueta propia (ramal corto)', () => {
    const eng = makeEngine();
    // Ramal de 30px: etiqueta al centro, a <15px de ambos extremos.
    eng.ramales.push({
      id: 'RS1',
      net: 'll',
      tipo: 'ramal',
      label: 'RS1',
      pts: [
        [0, 0],
        [30, 0],
      ],
      labelX: 15,
      labelY: 0,
      labelAngle: 0,
      totalL: 1,
      _labelBox: { cx: 15, cy: -20, minX: 0, minY: -30, maxX: 30, maxY: -10 },
    } as never);
    const sel = eng.ramales[0];
    const lp = eng.toCvs(15, 0);
    // Clic en el centro de la etiqueta (lejos de la caja este frame, cerca del centro):
    // NO agarra vértice — el loop de etiquetas decide.
    expect(_trySelRamalDrag(eng as never, lp.x, lp.y, sel as never, false)).toBe(false);
  });
});
