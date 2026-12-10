import { describe, it, expect, vi } from 'vitest';
import { finishRamal } from '../PlanoEngineDrawing.ts';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

// CODO 90° AUTO EN LA ESQUINA L de rci (ped. usuario): un ramal nuevo que aterriza EXACTAMENTE
// en el extremo LIBRE de otro ramal rci con dirección distinta se FUSIONA como continuación
// (un solo ramal con quiebre interior a 90° acomodado, el arco se dibuja por geometría de
// esquina). El conector cuyo otro extremo toca otra red sigue naciendo como ramal nuevo.

function mk(id: string, net: string, pts: number[][], extra: Partial<PlanoRamal> = {}): PlanoRamal {
  return {
    id,
    net,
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
    material: '',
    diametro: '',
    bloqueado: false,
    ...extra,
  } as PlanoRamal;
}

function makeEngine(net: string, ramales: PlanoRamal[]): IPlanoEngineCore {
  const engine: Partial<IPlanoEngineCore> = {
    ramales,
    bajantes: [],
    dims: [],
    textAnnots: [],
    areas: [],
    crossFloorGhosts: [],
    guideLines: [],
    selId: null,
    selectedGhostId: null,
    _isGhostSel: false,
    _hiddenNets: new Set(),
    activeNet: net,
    tipoTramo: 'ramal',
    padreTributario: null,
    tool: 'line',
    activeRamal: null,
    _ramalDefaults: { material: '', diametro: '', pendiente: 0 },
    _netCounts: { [net]: { ramal: 1, tributario: 0 } },
    nivelActual: { label: 'P1', n: 1, npt: 0 } as unknown as IPlanoEngineCore['nivelActual'],
    pxToM: (px: number) => px,
    getBajantesFantasma: () => [],
    render: () => {},
    _emitSelect: () => {},
    _emitStatus: () => {},
    _markDirty: () => {},
    triggerAlert: () => {},
    _renumberRamales: () => {},
  };
  return engine as IPlanoEngineCore;
}

describe('finishRamal — DMR trasladada al cierre (ped. usuario 2026-12-03)', () => {
  it('con muro marcado el ramal se crea igual, con o sin S (la DMR se verifica al cerrar)', () => {
    const engine = makeEngine('rci', []);
    const alert = vi.fn();
    engine.triggerAlert = alert;
    engine.scaleM = 0.5;
    engine.pxToM = (px) => px * 0.01;
    engine.guideLines.push({
      id: 'GL1',
      net: 'rci',
      esMuro: true,
      pts: [
        [0, 0],
        [200, 0],
      ],
    });
    const draw = () => {
      engine.activeRamal = {
        net: 'rci',
        tipo: 'ramal',
        padre: null,
        pts: [
          [0, 80],
          [200, 80],
        ],
      } as never;
      finishRamal(engine);
    };

    // Sin S: el ramal SE CREA (antes bloqueaba con «Verificación de DMR pendiente»).
    draw();
    expect(engine.ramales).toHaveLength(1);
    expect(alert).not.toHaveBeenCalledWith('Verificación de DMR pendiente', expect.any(String));
    expect(alert).not.toHaveBeenCalledWith('Distancia a muro', expect.any(String));

    // Con S definida: tampoco cambia nada en el dibujo (engine fresco, mismo escenario).
    const engine2 = makeEngine('rci', []);
    engine2.triggerAlert = alert;
    engine2.scaleM = 0.5;
    engine2.pxToM = (px) => px * 0.01;
    engine2.dmuroRci = 2.3;
    engine2.guideLines.push({
      id: 'GL1',
      net: 'rci',
      esMuro: true,
      pts: [
        [0, 0],
        [200, 0],
      ],
    });
    engine2.activeRamal = {
      net: 'rci',
      tipo: 'ramal',
      padre: null,
      pts: [
        [0, 80],
        [200, 80],
      ],
    } as never;
    finishRamal(engine2);
    expect(engine2.ramales).toHaveLength(1);
    expect(alert).not.toHaveBeenCalledWith('Distancia a muro', expect.any(String));
  });
});

describe('finishRamal — codo 90° auto en esquina L de rci', () => {
  it('ramal vertical que nace en el extremo del horizontal: se fusiona como continuación (un solo ramal)', () => {
    const horizontal = mk('RRCI1', 'rci', [
      [0, 0],
      [200, 0],
    ]);
    const engine = makeEngine('rci', [horizontal]);
    engine.activeRamal = {
      net: 'rci',
      tipo: 'ramal',
      padre: null,
      pts: [
        [200, 0],
        [200, -150],
      ],
    } as never;

    finishRamal(engine);

    /* Continuación (ped. usuario 2026-12-09): NO nace otro ramal — el trazo se fusiona en
     * el horizontal como quiebre interior; el codo se dibuja por geometría de esquina. */
    expect(engine.ramales).toHaveLength(1);
    expect(horizontal.pts).toEqual([
      [0, 0],
      [200, 0],
      [200, -150],
    ]);
    expect(horizontal.accesorioFin).not.toBe('codo90rc');
  });

  it('vertical que cruza DOS laterales y llega a una punta: se parte en cada lateral y el último pedazo fusiona', () => {
    /* Ped. usuario 2026-12-10: el trazo que cruza intersecciones se parte en nuevos
     * ramales en cada una; solo el pedazo DESPUÉS de la última intersección queda
     * fusionado con el ramal destino. */
    const bottom = mk('RRCI26', 'rci', [
      [-100, 80],
      [140, 80],
    ]);
    const lat1 = mk('RRCI7', 'rci', [
      [0, -50],
      [140, -50],
    ]);
    const lat2 = mk('RRCI4', 'rci', [
      [0, 50],
      [140, 50],
    ]);
    const engine = makeEngine('rci', [bottom, lat1, lat2]);
    engine.activeRamal = {
      net: 'rci',
      tipo: 'ramal',
      padre: null,
      pts: [
        [140, -100],
        [140, 80],
      ],
    } as never;

    finishRamal(engine);

    // Destino + 2 pedazos del vertical partidos en los laterales = 5 ramales en total.
    expect(engine.ramales).toHaveLength(5);
    expect(bottom.pts).toEqual([
      [-100, 80],
      [140, 80],
      [140, 50],
    ]);
    expect(
      engine.ramales.some(
        (r) =>
          JSON.stringify(r.pts) ===
          JSON.stringify([
            [140, 50],
            [140, -50],
          ]),
      ),
    ).toBe(true);
    expect(
      engine.ramales.some(
        (r) =>
          JSON.stringify(r.pts) ===
          JSON.stringify([
            [140, -50],
            [140, -100],
          ]),
      ),
    ).toBe(true);
  });

  it('laterales con la punta 8 px pasada: parten en la PROYECCIÓN sobre el cuerpo, sin torcer el vertical', () => {
    const bottom = mk('RRCI26', 'rci', [
      [-100, 80],
      [140, 80],
    ]);
    const lat1 = mk('RRCI7', 'rci', [
      [0, -50],
      [148, -50],
    ]);
    const lat2 = mk('RRCI4', 'rci', [
      [0, 50],
      [148, 50],
    ]);
    const engine = makeEngine('rci', [bottom, lat1, lat2]);
    engine.activeRamal = {
      net: 'rci',
      tipo: 'ramal',
      padre: null,
      pts: [
        [140, -100],
        [140, 80],
      ],
    } as never;

    finishRamal(engine);

    // Las puntas quedan apoyadas EXACTAS sobre el cuerpo (x=140): el vertical no se tuerce.
    expect(lat1.pts[1]).toEqual([140, -50]);
    expect(lat2.pts[1]).toEqual([140, 50]);
    expect(bottom.pts).toEqual([
      [-100, 80],
      [140, 80],
      [140, 50],
    ]);
    expect(engine.ramales).toHaveLength(5);
  });

  it('colineales (misma recta): se fusiona en línea recta, sin codo', () => {
    const a = mk('RRCI1', 'rci', [
      [0, 0],
      [200, 0],
    ]);
    const engine = makeEngine('rci', [a]);
    engine.activeRamal = {
      net: 'rci',
      tipo: 'ramal',
      padre: null,
      pts: [
        [200, 0],
        [400, 0],
      ],
    } as never;

    finishRamal(engine);

    expect(engine.ramales).toHaveLength(1);
    expect(a.pts).toEqual([
      [0, 0],
      [200, 0],
      [400, 0],
    ]);
    expect(a.accesorioFin).not.toBe('codo90rc');
  });

  it('extremo con rociador (cabeza sembrada): el rociador se conserva como accMed en el quiebre', () => {
    const horizontal = mk('RRCI1', 'rci', [
      [0, 0],
      [200, 0],
    ]);
    horizontal.accesorioFin = 'rociador#2';
    const engine = makeEngine('rci', [horizontal]);
    engine.activeRamal = {
      net: 'rci',
      tipo: 'ramal',
      padre: null,
      pts: [
        [200, 0],
        [200, -150],
      ],
    } as never;

    finishRamal(engine);

    /* Fusionado: el rociador del extremo interiorizado viaja a accMed del vértice de
     * unión (no se pierde ni se pisa con un codo). */
    expect(engine.ramales).toHaveLength(1);
    expect(horizontal.pts).toHaveLength(3);
    expect(horizontal.accesorioFin).not.toBe('rociador#2');
    expect(horizontal.accMed?.accMed1).toBe('rociador#2');
  });

  it('continuación que termina apoyada en otro ramal: ese ramal se parte en la intersección', () => {
    /* RRCI1 horizontal; el trazo nuevo nace en su extremo y muere apoyado en el cuerpo de
     * RRCI7 vertical: se fusiona como continuación de RRCI1 (un solo ramal en L) y RRCI7
     * se parte en el punto de apoyo (quedan sus dos tramos como ramales propios). */
    const horizontal = mk('RRCI1', 'rci', [
      [0, 0],
      [100, 0],
    ]);
    const vertical = mk('RRCI7', 'rci', [
      [140, -100],
      [140, 100],
    ]);
    const engine = makeEngine('rci', [horizontal, vertical]);
    const ramalesAlGuardar: number[] = [];
    engine._markDirty = () => {
      ramalesAlGuardar.push(engine.ramales.length);
    };
    engine.activeRamal = {
      net: 'rci',
      tipo: 'ramal',
      padre: null,
      pts: [
        [100, 0],
        [140, 0],
      ],
    } as never;

    finishRamal(engine);

    expect(engine.ramales).toHaveLength(3);
    expect(ramalesAlGuardar).toEqual([3]);
    expect(horizontal.pts).toEqual([
      [0, 0],
      [100, 0],
      [140, 0],
    ]);
    // El anfitrión quedó partido en la intersección: aguas arriba conserva el id y el
    // resto nace como ramal nuevo desde el punto de apoyo.
    expect(vertical.pts).toEqual([
      [140, -100],
      [140, 0],
    ]);
    expect(
      engine.ramales.some(
        (r) =>
          r.id !== 'RRCI1' &&
          r.id !== 'RRCI7' &&
          JSON.stringify(r.pts) ===
            JSON.stringify([
              [140, 0],
              [140, 100],
            ]),
      ),
    ).toBe(true);
  });

  it('en af NO estampa (la llegada a extremo MERGEA como extensión — comportamiento intacto)', () => {
    const a = mk('RAF1', 'af', [
      [0, 0],
      [200, 0],
    ]);
    const engine = makeEngine('af', [a]);
    engine.activeRamal = {
      net: 'af',
      tipo: 'ramal',
      padre: null,
      pts: [
        [200, 0],
        [200, -150],
      ],
    } as never;

    finishRamal(engine);

    // El merge por extremo consume el trazo: un solo ramal extendido, sin codo estampado.
    expect(engine.ramales).toHaveLength(1);
    expect(a.accesorioFin).toBeUndefined();
    expect(a.pts).toHaveLength(3);
  });
});
