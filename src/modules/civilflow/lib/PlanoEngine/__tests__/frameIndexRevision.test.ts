// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  firmaGeometria,
  indiceFrame,
  iniciarFrame,
  invalidarIndiceGeometria,
  terminarFrame,
} from '../renderers/frameIndex.ts';
import { markDirty } from '../dirtyPipeline.ts';
import { setNetHidden, clearNet } from '../PlanoEngineNetwork.ts';
import { loadWorkCommand } from '../commands/loadWork.ts';
import type PlanoEngine from '../PlanoEngine.ts';
import { PlanoHistory, captureDragGeometry } from '../PlanoHistory.ts';
import { dragUpGhost } from '../drags/dragUpBajante.ts';
import { handleDragMove } from '../handleDragMove.ts';
import { filtraRedesParaExport } from '../../../utils/exportPlans.ts';
import type { IPlanoEngineCore, PlanoRamal, PlanoBajante } from '../PlanoState.ts';

/** Engine mínimo con la geometría que indexa frameIndex (mismo patrón que los tests del módulo). */
function crearEnginePrueba(): IPlanoEngineCore {
  const ramal: PlanoRamal = {
    id: 'R1',
    net: 'san',
    pts: [
      [0, 0],
      [100, 0],
    ],
    diametro: '2"',
    labelX: 10,
    labelY: 20,
    labelMoved: 0,
  } as unknown as PlanoRamal;
  const bajante: PlanoBajante = { id: 'B1', net: 'san', x: 50, y: 90 } as unknown as PlanoBajante;
  return {
    ramales: [ramal],
    bajantes: [bajante],
    areas: [],
    dims: [],
    nptLevels: [],
    textAnnots: [],
    guideLines: [],
    crossFloorGhosts: [],
    _netCounts: {},
    _hiddenNets: new Set<string>(),
    _dirty: false,
    scaleM: 0.5,
    definedScaleM: 0,
    activeNet: 'af',
    activeRamal: null,
    activeArea: null,
    selId: null,
    render: () => {},
    scheduleRender: () => {},
    toPlane: (x: number, y: number) => ({ x, y }),
    pxToM: (px: number) => px * 0.5,
    _emitSelect: () => {},
    _emitStatus: () => {},
    _onDirtyCb: null,
    triggerAlert: () => {},
  } as unknown as IPlanoEngineCore;
}

/* PARIDAD (ronda 6): el índice 2D se invalida por `_revFrame` (O(1)), no por la firma
   completa. Esta prueba recorre las rutas de mutación que conocemos y exige que, cuando la
   firma cambia, la revisión también haya cambiado (y al revés). Si aparece una ruta nueva que
   mueva geometría sin tocar ninguna de las dos, aquí se ve. */

const rev = (e: IPlanoEngineCore) =>
  (e as IPlanoEngineCore & { _revFrame?: number })._revFrame ?? -1;

/** Mutación pura de geometría: cambia la firma y DEBE mover la revisión. */
function exigirParidad(eng: IPlanoEngineCore, mutacion: () => void): void {
  const firmaAntes = firmaGeometria(eng);
  const revAntes = rev(eng);
  terminarFrame();
  const idxAntes = indiceFrame(eng);
  mutacion();
  terminarFrame();
  const idxDespues = indiceFrame(eng);
  expect(firmaGeometria(eng)).not.toBe(firmaAntes);
  expect(rev(eng)).toBeGreaterThan(revAntes);
  // Y lo que importa de verdad: el índice se reconstruyó (no sirvió el anterior).
  expect(idxDespues).not.toBe(idxAntes);
}

/** Ramal con la forma que viaja en un PlanoWorkData (doc guardado de un piso). */
const ramalData = (id: string, pts: number[][]): Record<string, unknown> => ({
  id,
  net: 'af',
  tipo: 'ramal',
  padre: null,
  pts,
  totalL: 0,
  label: id,
  ini: '',
  fin: '',
  piso: '',
  dz: '',
  uc: 0,
  labelX: 5,
  labelY: 5,
  labelMoved: 0,
  material: '',
  diametro: '',
  pendiente: 2,
});

/** Doc de trazos mínimo (el JSON que loadWork aplica al motor). */
const workData = (ramales: Array<Record<string, unknown>>) => ({
  v: 6,
  scaleM: 0.5,
  definedScaleM: 0,
  activeNet: 'af',
  nets: [],
  ramales,
  dims: [],
  textAnnots: [],
  bajantes: [],
  areas: [],
  nptLevels: [],
  guideLines: [],
  crossFloorGhosts: [],
});

describe('índice 2D por revisión — paridad con la firma', () => {
  it('mover un ramal mueve firma y revisión', () => {
    const eng = crearEnginePrueba();
    exigirParidad(eng, () => {
      eng.ramales[0].pts[1][0] += 25;
      markDirty(eng);
    });
  });

  it('el diámetro NO es geometría del índice: no mueve la firma (y da igual si la revisión sí)', () => {
    const eng = crearEnginePrueba();
    markDirty(eng);
    const firmaAntes = firmaGeometria(eng);
    eng.ramales[0].diametro = '6"';
    markDirty(eng);
    // El índice es de hit-testing: el diámetro no cambia ninguna caja, así que la firma
    // (y por tanto el índice) no tiene por qué cambiar. La revisión puede subir —eso solo
    // costaría una reconstrucción de más, nunca una geometría vieja.
    expect(firmaGeometria(eng)).toBe(firmaAntes);
  });

  it('agregar un punto mueve firma y revisión', () => {
    const eng = crearEnginePrueba();
    exigirParidad(eng, () => {
      eng.ramales[0].pts.push([300, 40]);
      markDirty(eng);
    });
  });

  it('mover la etiqueta de un ramal mueve firma y revisión', () => {
    const eng = crearEnginePrueba();
    eng.ramales[0].labelX = 10;
    eng.ramales[0].labelY = 20;
    markDirty(eng);
    exigirParidad(eng, () => {
      eng.ramales[0].labelX = 60;
      eng.ramales[0].labelY = 80;
      markDirty(eng);
    });
  });

  it('mover un bajante mueve firma y revisión', () => {
    const eng = crearEnginePrueba();
    exigirParidad(eng, () => {
      eng.bajantes[0].x += 12;
      eng.bajantes[0].y += 8;
      markDirty(eng);
    });
  });

  it('ocultar una red mueve firma y revisión (ruta que NO pasa por markDirty)', () => {
    const eng = crearEnginePrueba();
    exigirParidad(eng, () => {
      setNetHidden(eng, 'san', true);
    });
  });

  it('agregar un área mueve firma y revisión', () => {
    const eng = crearEnginePrueba();
    exigirParidad(eng, () => {
      eng.areas.push({
        id: 'A1',
        net: 'san',
        pts: [
          [5, 5],
          [40, 5],
          [40, 40],
        ],
      } as never);
      markDirty(eng);
    });
  });

  it('una anotación de texto mueve firma y revisión', () => {
    const eng = crearEnginePrueba();
    exigirParidad(eng, () => {
      eng.textAnnots.push({ id: 'T1', text: 'nota', x: 3, y: 4 } as never);
      markDirty(eng);
    });
  });

  it('con geometría estable NO se reconstruye (paneo/zoom)', () => {
    const eng = crearEnginePrueba();
    markDirty(eng);
    terminarFrame();
    const primero = indiceFrame(eng);
    terminarFrame();
    // Niño cambios: ni la cámara ni el render tocan la revisión.
    const segundo = indiceFrame(eng);
    expect(segundo).toBe(primero);
    expect(rev(eng)).toBe(rev(eng));
  });

  it('iniciarFrame dos veces con geometría estable devuelve el MISMO índice (paneo/zoom)', () => {
    const eng = crearEnginePrueba();
    invalidarIndiceGeometria(eng);
    const a = iniciarFrame(eng);
    terminarFrame();
    const b = iniciarFrame(eng);
    terminarFrame();
    expect(b).toBe(a);
  });
});

/* H-02 (remediación): rutas que REEMPLAZAN la geometría SIN pasar por markDirty. Antes de
   `invalidarIndiceGeometria` el índice quedaba serviendo los puntos de conexión del piso
   (o del estado de historial) anterior. Cada caso replica la secuencia EXACTA de producción:
   mutación + invalidación antes del render. */

describe('índice 2D — rutas de reemplazo sin markDirty', () => {
  it('invalidarIndiceGeometria sube la revisión SIN _dirty, historial ni autoguardado', () => {
    const eng = crearEnginePrueba();
    const onDirty = vi.fn();
    const saveSnapshot = vi.fn();
    (eng as unknown as Record<string, unknown>)._onDirtyCb = onDirty;
    (eng as unknown as Record<string, unknown>)._history = { saveSnapshot };
    terminarFrame();
    const antes = iniciarFrame(eng);
    terminarFrame();
    invalidarIndiceGeometria(eng);
    const despues = iniciarFrame(eng);
    terminarFrame();
    expect(despues).not.toBe(antes);
    expect((eng as unknown as { _dirty?: boolean })._dirty).toBeFalsy();
    expect(onDirty).not.toHaveBeenCalled();
    expect(saveSnapshot).not.toHaveBeenCalled();
  });

  it('loadWork (carga de piso) reconstruye el índice', () => {
    const eng = crearEnginePrueba();
    loadWorkCommand(
      eng as unknown as PlanoEngine,
      workData([
        ramalData('L1', [
          [0, 0],
          [100, 0],
        ]),
      ]),
    );
    exigirParidad(eng, () => {
      loadWorkCommand(
        eng as unknown as PlanoEngine,
        workData([
          ramalData('L2', [
            [400, 400],
            [500, 400],
          ]),
        ]),
      );
    });
  });

  it('caso de aceptación: piso B tras piso A NO ofrece conexiones de A', () => {
    const eng = crearEnginePrueba();
    loadWorkCommand(
      eng as unknown as PlanoEngine,
      workData([
        ramalData('A1', [
          [0, 0],
          [100, 0],
        ]),
      ]),
    );
    terminarFrame();
    const idxA = indiceFrame(eng);
    expect(idxA.tocan(0, 0).map((x) => x.r.id)).toEqual(['A1']);
    const ptsDeA = eng.ramales[0].pts;
    terminarFrame();
    // Mismo motor, otro piso SIN puntos en común.
    loadWorkCommand(
      eng as unknown as PlanoEngine,
      workData([
        ramalData('B1', [
          [500, 500],
          [600, 500],
        ]),
      ]),
    );
    terminarFrame();
    const idxB = indiceFrame(eng);
    expect(idxB.tocan(0, 0)).toEqual([]);
    expect(idxB.cruzan(50, 0)).toEqual([]);
    expect(idxB.porPts(ptsDeA)).toBeUndefined();
    // Y el índice nuevo SÍ responde por la geometría del piso B.
    expect(idxB.tocan(500, 500).map((x) => x.r.id)).toEqual(['B1']);
  });

  it('vaciado directo de piso vacío reconstruye el índice (loader y switch)', () => {
    const eng = crearEnginePrueba();
    exigirParidad(eng, () => {
      // Mismo vaciado que useTrazosLoader (sin caché) y usePlanLoadSwitch (sin doc):
      // los 7 arrays a cero + invalidación ANTES del render.
      eng.ramales = [];
      eng.bajantes = [];
      eng.areas = [];
      eng.dims = [];
      eng.textAnnots = [];
      eng.guideLines = [];
      eng.crossFloorGhosts = [];
      eng.selId = null;
      eng.activeRamal = null;
      eng.activeArea = null;
      invalidarIndiceGeometria(eng);
    });
  });

  it('undo restaura la foto previa y reconstruye el índice', () => {
    const eng = crearEnginePrueba();
    const hist = new PlanoHistory(eng);
    hist.saveSnapshot(); // A: punto en (100, 0)
    eng.ramales[0].pts[1][0] = 300;
    hist.saveSnapshot(); // B: punto en (300, 0)
    exigirParidad(eng, () => {
      hist.undoLast();
    });
    expect(
      indiceFrame(eng)
        .tocan(100, 0)
        .map((x) => x.r.id),
    ).toEqual(['R1']);
    terminarFrame();
  });

  it('redo re-aplica lo deshecho y reconstruye el índice', () => {
    const eng = crearEnginePrueba();
    const hist = new PlanoHistory(eng);
    hist.saveSnapshot(); // A
    eng.ramales[0].pts[1][0] = 300;
    hist.saveSnapshot(); // B
    hist.undoLast();
    terminarFrame();
    exigirParidad(eng, () => {
      hist.redoLast();
    });
    expect(
      indiceFrame(eng)
        .tocan(300, 0)
        .map((x) => x.r.id),
    ).toEqual(['R1']);
    terminarFrame();
  });

  it('clearAll vacía el dibujo y reconstruye el índice', () => {
    const eng = crearEnginePrueba();
    const hist = new PlanoHistory(eng);
    exigirParidad(eng, () => {
      hist.clearAll();
    });
    expect(indiceFrame(eng).tocan(0, 0)).toEqual([]);
    terminarFrame();
  });

  it('rollback táctil reintegra la geometría previa al gesto y reconstruye el índice', () => {
    const eng = crearEnginePrueba();
    // Captura al inicio del gesto (igual que canvasSetup en el primer move con drag activo).
    const rollback = captureDragGeometry(eng);
    eng.ramales[0].pts[1][0] += 25; // el gesto movió el punto
    terminarFrame();
    const revAntes = rev(eng);
    const idxAntes = indiceFrame(eng);
    terminarFrame();
    // interrupt: la geometría vuelve + invalidación (la firma QUEDA IGUAL — por eso este
    // caso no pasa por exigirParidad, pero la revisión debe subir igual).
    rollback();
    invalidarIndiceGeometria(eng);
    terminarFrame();
    const idxDespues = indiceFrame(eng);
    expect(rev(eng)).toBeGreaterThan(revAntes);
    expect(idxDespues).not.toBe(idxAntes);
    expect(idxDespues.tocan(125, 0)).toEqual([]);
    expect(idxDespues.tocan(100, 0).map((x) => x.r.id)).toEqual(['R1']);
    terminarFrame();
  });

  it('filtraRedesParaExport (export PDF) reconstruye el índice cuando sacó piezas', () => {
    const eng = crearEnginePrueba();
    exigirParidad(eng, () => {
      // Misma secuencia del call site en renderPlanoComposite: filtro + invalidación
      // condicionada a que el filtro haya sacado ramales/bajantes.
      const antes = eng.ramales.length + eng.bajantes.length;
      filtraRedesParaExport(eng, new Set(['san']));
      if (eng.ramales.length + eng.bajantes.length !== antes) invalidarIndiceGeometria(eng);
    });
  });

  it('clearNet invalida ANTES del render (el render ve la revisión nueva)', () => {
    const eng = crearEnginePrueba();
    (eng as unknown as { _markDirty: () => void })._markDirty = () => {};
    let revVistoPorRender = -1;
    eng.render = () => {
      revVistoPorRender = rev(eng);
    };
    const revAntes = rev(eng);
    terminarFrame();
    indiceFrame(eng); // índice viejo, con R1 (san) vivo
    terminarFrame();
    clearNet(eng, 'san');
    expect(rev(eng)).toBeGreaterThan(revAntes);
    // El render INTERNO de clearNet ya vio la revisión avanzada (antes corría con la vieja).
    expect(revVistoPorRender).toBeGreaterThan(revAntes);
    expect(indiceFrame(eng).tocan(0, 0)).toEqual([]);
    terminarFrame();
  });

  it('dragUpGhost invalida ANTES del render y el Ldesvio nuevo vive en el índice', () => {
    const eng = crearEnginePrueba();
    const e = eng as unknown as Record<string, unknown>;
    e._markDirty = () => {};
    e._netCounts = { san: { ramal: 0, tributario: 0 } };
    e.nivelActual = { label: 'N1', n: 1 };
    e.ghostDrag = { id: 'B1', startX: 0, startY: 0 };
    eng.bajantes[0].desplazamientos = { N1: { dx: 30, dy: 20 } };
    let revVistoPorRender = -1;
    eng.render = () => {
      revVistoPorRender = rev(eng);
    };
    const revAntes = rev(eng);
    terminarFrame();
    indiceFrame(eng);
    terminarFrame();
    dragUpGhost(eng); // desplazamiento real → crea el ramal Ldesvio
    expect(rev(eng)).toBeGreaterThan(revAntes);
    expect(revVistoPorRender).toBeGreaterThan(revAntes);
    // El extremo del Ldesvio nuevo (50+30, 90+20) responde en el índice reconstruido.
    expect(indiceFrame(eng).tocan(80, 110).length).toBeGreaterThan(0);
    terminarFrame();
  });

  it('drag en vuelo (dispatcher, multiDrag) reconstruye el índice por cuadro SIN markDirty', () => {
    const eng = crearEnginePrueba();
    const e = eng as unknown as Record<string, unknown>;
    e.multiDrag = {
      startX: 0,
      startY: 0,
      origData: {
        R1: {
          type: 'ramal',
          origPts: [
            [0, 0],
            [100, 0],
          ],
          origLabelX: 10,
          origLabelY: 20,
          origLabelAngle: 0,
        },
      },
    };
    exigirParidad(eng, () => {
      handleDragMove(eng, 40, 30); // una pasada de mousemove: muta pts sin markDirty
    });
    expect(
      indiceFrame(eng)
        .tocan(40, 30)
        .map((x) => x.r.id),
    ).toEqual(['R1']);
    terminarFrame();
  });
});
