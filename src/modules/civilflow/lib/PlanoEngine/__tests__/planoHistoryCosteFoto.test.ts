import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlanoHistory } from '../PlanoHistory.ts';
import {
  APARATOS_BY_TRAMO_KEY,
  GAS_ACC_KEY,
  HYDRO_DATA_STORAGE_KEY,
} from '../../../constants/storage-keys.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

// Ronda RCI 2026-12-05 (bloque B): la foto de historial ya no parsea ni serializa los libros
// de conteos (se leen crudos, una vez por clave) y el dedupe por hash es exacto en números
// (antes los redondeaba a 2 decimales y confirmaba con JSON.stringify).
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
  const core = {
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
  };
  return core as unknown as IPlanoEngineCore;
}

describe('PlanoHistory — costo de una foto', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('lee cada libro de conteos UNA vez y no parsea ni serializa', () => {
    localStorage.setItem(
      'civilflow_' + APARATOS_BY_TRAMO_KEY,
      JSON.stringify({ san_R1_1: { san: 1 } }),
    );
    const getItem = vi.spyOn(localStorage, 'getItem');
    const parse = vi.spyOn(JSON, 'parse');
    const stringify = vi.spyOn(JSON, 'stringify');

    new PlanoHistory(makeCore()).saveSnapshot();

    expect(getItem.mock.calls.map(([k]) => k)).toEqual([
      'civilflow_' + APARATOS_BY_TRAMO_KEY,
      'civilflow_' + HYDRO_DATA_STORAGE_KEY,
      'civilflow_' + GAS_ACC_KEY,
    ]);
    expect(parse).not.toHaveBeenCalled();
    expect(stringify).not.toHaveBeenCalled();
  });

  it('un cambio menor a 0.01 en una coordenada NO se dedupea (hash numérico exacto)', () => {
    const core = makeCore();
    const h = new PlanoHistory(core);
    h.saveSnapshot();
    core.ramales[0].pts[0][0] = 0.001;
    h.saveSnapshot();
    h.undoLast();
    // Si el hash redondeara, la segunda foto sería un duplicado y el undo no tendría a dónde volver.
    expect(core.ramales[0].pts[0][0]).toBe(0);
  });

  it('deshacer/rehacer siguen revirtiendo geometría y conteos juntos', () => {
    const core = makeCore();
    const h = new PlanoHistory(core);
    const clave = 'civilflow_' + APARATOS_BY_TRAMO_KEY;
    localStorage.setItem(clave, JSON.stringify({}));
    h.saveSnapshot();
    core.ramales[0].aparatoFin = 'lav';
    localStorage.setItem(clave, JSON.stringify({ san_R1_1: { lav: 1 } }));
    h.saveSnapshot();

    h.undoLast();
    expect(core.ramales[0].aparatoFin).toBe('');
    expect(localStorage.getItem(clave)).toBe(JSON.stringify({}));

    h.redoLast();
    expect(core.ramales[0].aparatoFin).toBe('lav');
    expect(localStorage.getItem(clave)).toBe(JSON.stringify({ san_R1_1: { lav: 1 } }));
  });

  it('un grupo de gesto sin cambios no consume un deshacer', () => {
    const core = makeCore();
    const h = new PlanoHistory(core);
    h.saveSnapshot(); // S0
    core.ramales[0].aparatoFin = 'lav';
    h.saveSnapshot(); // S1
    h.iniciarGrupo();
    h.cerrarGrupo(); // sin cambios: no apila otra foto
    h.undoLast(); // debe volver a S0
    expect(core.ramales[0].aparatoFin).toBe('');
  });
});
