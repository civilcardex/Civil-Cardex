import { describe, it, expect } from 'vitest';
import {
  sembrarRociadores,
  renumeraRociadores,
  rociadorFluye,
  valorRociadorNuevo,
  fijarFluyeRociador,
  esEtiquetaRociador,
} from '../RCIAutoDraw.ts';
import { motorDe, ramalDe } from './rciAutoDrawTestHelpers.ts';

// Integración residual del dibujo automático rci (Red Contra Incendio): rociadores sin flujo, renumeración y sincronía tipo/símbolo. Siembra y muros tienen suite propia; aquí la entrada típica es ramalDe de 755.9 px = 10 m con motorDe.
describe('rociador nuevo nace SIN flujo (ped. usuario 2026-12-03)', () => {
  it('manual, de extremo o intermedio: el valor nuevo lleva NF y «Fluye» arranca desmarcado', () => {
    for (const id of [
      'rociador',
      'rociadorMontante',
      'rociadorSeco',
      'rociadorOculto',
      'rociadorArea',
    ]) {
      const v = valorRociadorNuevo(id);
      expect(v, id).toBe(`${id}NF`);
      expect(rociadorFluye(v), id).toBe(false);
      expect(rociadorFluye(`${v}#3`), id).toBe(false);
    }
    // Un valor que ya es de rociador se respeta (no se marca dos veces); otro accesorio, intacto.
    expect(valorRociadorNuevo('rociadorNF')).toBe('rociadorNF');
    expect(valorRociadorNuevo('codo90rc')).toBe('codo90rc');
    // Marcar/desmarcar no cambia el tipo ni el ROC-N; los guardados conservan su estado.
    expect(rociadorFluye('rociadorMontante#7')).toBe(true);
    expect(rociadorFluye(fijarFluyeRociador('rociadorMontante#7', false))).toBe(false);
    expect(fijarFluyeRociador('rociadorNF#3', true)).toBe('rociador#3');
  });

  it('la renumeración conserva el estado: los sembrados quedan NF#1… y siguen sin flujo', () => {
    const r = ramalDe('RRCI1', [
      [0, 0],
      [755.9, 0],
    ]);
    const eng = motorDe([r]);
    sembrarRociadores(eng, 'RRCI1', 2.5);
    renumeraRociadores(eng);
    const todos = [r.accesorioInicio, ...Object.values(r.accMed || {})];
    expect(todos).toHaveLength(4);
    expect(todos.every((v) => /^rociadorNF#\d+$/.test(String(v)))).toBe(true);
  });
});

describe('etiqueta de rociador en Inicio/Fin (sin rótulo grande)', () => {
  it('esEtiquetaRociador reconoce «Rociador #1», «ROCIADOR#1», «roc 3» y no un texto de obra', () => {
    for (const t of ['Rociador #1', 'ROCIADOR#1', 'rociador#12', 'rociadorNF#3', 'ROC-7', 'roc 3'])
      expect(esEtiquetaRociador(t), t).toBe(true);
    for (const t of ['', 'Eje F', 'Muro norte', 'ROC-7 bis', 'Rociadero', 'Acometida'])
      expect(esEtiquetaRociador(t), t).toBe(false);
  });
});

describe('tipo de rociador sincronizado con el símbolo', () => {
  it('cambiar el tipo (rociador→rociadorMontante) conserva ROC-N y NO toca la geometría', () => {
    const r = ramalDe('RRCI4', [
      [0, 0],
      [755.9, 0],
    ]);
    const eng = motorDe([r]);
    sembrarRociadores(eng, 'RRCI4', 2.5);
    const ptsAntes = JSON.stringify(r.pts);
    // El usuario cambia el tipo desde el desplegable (mismo gesto que midRamalAccessorySelector):
    const accMed = { ...(r.accMed || {}) };
    accMed['accMed1'] = 'rociadorMontante';
    eng.updateElementById('RRCI4', { accMed });
    renumeraRociadores(eng);
    // Geometría intacta (solo cambió el tipo del accesorio):
    expect(JSON.stringify(r.pts)).toBe(ptsAntes);
    // El ROC-N se conserva (renumera reasigna 1..4 en orden):
    expect(r.accMed?.['accMed1']).toBe('rociadorMontante#2');
    expect(r.accesorioInicio).toBe('rociadorNF#1');
  });
});
