import { describe, it, expect } from 'vitest';
import { handleSelectDown } from '../handleMouseDown.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

// Regresión H-04 (auditoría 2026-12-04): con zoom bajo el anclaje automático del texto de
// Inicio/Fin queda a 13·zoom px de la punta y la caja del texto se extiende sobre ella. Un clic
// en la punta debe agarrar el extremo (geometría), no arrastrar la etiqueta.

/** Ramal rci de 100 px con el texto «BAN1» en su punta inicial, anclado a 13·0,5 = 6,5 px.
 *  La etiqueta principal vive lejos (500,500) para no competir con la de extremo. */
function makeRamal(): PlanoRamal {
  return {
    id: 'RRCI1',
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    pts: [
      [0, 0],
      [100, 0],
    ],
    totalL: 100,
    label: 'RRCI1',
    ini: 'BAN1',
    fin: '',
    piso: 'P1',
    dz: '',
    uc: 0,
    labelX: 500,
    labelY: 500,
    labelAngle: 0,
    material: '',
    diametro: '',
    pendiente: 0,
    bloqueado: true, // el hit de extremo selecciona pero no inicia arrastre: el test mira lblDrag
    _etiquetaBoxIni: {
      cx: 6.5,
      cy: 0,
      w: 18,
      h: 9,
      angle: 0,
      minX: -2.5,
      minY: -4.5,
      maxX: 15.5,
      maxY: 4.5,
      corners: [],
    },
  } as unknown as PlanoRamal;
}

function makeEngine(ramal: PlanoRamal): IPlanoEngineCore {
  return {
    ramales: [ramal],
    bajantes: [],
    areas: [],
    textAnnots: [],
    dims: [],
    guideLines: [],
    crossFloorGhosts: [],
    multiSel: [],
    selId: null,
    activeNet: 'rci',
    activeNetworks: new Set(['rci']),
    tool: 'sel',
    zoom: 0.5,
    _hiddenNets: new Set<string>(),
    _isGhostSel: false,
    _lblDragIsParent: false,
    nivelActual: { label: 'P1', n: 1, npt: 0 },
    toCvs: (x: number, y: number) => ({ x, y }),
    mm2cvs: (n: number) => n,
    realMmToCanvasPx: (n: number) => n,
    getBajantesFantasma: () => [],
    setActiveNet: () => undefined,
    triggerAlert: () => undefined,
    _emitSelect: () => undefined,
    render: () => undefined,
    _markDirty: () => undefined,
  } as unknown as IPlanoEngineCore;
}

describe('hit de etiqueta de extremo vs punta con zoom bajo', () => {
  it('zoom 0,5: clic exacto en la punta NO arrastra la etiqueta de extremo', () => {
    const eng = makeEngine(makeRamal());
    handleSelectDown(eng, 0, 0);
    expect(eng.lblDrag).toBeFalsy();
  });

  it('zoom 0,5: clic sobre el texto SÍ arrastra la etiqueta de extremo', () => {
    const eng = makeEngine(makeRamal());
    handleSelectDown(eng, 6.5, 0);
    expect(eng.lblDrag).toMatchObject({ slot: 'ini', extremo: true });
  });
});
