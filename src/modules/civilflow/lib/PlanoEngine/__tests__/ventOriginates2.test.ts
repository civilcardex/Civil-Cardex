import { describe, it, expect } from 'vitest';
import { handleLineDown, finishRamal } from '../PlanoEngineDrawing.ts';
import { makeStubEngine } from './engineTestKit.ts';

// Red vent nace en 2" (trazos a mano, tributarios y desde guía — igual que sus
// bajantes/montantes). Otras redes nacen vacías (cierran con "Diámetros pendientes").

const makeEngine = (alerts: string[]) =>
  makeStubEngine([], {
    activeNet: 'vent',
    conversores: true,
    snapToExisting: true,
    onAlert: (t, m) => alerts.push(`${t} | ${m}`),
    extra: {
      snapMode: false,
      multiSel: [],
      snapAngle: (_x, _y, px, py) => ({ x: px, y: py }),
      _snapToSegment: () => null,
      _ventFirstSegDir: null,
      _netCounts: {
        san: { ramal: 0, tributario: 0 },
        ll: { ramal: 0, tributario: 0 },
        af: { ramal: 0, tributario: 0 },
        ac: { ramal: 0, tributario: 0 },
        gas: { ramal: 0, tributario: 0 },
        vent: { ramal: 0, tributario: 0 },
      },
    },
  });

function drawNet(alerts: string[], net: string) {
  const eng = makeEngine(alerts);
  eng.activeNet = net;
  handleLineDown(eng, 0, 0);
  handleLineDown(eng, 100, 0);
  finishRamal(eng);
  return eng;
}

describe('vent nace en 2"', () => {
  it('ramal vent dibujado a mano nace con 2" y sin alerta', () => {
    const alerts: string[] = [];
    const eng = drawNet(alerts, 'vent');
    expect(alerts).toEqual([]);
    expect(eng.ramales).toHaveLength(1);
    expect(eng.ramales[0].diametro).toBe('2"');
  });

  it('ramal san sigue naciendo vacío (control)', () => {
    const alerts: string[] = [];
    const eng = drawNet(alerts, 'san');
    expect(eng.ramales).toHaveLength(1);
    expect(eng.ramales[0].diametro).toBe('');
  });
});
