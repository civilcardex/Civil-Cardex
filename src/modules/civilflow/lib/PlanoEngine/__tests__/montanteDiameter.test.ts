import { describe, it, expect } from 'vitest';
import { updateElementById, updateSelected } from '../PlanoEngineSelectionEdit.ts';
import { handleCreateMontanteMidBody } from '../creations/montantes.ts';
import type { PlanoRamal, PlanoBajante } from '../PlanoState.ts';
import { ramalConDefaults } from './ramalFixtures.ts';
import { makeStubEngine } from './engineTestKit.ts';

// Montante af/ac: el diámetro va ligado al ramal conectado — nunca queda por debajo
// (misma verificación que bajantes/ramales sanitarios: alerta modal y no permite),
// y al subir arrastra a los ramales con diámetro menor.

function makeEngine(ramales: PlanoRamal[], bajantes: PlanoBajante[]) {
  const alertas: { titulo: string; msg: string }[] = [];
  const engine = makeStubEngine(ramales, {
    bajantes,
    activeNet: 'af',
    onAlert: (t, m) => alertas.push({ titulo: t, msg: m as string }),
    extra: {
      _ramalDefaults: { material: 'PVC-S', diametro: '', pendiente: 2 },
      zoom: 1,
      _netCounts: {
        san: { ramal: 0, tributario: 0 },
        ll: { ramal: 0, tributario: 0 },
        af: { ramal: 1, tributario: 0 },
        ac: { ramal: 0, tributario: 0 },
        gas: { ramal: 0, tributario: 0 },
        vent: { ramal: 0, tributario: 0 },
        rci: { ramal: 0, tributario: 0 },
      },
    },
  });
  return { engine, alertas };
}

const R = ramalConDefaults({
  net: 'af',
  id: 'RAF1',
  label: 'RAF1',
  pts: [
    [0, 0],
    [40, 0],
  ],
  labelX: 20,
  material: 'PVC-S',
  diametro: '1/2"',
});

const M = (o: Partial<PlanoBajante>): PlanoBajante =>
  ({
    id: 'MON1',
    net: 'af',
    tipo: 'montante',
    code: 'MON1',
    x: 40,
    y: 0,
    dNominal: '1/2"',
    recibeDeIds: [],
    alimentaIds: [],
    ...o,
  }) as unknown as PlanoBajante;

describe('montante af: diámetro ligado al ramal conectado', () => {
  it('updateElementById rechaza el montante por debajo del ramal (alerta + no permite)', () => {
    const { engine, alertas } = makeEngine(
      [R({ diametro: '3/4"' })],
      [M({ dNominal: '3/4"', alimentaIds: ['RAF1'] })],
    );
    updateElementById(engine, 'MON1', { dNominal: '1/2"' });
    expect(engine.bajantes[0].dNominal).toBe('3/4"');
    expect(
      alertas.some((a) => a.titulo === 'Diámetro no permitido' && a.msg.includes('montante')),
    ).toBe(true);
  });

  it('subir el montante arrastra al ramal (mismo diámetro)', () => {
    const { engine, alertas } = makeEngine(
      [R({ diametro: '1/2"' })],
      [M({ dNominal: '1/2"', alimentaIds: ['RAF1'] })],
    );
    updateElementById(engine, 'MON1', { dNominal: '3/4"' });
    expect(engine.bajantes[0].dNominal).toBe('3/4"');
    expect(engine.ramales[0].diametro).toBe('3/4"');
    expect(alertas).toHaveLength(0);
  });

  it('subir el ramal (vía alimentaIds) sigue subiendo al montante', () => {
    const { engine } = makeEngine(
      [R({ diametro: '1/2"' })],
      [M({ dNominal: '1/2"', alimentaIds: ['RAF1'] })],
    );
    engine.selId = 'RAF1';
    updateSelected(engine, { diametro: '3/4"' });
    expect(engine.ramales[0].diametro).toBe('3/4"');
    expect(engine.bajantes[0].dNominal).toBe('3/4"');
  });

  it('subir el montante NO arrastra a los ramales de recibeDeIds (aguas arriba jamás)', () => {
    // Doctrina unificada con convergirDiametroNodoPresion: el push del montante solo baja
    // por alimentaIds (nacen en él). RAF1 LLEGA al montante (recibeDeIds) — conserva 1/2".
    const { engine, alertas } = makeEngine(
      [
        R({ id: 'RAF1', label: 'RAF1', diametro: '1/2"', fin: 'MON1' }),
        R({ id: 'RAF3', label: 'RAF3', diametro: '1/2"', ini: 'MON1' }),
      ],
      [M({ dNominal: '1/2"', recibeDeIds: ['RAF1'], alimentaIds: ['RAF3'] })],
    );
    updateElementById(engine, 'MON1', { dNominal: '3"' });
    expect(engine.bajantes[0].dNominal).toBe('3"');
    expect(engine.ramales.find((r) => r.id === 'RAF3')!.diametro).toBe('3"');
    expect(engine.ramales.find((r) => r.id === 'RAF1')!.diametro).toBe('1/2"');
    expect(alertas).toHaveLength(0);
  });

  it('el rechazo del bajante sanitario sigue funcionando (regresión del gate)', () => {
    const rs1 = R({ id: 'RS1', net: 'san', label: 'RS1', diametro: '4"' });
    const b1 = M({
      id: 'B1',
      net: 'san',
      tipo: 'bajante',
      code: 'B1',
      dNominal: '2"',
      recibeDeIds: ['RS1'],
      alimentaIds: [],
    });
    const { engine, alertas } = makeEngine([rs1], [b1]);
    updateElementById(engine, 'B1', { dNominal: '2"' });
    expect(engine.bajantes[0].dNominal).toBe('2"');
    expect(alertas.length).toBeGreaterThan(0);
  });
});

describe('montante a mitad de cuerpo: vértice vacío se reutiliza (H-02)', () => {
  for (const net of ['af', 'ac', 'rci'] as const) {
    it(`${net}: clic sobre vértice interior vacío conserva puntos, longitud y accesorios posteriores`, () => {
      const ramal = R({
        id: `R${net}`,
        net,
        pts: [
          [0, 0],
          [50, 0],
          [100, 0],
          [150, 0],
        ],
        accMed: { accMed2: 'codo45' },
        totalL: 150,
      });
      const { engine } = makeEngine([ramal], []);
      // HitTesting: segmentIdx = vértice − 1, coordenadas del vértice (50,0).
      handleCreateMontanteMidBody(engine, ramal.id, 50, 0, 0);
      expect(ramal.pts).toEqual([
        [0, 0],
        [50, 0],
        [100, 0],
        [150, 0],
      ]);
      expect(ramal.accMed).toEqual({ accMed1: 'teeSube', accMed2: 'codo45' });
      expect(ramal.totalL).toBe(150);
      expect(engine.bajantes).toHaveLength(1);
      expect(engine.bajantes[0]).toMatchObject({ tipo: 'montante', net, x: 50, y: 0 });
      if (net === 'rci') expect(engine.bajantes[0].direccion).toBe('sube');
    });

    it(`${net}: mitad de segmento libre añade exactamente un punto y desplaza accesorios posteriores`, () => {
      const ramal = R({
        id: `R${net}`,
        net,
        pts: [
          [0, 0],
          [100, 0],
          [150, 0],
          [200, 0],
        ],
        accMed: { accMed2: 'codo45' },
      });
      const { engine } = makeEngine([ramal], []);
      handleCreateMontanteMidBody(engine, ramal.id, 50, 0, 0);
      expect(ramal.pts).toEqual([
        [0, 0],
        [50, 0],
        [100, 0],
        [150, 0],
        [200, 0],
      ]);
      expect(ramal.accMed).toEqual({ accMed1: 'teeSube', accMed3: 'codo45' });
      expect(ramal.totalL).toBe(200);
      expect(engine.bajantes).toHaveLength(1);
    });

    it(`${net}: tee ocupada en el vértice bloquea (no crea montante ni toca el ramal)`, () => {
      const ramal = R({
        id: `R${net}`,
        net,
        pts: [
          [0, 0],
          [50, 0],
          [100, 0],
          [150, 0],
        ],
        accMed: { accMed1: 'teeDirecto' },
      });
      const { engine } = makeEngine([ramal], []);
      handleCreateMontanteMidBody(engine, ramal.id, 50, 0, 0);
      expect(engine.bajantes).toHaveLength(0);
      expect(ramal.pts).toEqual([
        [0, 0],
        [50, 0],
        [100, 0],
        [150, 0],
      ]);
      expect(ramal.accMed).toEqual({ accMed1: 'teeDirecto' });
    });
  }
});

describe('montante RCI: dirección siempre sube (no editable)', () => {
  it('updateElementById fuerza sube aunque pidan baja/continua', () => {
    const { engine } = makeEngine([], [M({ net: 'rci', tipo: 'montante', direccion: 'sube' })]);
    updateElementById(engine, 'MON1', { direccion: 'baja' });
    expect(engine.bajantes[0].direccion).toBe('sube');
    updateElementById(engine, 'MON1', { direccion: 'continua' });
    expect(engine.bajantes[0].direccion).toBe('sube');
  });

  it('updateSelected fuerza sube (panel derecho)', () => {
    const { engine } = makeEngine([], [M({ net: 'rci', tipo: 'montante', direccion: 'sube' })]);
    (engine as unknown as { selId: string }).selId = 'MON1';
    updateSelected(engine, { direccion: 'baja' });
    expect(engine.bajantes[0].direccion).toBe('sube');
  });

  it('un montante af SÍ puede quedar en baja (la regla es solo rci)', () => {
    const { engine } = makeEngine([], [M({ net: 'af', tipo: 'montante', direccion: 'sube' })]);
    updateElementById(engine, 'MON1', { direccion: 'baja' });
    expect(engine.bajantes[0].direccion).toBe('baja');
  });
});
