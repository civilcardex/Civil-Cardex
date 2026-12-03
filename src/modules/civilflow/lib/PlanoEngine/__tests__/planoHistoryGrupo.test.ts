import { describe, it, expect } from 'vitest';
import { PlanoHistory } from '../PlanoHistory.ts';
import { APARATOS_BY_TRAMO_KEY } from '../../../constants/storage-keys.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

// Grupo de gesto (plan de rendimiento 2026-12-02, ronda 2): capturar UNA vez al iniciar y
// registrar SOLO al confirmar. Un arrastre largo NO debe romperse (a diferencia de pause(),
// que se auto-rearma a 1 s).

function makeCore(): IPlanoEngineCore {
  const ramal = {
    id: 'R1',
    net: 'san',
    pts: [
      [0, 0],
      [100, 0],
    ],
    aparatoFin: '',
  } as unknown as PlanoRamal;
  return {
    ramales: [ramal],
    bajantes: [],
    areas: [],
    dims: [],
    textAnnots: [],
    guideLines: [],
    crossFloorGhosts: [],
    _netCounts: {},
    activeRamal: null,
    activeArea: null,
    selId: null,
    render: () => {},
    _emitSelect: () => {},
    _onDirtyCb: null,
  } as unknown as IPlanoEngineCore;
}

describe('PlanoHistory — grupo de gesto', () => {
  it('un arrastre de muchos pasos se deshace de UNA sola vez', () => {
    const core = makeCore();
    const hist = new PlanoHistory(core);
    hist.saveSnapshot(); // S0
    hist.iniciarGrupo();
    const r = core.ramales[0];
    for (let i = 1; i <= 40; i++) {
      r.aparatoFin = `paso${i}`;
      hist.saveSnapshot(); // mark intermedio: NO debe apilar
    }
    hist.cerrarGrupo();
    expect(r.aparatoFin).toBe('paso40');
    hist.undoLast();
    expect(core.ramales[0].aparatoFin).toBe('');
  });

  it('la cancelación NO deja entrada: deshacer no se gasta en un gesto abortado', () => {
    const core = makeCore();
    const hist = new PlanoHistory(core);
    hist.saveSnapshot(); // S0
    core.ramales[0].diametro = '2"';
    hist.saveSnapshot(); // S1 — cambio real anterior al gesto
    hist.iniciarGrupo();
    core.ramales[0].diametro = '6"';
    // El rollback del gesto (captureDragGeometry) restaura la geometría; el grupo solo silencia.
    expect(core.ramales[0].diametro).toBe('6"');
    core.ramales[0].diametro = '2"';
    hist.cerrarGrupo(true);
    expect(core.ramales[0].diametro).toBe('2"'); // restaurado por el rollback del gesto
    hist.undoLast();
    // Vuelve a S0, que nunca tuvo diámetro: el gesto cancelado no consumió el deshacer.
    expect(core.ramales[0].diametro).toBeUndefined();
  });

  it('grupo sin cambios reales no apila nada', () => {
    const core = makeCore();
    const hist = new PlanoHistory(core);
    hist.saveSnapshot();
    hist.iniciarGrupo();
    hist.saveSnapshot(); // idéntico al previo
    hist.cerrarGrupo();
    hist.undoLast();
    expect(core.ramales[0].aparatoFin).toBe('');
    // Sin entradas nuevas, undoLast con pila < 2 no cambia nada más.
    hist.undoLast();
    expect(core.ramales[0].aparatoFin).toBe('');
  });

  it('grupos anidados: solo el cierre exterior apila', () => {
    const core = makeCore();
    const hist = new PlanoHistory(core);
    hist.saveSnapshot();
    hist.iniciarGrupo();
    hist.iniciarGrupo();
    core.ramales[0].aparatoFin = 'interno';
    hist.cerrarGrupo();
    hist.cerrarGrupo();
    expect(core.ramales[0].aparatoFin).toBe('interno');
    hist.undoLast();
    expect(core.ramales[0].aparatoFin).toBe('');
  });

  it('cerrarGrupo sin grupo abierto no rompe', () => {
    const core = makeCore();
    const hist = new PlanoHistory(core);
    expect(() => hist.cerrarGrupo()).not.toThrow();
    expect(() => hist.cerrarGrupo(true)).not.toThrow();
  });

  it('los conteos en disco también vuelven con el grupo', () => {
    const core = makeCore();
    const hist = new PlanoHistory(core);
    localStorage.setItem('civilflow_' + APARATOS_BY_TRAMO_KEY, JSON.stringify({}));
    hist.saveSnapshot();
    hist.iniciarGrupo();
    core.ramales[0].aparatoFin = 'san';
    localStorage.setItem(
      'civilflow_' + APARATOS_BY_TRAMO_KEY,
      JSON.stringify({ san_R1_1: { san: 1 } }),
    );
    hist.cerrarGrupo();
    hist.undoLast();
    expect(core.ramales[0].aparatoFin).toBe('');
    expect(localStorage.getItem('civilflow_' + APARATOS_BY_TRAMO_KEY)).toBe(JSON.stringify({}));
  });
});
