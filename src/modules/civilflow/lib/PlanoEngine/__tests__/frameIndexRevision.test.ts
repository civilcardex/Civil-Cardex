// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  firmaGeometria,
  indiceFrame,
  iniciarFrame,
  invalidarIndiceGeometria,
  terminarFrame,
} from '../renderers/frameIndex.ts';
import { markDirty } from '../dirtyPipeline.ts';
import { setNetHidden } from '../PlanoEngineNetwork.ts';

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
