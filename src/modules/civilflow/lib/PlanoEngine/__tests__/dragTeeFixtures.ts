import { makeCanvas } from './canvasFixture.ts';
import PlanoEngineCtor from '../PlanoEngine.ts';
import type PlanoEngine from '../PlanoEngine.ts';
import type { PlanoRamal } from '../PlanoState.ts';

/** Ramal mínimo en piso '2' con los pts del caso. */
export function mk(id: string, pts: number[][]): PlanoRamal {
  return {
    id,
    net: 'rci',
    tipo: 'ramal',
    padre: null,
    pts,
    totalL: 0,
    label: id,
    ini: '',
    fin: '',
    piso: '2',
    dz: '',
    uc: 0,
    material: '',
    diametro: '',
    pendiente: 0,
    bloqueado: false,
  } as PlanoRamal;
}
/** Motor real rci (Red Contra Incendio), piso '2', zoom 1 y alertas silenciadas. Preparación recurrente: se inyectan ptDrag/_dragBackupPts a mano en vez de simular pointerdown/move, porque dragUpVertex/dragVertex leen ese estado. */
export function makeEngine(ramales: PlanoRamal[]): PlanoEngine {
  const canv = makeCanvas();
  const cw = { addEventListener: () => {}, removeEventListener: () => {}, style: {} };
  const eng = new PlanoEngineCtor(cw as never, null, canv);
  (eng as unknown as { _onAlertCb: ((t: string, m: string) => void) | null })._onAlertCb = () => {};
  eng.activeNet = 'rci';
  (eng as unknown as { zoom: number }).zoom = 1;
  eng.nivelActual = { n: 2, label: 'P2', npt: 0 };
  eng.ramales = ramales;
  eng._markDirty();
  return eng;
}
