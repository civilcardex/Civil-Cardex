import { describe, it, expect, beforeAll } from 'vitest';
import { installCanvasGlobals } from './canvasFixture.ts';
import { mk, makeEngine } from './dragTeeFixtures.ts';
import { dragUpVertex } from '../drags/dragUpVertex.ts';
import { dragVertex } from '../drags/dragVertex.ts';
import { _tryRamalEndpointHit } from '../mouseDownHits.ts';

// Pedido usuario 2026-12-10: estirar el extremo de un ramal y soltarlo sobre el CUERPO
// de otro debe formar la T y conectar, aunque el cursor quede a unos px del trazo.

beforeAll(installCanvasGlobals);

describe('fusionar extremo arrastrado sobre la punta de otro ramal', () => {
  it('soltar sobre una punta ocupada conserva los tres brazos de la tee', () => {
    const superior = mk('RRCI1', [
      [140, -100],
      [140, 0],
    ]);
    const lateral = mk('RRCI2', [
      [0, 0],
      [140, 0],
    ]);
    const inferior = mk('RRCI8', [
      [140, 100],
      [140, 0],
    ]);
    const eng = makeEngine([superior, lateral, inferior]);
    eng.ptDrag = { id: inferior.id, ptIdx: 1 };
    dragUpVertex(eng);
    expect(eng.ramales.map((r) => r.id)).toEqual(['RRCI1', 'RRCI2', 'RRCI8']);
    expect(eng.ramales.every((r) => r.pts.length === 2)).toBe(true);
  });
  it.each([false, true])(
    'Alt + clic conserva la tee fija al estirar la otra punta (invertido=%s)',
    (invertido) => {
      const arriba = mk('RRCI1', [
        [140, -100],
        [140, 0],
      ]);
      const lateral = mk('RRCI2', [
        [0, 0],
        [140, 0],
      ]);
      const abajo = mk('RRCI8', [
        [140, 0],
        [140, 60],
      ]);
      if (invertido) abajo.pts.reverse();
      const eng = makeEngine([arriba, lateral, abajo]);
      eng.scheduleRender = () => {};
      expect(_tryRamalEndpointHit(eng, 140, 60, true)).toBe(true);
      dragVertex(eng, 140, 160, {
        ramalesPorId: new Map(eng.ramales.map((r) => [r.id, r])),
        bajantesQueReciben: new Map(),
      });
      dragUpVertex(eng);
      expect(eng.ramales.map((r) => r.id)).toEqual(['RRCI1', 'RRCI2', 'RRCI8']);
      expect(arriba.pts).toEqual([
        [140, -100],
        [140, 0],
      ]);
      expect(lateral.pts).toEqual([
        [0, 0],
        [140, 0],
      ]);
      expect(abajo.pts[invertido ? 0 : 1]).toEqual([140, 160]);
    },
  );
  it('la vertical después de la tee se une a la horizontal en el codo sin mover el rociador', () => {
    const arriba = mk('RRCI1', [
      [140, -100],
      [140, 0],
    ]);
    const lateral = mk('RRCI2', [
      [0, 0],
      [140, 0],
    ]);
    const abajo = mk('RRCI8', [
      [140, 0],
      [140, 60],
    ]);
    const destino = mk('RRCI7', [
      [0, 160],
      [80, 160],
      [140, 160],
    ]);
    destino.accMed = { accMed1: 'rociador#31' };
    const eng = makeEngine([arriba, lateral, abajo, destino]);
    eng.scheduleRender = () => {};
    expect(_tryRamalEndpointHit(eng, 140, 60, true)).toBe(true);
    dragVertex(eng, 140, 160, {
      ramalesPorId: new Map(eng.ramales.map((r) => [r.id, r])),
      bajantesQueReciben: new Map(),
    });
    expect(destino.pts.at(-1)).toEqual([140, 160]);
    dragUpVertex(eng);
    expect(eng.ramales.map((r) => r.id)).toEqual(['RRCI1', 'RRCI2', 'RRCI7']);
    expect(destino.pts).toEqual([
      [0, 160],
      [80, 160],
      [140, 160],
      [140, 0],
    ]);
    expect(destino.accMed).toEqual({ accMed1: 'rociador#31', accMed2: 'codo90rc' });
  });
  it('arrastrar el extremo hasta la PUNTA de otro ramal: se fusionan en uno y el rociador viaja', () => {
    const corto = mk('RRCI4', [
      [0, 0],
      [132, 95],
    ]);
    corto.accMed = { accMed1: 'rociador' };
    const host = mk('RRCI9', [
      [140, -100],
      [140, 100],
    ]);
    const eng = makeEngine([corto, host]);
    (eng as unknown as { ptDrag: unknown }).ptDrag = { id: 'RRCI4', ptIdx: 1, offX: 0, offY: 0 };
    (eng as unknown as { _dragBackupPts: unknown })._dragBackupPts = structuredClone(corto.pts);
    dragUpVertex(eng);

    expect(eng.ramales).toHaveLength(1);
    expect(host.pts[1]).toEqual([140, 100]);
    expect(host.accMed?.accMed1).toBe('rociador');
  });
  it('al fusionar al arrastrar, el tramo fusionado se parte en el lateral que cruza', () => {
    const corto = mk('RRCI4', [
      [0, 100],
      [132, 100],
    ]);
    const lateral = mk('RRCI7', [
      [66, 0],
      [66, 100],
    ]);
    const host = mk('RRCI9', [
      [140, -100],
      [140, 100],
    ]);
    const eng = makeEngine([corto, lateral, host]);
    (eng as unknown as { ptDrag: unknown }).ptDrag = { id: 'RRCI4', ptIdx: 1, offX: 0, offY: 0 };
    (eng as unknown as { _dragBackupPts: unknown })._dragBackupPts = structuredClone(corto.pts);
    dragUpVertex(eng);

    // El corto ya no existe como ramal separado: fusionó con RRCI9 y se partió en [66,100].
    expect(eng.ramales.find((r) => r.id === 'RRCI4')).toBeUndefined();
    expect(host.pts).toEqual([
      [140, -100],
      [140, 100],
      [66, 100],
    ]);
    expect(
      eng.ramales.some(
        (r) =>
          JSON.stringify(r.pts) ===
          JSON.stringify([
            [66, 100],
            [0, 100],
          ]),
      ),
    ).toBe(true);
  });
  it('arrastrar sobre una PUNTA con el trazo previamente desviado: fusiona sin revertir por ángulo', () => {
    const corto = mk('RRCI4', [
      [0, 0],
      [66, 48],
      [140, 100],
    ]);
    corto.accMed = { accMed2: 'rociador' };
    const host = mk('RRCI9', [
      [140, -100],
      [140, 100],
    ]);
    const eng = makeEngine([corto, host]);
    (eng as unknown as { ptDrag: unknown }).ptDrag = { id: 'RRCI4', ptIdx: 2, offX: 0, offY: 0 };
    (eng as unknown as { _dragBackupPts: unknown })._dragBackupPts = structuredClone(corto.pts);
    const alerta = vi.fn();
    (eng as unknown as { triggerAlert: (t: string) => void }).triggerAlert = alerta;
    dragUpVertex(eng);

    expect(alerta).not.toHaveBeenCalledWith('Ángulo no recomendado', expect.any(String));
    expect(eng.ramales).toHaveLength(1);
    expect(host.pts[1]).toEqual([140, 100]);
  });
  it('H-02: al fusionar por el FIN, el rociador del extremo libre (accesorioInicio) sobrevive en el fin del anfitrión', () => {
    const corto = mk('RRCI4', [
      [0, 0],
      [132, 95],
    ]);
    corto.accesorioInicio = 'rociadorIni';
    corto.diametroInicio = '1/2"';
    corto.aparatoInicio = 'ROC-9';
    corto.sifonLabelIni = [3, 4];
    corto.extremosEtiquetas = { ini: [5, 6] };
    corto.accesorioFin = 'junFinAcc';
    const host = mk('RRCI9', [
      [140, -100],
      [140, 100],
    ]);
    const eng = makeEngine([corto, host]);
    (eng as unknown as { ptDrag: unknown }).ptDrag = { id: 'RRCI4', ptIdx: 1, offX: 0, offY: 0 };
    (eng as unknown as { _dragBackupPts: unknown })._dragBackupPts = structuredClone(corto.pts);
    dragUpVertex(eng);

    expect(eng.ramales).toHaveLength(1);
    expect(host.accesorioFin).toBe('rociadorIni');
    expect(host.diametroFin).toBe('1/2"');
    expect(host.aparatoFin).toBe('ROC-9');
    expect(host.sifonLabelFin).toEqual([3, 4]);
    expect(host.extremosEtiquetas?.fin).toEqual([5, 6]);
    // El accesorio del extremo que tocó la unión queda en la unión (no lo pisa el codo).
    expect(host.accMed?.accMed1).toBe('junFinAcc');
  });
  it('H-02: al fusionar por el INICIO, el extremo libre pasa al inicio del anfitrión', () => {
    const corto = mk('RRCI4', [
      [132, -95],
      [40, -160],
    ]);
    corto.accesorioFin = 'rociadorFin';
    corto.diametroFin = '3/4"';
    corto.aparatoFin = 'ROC-7';
    corto.sifonLabelFin = [8, 9];
    corto.extremosEtiquetas = { fin: [10, 11] };
    corto.accesorioInicio = 'junIniAcc';
    const host = mk('RRCI9', [
      [140, -100],
      [140, 100],
    ]);
    const eng = makeEngine([corto, host]);
    (eng as unknown as { ptDrag: unknown }).ptDrag = { id: 'RRCI4', ptIdx: 0, offX: 0, offY: 0 };
    (eng as unknown as { _dragBackupPts: unknown })._dragBackupPts = structuredClone(corto.pts);
    dragUpVertex(eng);

    expect(eng.ramales).toHaveLength(1);
    expect(host.accesorioInicio).toBe('rociadorFin');
    expect(host.diametroInicio).toBe('3/4"');
    expect(host.aparatoInicio).toBe('ROC-7');
    expect(host.sifonLabelIni).toEqual([8, 9]);
    expect(host.extremosEtiquetas?.ini).toEqual([10, 11]);
    expect(host.accMed?.accMed1).toBe('junIniAcc');
  });
  it('H-03: extremo rci exento sobre punta, pero el enlazado quedó inválido: revierte igual', () => {
    const corto = mk('RRCI4', [
      [0, 0],
      [66, 48],
      [140, 100],
    ]);
    const host = mk('RRCI9', [
      [140, -100],
      [140, 100],
    ]);
    const linked = mk('RS1', [
      [0, 200],
      [100, 260],
      [200, 200],
    ]);
    linked.net = 'san';
    const eng = makeEngine([corto, host, linked]);
    (eng as unknown as { ptDrag: unknown }).ptDrag = {
      id: 'RRCI4',
      ptIdx: 2,
      offX: 0,
      offY: 0,
      linkedPts: [{ id: 'RS1', ptIdx: 1 }],
    };
    (eng as unknown as { _dragBackupPts: unknown })._dragBackupPts = structuredClone(corto.pts);
    (eng as unknown as { _dragLinkedBackupPts: unknown })._dragLinkedBackupPts = {
      RS1: [
        [0, 200],
        [100, 200],
        [200, 200],
      ],
    };
    const alerta = vi.fn();
    (eng as unknown as { triggerAlert: (t: string) => void }).triggerAlert = alerta;
    dragUpVertex(eng);

    expect(alerta).toHaveBeenCalledWith('Ángulo no recomendado', expect.any(String));
    expect(linked.pts).toEqual([
      [0, 200],
      [100, 200],
      [200, 200],
    ]);
    // No fusionó: el corto sigue siendo su propio ramal y el anfitrión intacto.
    expect(eng.ramales.map((r) => r.id)).toContain('RRCI4');
    expect(host.pts).toEqual([
      [140, -100],
      [140, 100],
    ]);
  });
});
