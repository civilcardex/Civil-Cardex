import { describe, expect, it, vi } from 'vitest';
import { mergeExtensionPorExtremoConFallback } from '../finishRamalMergeExtreme';
import type { IPlanoEngineCore, PlanoRamal } from '../PlanoState.ts';

/** Ramal mínimo con los pts del caso (net san, Sanitaria, por defecto; los casos rci reasignan net). */
function ramal(id: string, pts: number[][], over: Partial<PlanoRamal> = {}): PlanoRamal {
  return { id, net: 'san', tipo: 'ramal', pts, ...over } as PlanoRamal;
}

/** Motor mínimo con el trazo activo entrante ya cargado; pxToM divide px/100, así una pasada de 12 px vale 0,12 m en los casos de tolerancia. */
function motor(ramales: PlanoRamal[], incoming: number[][]) {
  const eng = {
    ramales,
    bajantes: [],
    activeRamal: { pts: incoming, net: 'san', tipo: 'ramal', padre: null, totalL: 0 },
    _ramalDefaults: { diametro: '' },
    _emitSelect: () => {},
    _emitStatus: () => {},
    _markDirty: () => {},
    triggerAlert: () => {},
    render: () => {},
    pxToM: (n: number) => n / 100,
  };
  return eng as unknown as IPlanoEngineCore;
}

describe('finishRamalMergeExtremo: fusión por orientación y transferencia de extremos', () => {
  it('rci: entrante con desviaciones previas de pocos grados fusiona sin revertir por ángulo', () => {
    /* La guía/dibujo libre deja segmentos a 96° (desviación de 6°): el quiebre se
     * acomoda a 90° y la fusión se acepta — antes el chequeo completo revertía con
     * «Ángulo no recomendado» y el ramal nacía separado (orig. usuario). */
    const target = ramal('RRCI26', [
      [-100, 80],
      [140, 80],
    ]);
    target.net = 'rci';
    const eng = motor(
      [target],
      [
        [146, -100],
        [139, -38],
        [146, 24],
        [146, 80],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    (eng.activeRamal as unknown as { totalL: number }).totalL = 1.92;
    const alerta = vi.fn();
    (eng as unknown as { triggerAlert: (t: string, m?: string) => void }).triggerAlert = alerta;
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(alerta).not.toHaveBeenCalledWith('Ángulo no recomendado', expect.any(String));
    expect(target.pts[1]).toEqual([140, 80]);
  });

  it('rci: el quiebre se acomoda a 90° exacto (la vertical torcida se endereza al fusionar)', () => {
    /* Horizontal RRCI2 hasta [100,0]; llega la vertical torcida [100,0]→[104,40] (~84°):
     * al fusionar como continuación, el lado saliente gira rígido a 90° exacto. */
    const existente = ramal('RRCI2', [
      [0, 0],
      [100, 0],
    ]);
    existente.net = 'rci';
    const eng = motor(
      [existente],
      [
        [100, 0],
        [104, 40],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(existente.pts).toHaveLength(3);
    expect(existente.pts[2][0]).toBeCloseTo(100, 6);
    expect(existente.pts[2][1]).toBeCloseTo(Math.hypot(4, 40), 6);
  });

  it('rci: llegada a unos px de la punta y torcida — fusiona, empalma exacto y acomoda a 90°', () => {
    /* Como en el dibujo real (RRCI13): la vertical llega a 4 px del extremo del horizontal
     * y torcida (~87°): con la tolerancia de snap de AF (30/zoom) fusiona, el empalme queda
     * en el extremo exacto del anfitrión y el lado saliente gira a 90° exacto. */
    const existente = ramal('RRCI1', [
      [0, 0],
      [200, 0],
    ]);
    existente.net = 'rci';
    const eng = motor(
      [existente],
      [
        [208, 150],
        [204, 0],
      ],
    );
    (eng.activeRamal as unknown as { net: string }).net = 'rci';
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(eng.ramales).toHaveLength(1);
    expect(existente.pts).toHaveLength(3);
    expect(existente.pts[1]).toEqual([200, 0]);
    expect(existente.pts[2][0]).toBeCloseTo(200, 6);
    expect(existente.pts[2][1]).toBeCloseTo(Math.hypot(8, 150), 6);
    expect(existente.accMed?.accMed1).toBe('codo90rc');
  });

  it('rci nStart-eEnd: el extremo lejano del entrante pasa al fin del anfitrión y el de unión a accMed', () => {
    /* Un rociador guardado en accesorioFin del entrante (no en accMed) desaparecía
     * al fusionar: ahora el extremo superviviente se construye desde su origen. */
    const host = ramal(
      'RRCI1',
      [
        [0, 0],
        [100, 0],
      ],
      { net: 'rci' },
    );
    const eng = motor(
      [host],
      [
        [100, 0],
        [180, 0],
      ],
    );
    eng.activeRamal!.net = 'rci';
    Object.assign(eng.activeRamal as object, {
      accesorioFin: 'rociador',
      diametroFin: '3/4"',
      aparatoFin: 'ROC-1',
      sifonLabelFin: [5, 6],
      extremosEtiquetas: { fin: [7, 8] },
      accesorioInicio: 'junAcc',
    });
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(host.accesorioFin).toBe('rociador');
    expect(host.diametroFin).toBe('3/4"');
    expect(host.aparatoFin).toBe('ROC-1');
    expect(host.sifonLabelFin).toEqual([5, 6]);
    expect(host.extremosEtiquetas?.fin).toEqual([7, 8]);
    expect(host.accMed?.accMed1).toBe('junAcc');
  });

  it('rci nEnd-eStart: el extremo lejano del entrante pasa al inicio del anfitrión', () => {
    const host = ramal(
      'RRCI1',
      [
        [100, 0],
        [300, 0],
      ],
      { net: 'rci' },
    );
    const eng = motor(
      [host],
      [
        [20, 0],
        [100, 0],
      ],
    );
    eng.activeRamal!.net = 'rci';
    Object.assign(eng.activeRamal as object, {
      accesorioInicio: 'rociadorIni',
      diametroInicio: '1"',
      aparatoInicio: 'ROC-2',
      sifonLabelIni: [9, 10],
      extremosEtiquetas: { ini: [13, 14] },
      accesorioFin: 'junFin',
    });
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(host.pts).toEqual([
      [20, 0],
      [100, 0],
      [300, 0],
    ]);
    expect(host.accesorioInicio).toBe('rociadorIni');
    expect(host.diametroInicio).toBe('1"');
    expect(host.aparatoInicio).toBe('ROC-2');
    expect(host.sifonLabelIni).toEqual([9, 10]);
    expect(host.extremosEtiquetas?.ini).toEqual([13, 14]);
    expect(host.accMed?.accMed1).toBe('junFin');
  });

  it('orientación nStart-eStart (mismo extremo): el entrante se revierte y el anfitrión conserva su flujo', () => {
    const host = ramal('RS1', [
      [100, 0],
      [300, 0],
    ]);
    const entrante = [
      [100, 0],
      [20, 0],
    ];
    const eng = motor([host], entrante);
    Object.assign(eng.activeRamal as object, {
      accesorioFin: 'rocLejano',
      diametroFin: '1/2"',
      accesorioInicio: 'junAcc',
    });
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(eng.selId).toBe('RS1');
    expect(host.pts).toEqual([
      [20, 0],
      [100, 0],
      [300, 0],
    ]);
    // Lejano revertido: el fin del entrante queda en el inicio del anfitrión.
    expect(host.accesorioInicio).toBe('rocLejano');
    expect(host.diametroInicio).toBe('1/2"');
    expect(host.accMed?.accMed1).toBe('junAcc');
    // La reversión trabaja sobre copia: el trazo entrante original no se voltea.
    expect(entrante).toEqual([
      [100, 0],
      [20, 0],
    ]);
  });

  it('orientación nEnd-eEnd (mismo extremo): el entrante se revierte y queda tras el fin del anfitrión', () => {
    const host = ramal('RS1', [
      [0, 0],
      [100, 0],
    ]);
    const eng = motor(
      [host],
      [
        [180, 0],
        [100, 0],
      ],
    );
    Object.assign(eng.activeRamal as object, {
      accesorioInicio: 'rocIni',
      accesorioFin: 'junFin',
    });
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(host.pts).toEqual([
      [0, 0],
      [100, 0],
      [180, 0],
    ]);
    // Lejano revertido: el inicio del entrante queda en el fin del anfitrión (caso H-02).
    expect(host.accesorioFin).toBe('rocIni');
    expect(host.accMed?.accMed1).toBe('junFin');
  });

  it('accesorio en accMed del entrante viaja a su vértice del trazado fusionado', () => {
    const host = ramal('RS1', [
      [0, 0],
      [100, 0],
    ]);
    const eng = motor(
      [host],
      [
        [100, 0],
        [140, 0],
        [180, 0],
      ],
    );
    Object.assign(eng.activeRamal as object, { accMed: { accMed1: 'rocIntermedio' } });
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(host.pts).toEqual([
      [0, 0],
      [100, 0],
      [140, 0],
      [180, 0],
    ]);
    expect(host.accMed?.accMed2).toBe('rocIntermedio');
  });

  it('nEnd-eStart: el accMed del anfitrión se reindexa y su accesorioInicio queda en la unión', () => {
    const host = ramal(
      'RS1',
      [
        [100, 0],
        [200, 0],
        [300, 0],
      ],
      { accMed: { accMed1: 'valvulaHost' }, accesorioInicio: 'junHost' },
    );
    const eng = motor(
      [host],
      [
        [20, 0],
        [100, 0],
      ],
    );
    expect(mergeExtensionPorExtremoConFallback(eng)).toBe(true);
    expect(host.pts).toEqual([
      [20, 0],
      [100, 0],
      [200, 0],
      [300, 0],
    ]);
    expect(host.accMed?.accMed1).toBe('junHost');
    expect(host.accMed?.accMed2).toBe('valvulaHost');
    expect(host.accesorioInicio).toBe('');
  });
});
