import { beforeEach, describe, expect, it } from 'vitest';
import {
  materialUpdateFields,
  resolveRciFloorMaterialPropagation,
  rciEstadoMatApplies,
} from '../floorMaterialUpdate.ts';
import { validateBeforeClose } from '../../closeValidation.ts';
import { R, makeAlertas, makeEngine, resetStorage } from '../../closeValidationTestHelpers.ts';

describe('resolveRciFloorMaterialPropagation: asimetría motor/documento', () => {
  beforeEach(() => resetStorage());

  const ramales = [
    { id: 'RRCI1', net: 'rci', tipo: 'ramal', material: 'Acero SCH 40' },
    // Misma id repetida (espejo entre pisos en la lista): el motor la excluye igual.
    { id: 'RRCI1', net: 'rci', tipo: 'ramal', material: 'Acero SCH 40' },
    { id: 'RRCI2', net: 'rci', tipo: 'ramal', material: 'Acero SCH 10' },
    // Ya tiene el material nuevo: entra al motor (cualquier material), sale del documento.
    { id: 'RRCI3', net: 'rci', tipo: 'ramal', material: 'CPVC' },
    { id: 'RAF1', net: 'af', tipo: 'ramal', material: 'PVC-PR' },
    { id: 'TRCI1', net: 'rci', tipo: 'tributario', material: 'Acero SCH 40' },
  ];

  it('motor excluye el actual; documento lo incluye cuando difiere', () => {
    const { engineIndices, docIndices } = resolveRciFloorMaterialPropagation(
      ramales,
      'RRCI1',
      'CPVC',
    );
    expect(engineIndices).toEqual([2, 3]);
    expect(docIndices).toEqual([0, 1, 2]);
  });

  it('material igual al nuevo queda fuera de docIndices; no-rci y tributario fuera de ambos', () => {
    const { engineIndices, docIndices } = resolveRciFloorMaterialPropagation(
      ramales,
      'RRCI1',
      'CPVC',
    );
    expect(docIndices).not.toContain(3);
    expect(engineIndices).not.toContain(4);
    expect(docIndices).not.toContain(4);
    expect(engineIndices).not.toContain(5);
    expect(docIndices).not.toContain(5);
  });

  it('si el actual ya tiene el material nuevo, docIndices lo omite', () => {
    const { docIndices } = resolveRciFloorMaterialPropagation(
      [{ id: 'RRCI1', net: 'rci', tipo: 'ramal', material: 'CPVC' }],
      'RRCI1',
      'CPVC',
    );
    expect(docIndices).toEqual([]);
  });

  it('sin identificador e identificador vacío entran por posición en motor y documento', () => {
    const filas = [
      { id: 'RRCI1', net: 'rci', tipo: 'ramal', material: 'CPVC' },
      { net: 'rci', tipo: 'ramal', material: 'Acero SCH 40' },
      { id: '', net: 'rci', tipo: 'ramal', material: 'Acero SCH 10' },
      { id: 'RAF1', net: 'af', tipo: 'ramal', material: 'PVC-PR' },
      { id: 'TRCI1', net: 'rci', tipo: 'tributario', material: 'Acero SCH 40' },
    ];
    const { engineIndices, docIndices } = resolveRciFloorMaterialPropagation(
      filas,
      'RRCI1',
      'CPVC',
    );
    expect(engineIndices).toEqual([1, 2]);
    expect(docIndices).toEqual([1, 2]);
  });

  it('una coincidencia de id no sustituye red+tipo en ese objeto', () => {
    const filas = [
      { id: 'RRCI1', net: 'rci', tipo: 'ramal', material: 'Acero SCH 40' },
      { id: 'RRCI2', net: 'rci', tipo: 'ramal', material: 'Acero SCH 40' },
      { id: 'RRCI2', net: 'af', tipo: 'ramal', material: 'PVC-PR' },
      { id: 'RRCI2', net: 'rci', tipo: 'tributario', material: 'Acero SCH 40' },
      { id: 'RRCI1', net: 'af', tipo: 'ramal', material: 'PVC-PR' },
    ];
    const { engineIndices, docIndices } = resolveRciFloorMaterialPropagation(
      filas,
      'RRCI1',
      'CPVC',
    );
    expect(engineIndices).toEqual([1]);
    expect(docIndices).toEqual([0, 1]);
  });

  it('repetir la selección: la segunda pasada documental no cambia nada (sin escritura innecesaria)', () => {
    const filas = [
      { id: 'RRCI1', net: 'rci', tipo: 'ramal', material: 'Acero SCH 40' },
      { net: 'rci', tipo: 'ramal', material: 'Acero SCH 40' },
      { id: 'RRCI3', net: 'rci', tipo: 'ramal', material: 'CPVC' },
    ];
    const aplicarDocumento = (): boolean => {
      const { docIndices } = resolveRciFloorMaterialPropagation(filas, 'RRCI1', 'CPVC');
      let cambio = false;
      for (const indice of docIndices) {
        const fila = filas[indice];
        if (!fila) continue;
        fila.material = 'CPVC';
        cambio = true;
      }
      return cambio;
    };
    expect(aplicarDocumento()).toBe(true);
    const trasPrimera = filas.map((r) => r.material);
    expect(aplicarDocumento()).toBe(false);
    expect(filas.map((r) => r.material)).toEqual(trasPrimera);
  });

  it('escenario H-02: tras propagar en el motor, el cierre no informa mezcla', () => {
    const actual = R({
      id: 'RRCI1',
      label: 'RRCI1',
      net: 'rci',
      tipo: 'ramal',
      diametro: '2"',
      material: 'CPVC',
    });
    const sinId = R({
      label: '',
      net: 'rci',
      tipo: 'ramal',
      diametro: '2"',
      material: 'Acero SCH 40',
    });
    delete (sinId as { id?: string }).id;
    const vacio = R({
      id: '',
      label: '',
      net: 'rci',
      tipo: 'ramal',
      diametro: '2"',
      material: 'Acero SCH 10',
    });
    // uc 5: la otra red no debe disparar el aviso de UC/UD antes del chequeo de material.
    const otraRed = R({
      id: 'RAF1',
      label: 'RAF1',
      net: 'af',
      tipo: 'ramal',
      diametro: '2"',
      material: 'PVC-PR',
      uc: 5,
    });
    const tributario = R({
      id: 'TRCI1',
      label: 'TRCI1',
      net: 'rci',
      tipo: 'tributario',
      diametro: '2"',
      material: 'Acero SCH 40',
    });
    const ramalesMotor = [actual, sinId, vacio, otraRed, tributario];
    const { engineIndices } = resolveRciFloorMaterialPropagation(ramalesMotor, 'RRCI1', 'CPVC');
    for (const indice of engineIndices) {
      const rm = ramalesMotor[indice];
      if (rm) rm.material = 'CPVC';
    }
    expect(sinId.material).toBe('CPVC');
    expect(vacio.material).toBe('CPVC');
    expect(otraRed.material).toBe('PVC-PR');
    expect(tributario.material).toBe('Acero SCH 40');
    const { alertas, onAlert } = makeAlertas();
    expect(validateBeforeClose(makeEngine(ramalesMotor), [], onAlert)).toBe(true);
    expect(alertas).toEqual([]);
    expect(alertas.some((a) => a.msg.includes('Materiales mezclados'))).toBe(false);
  });
});

describe('materialUpdateFields: reseteo de diámetro por material', () => {
  it('diámetro permitido en el material nuevo se conserva', () => {
    expect(materialUpdateFields({ diametro: '1/2"' }, 'Acero SCH 40', false)).toEqual({});
  });

  it('diámetro no permitido limpia diametro y accesorios espejados', () => {
    expect(materialUpdateFields({ diametro: '1/2"' }, 'PVC-S', false)).toEqual({
      diametro: '',
      diametroInicio: '',
      diametroFin: '',
    });
  });

  it('skipDiameterReset conserva aunque no esté permitido', () => {
    expect(materialUpdateFields({ diametro: '1/2"' }, 'PVC-S', true)).toEqual({});
  });

  it('sin diámetro actual no hay nada que limpiar', () => {
    expect(materialUpdateFields({ diametro: '' }, 'PVC-S', false)).toEqual({});
    expect(materialUpdateFields({}, 'PVC-S', false)).toEqual({});
  });
});

describe('rciEstadoMatApplies', () => {
  it('solo cuando existe la clave del plano en redes', () => {
    expect(rciEstadoMatApplies({ '10': { mat: 'CPVC' } }, '10')).toBe(true);
    expect(rciEstadoMatApplies({ '10': { mat: 'CPVC' } }, '20')).toBe(false);
    expect(rciEstadoMatApplies(null, '10')).toBe(false);
    expect(rciEstadoMatApplies(undefined, '10')).toBe(false);
  });
});
