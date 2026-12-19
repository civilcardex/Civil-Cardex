// H-01: la escritura del espejo RCI desde el visor nunca descarta el resultado de
// guardar (local primero, servidor después) ni declara guardado lo que falló.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RciState } from '../../../../lib/rci/types.ts';

const { mockLoad, mockSave, mockEncolar, mockProyecto, mockEmit } = vi.hoisted(() => ({
  mockLoad: vi.fn(),
  mockSave: vi.fn(),
  mockEncolar: vi.fn(),
  mockProyecto: vi.fn(),
  mockEmit: vi.fn(),
}));

vi.mock('../../../../services/storageService.ts', () => ({
  loadFromStorage: mockLoad,
  saveToStorage: mockSave,
  getActiveProyectoId: mockProyecto,
}));
vi.mock('../../../../services/rciSaveQueue.ts', () => ({ encolarSaveRci: mockEncolar }));
vi.mock('../../../../utils/fixtureEvents.ts', () => ({ emitRciVivoSaved: mockEmit }));

import { guardarMaterialPisoRci } from '../rciMaterialMirror.ts';

/** Espejo mínimo con la red del plano '12'.
 *  Ej: espejoConRed() → { redes: { '12': { mat: 'PVC' } } }. */
const espejoConRed = (): RciState => ({ redes: { '12': { mat: 'PVC' } } }) as unknown as RciState;

describe('guardarMaterialPisoRci · confirmación de escrituras (H-01)', () => {
  beforeEach(() => {
    mockLoad.mockReset();
    mockSave.mockReset();
    mockEncolar.mockReset();
    mockProyecto.mockReset();
    mockEmit.mockReset();
    mockLoad.mockReturnValue(espejoConRed());
    mockSave.mockReturnValue(true);
    mockProyecto.mockReturnValue('p1');
    mockEncolar.mockResolvedValue(true);
  });

  it('sin espejo o sin fila para el plano no escribe nada', async () => {
    mockLoad.mockReturnValueOnce(null);
    expect(await guardarMaterialPisoRci('12', 'CPVC')).toBeNull();
    mockLoad.mockReturnValueOnce({ redes: { otro: {} } } as unknown as RciState);
    expect(await guardarMaterialPisoRci('12', 'CPVC')).toBeNull();
    expect(mockSave).not.toHaveBeenCalled();
    expect(mockEncolar).not.toHaveBeenCalled();
  });

  it('copia local rechazada: aviso, sin encolar al servidor', async () => {
    mockSave.mockReturnValue(false);
    const aviso = await guardarMaterialPisoRci('12', 'CPVC');
    expect(aviso).toContain('copia local');
    expect(mockEmit).not.toHaveBeenCalled();
    expect(mockEncolar).not.toHaveBeenCalled();
  });

  it('servidor sin confirmar: aviso y la edición local queda escrita', async () => {
    mockEncolar.mockResolvedValue(false);
    const aviso = await guardarMaterialPisoRci('12', 'CPVC');
    expect(aviso).toContain('no confirmó');
    expect(mockSave.mock.calls[0]?.[1]?.redes?.['12']?.mat).toBe('CPVC');
  });

  it('sin proyecto activo: aviso tras escribir la copia local', async () => {
    mockProyecto.mockReturnValue(null);
    const aviso = await guardarMaterialPisoRci('12', 'CPVC');
    expect(aviso).toContain('Sin proyecto activo');
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockEncolar).not.toHaveBeenCalled();
  });

  it('local y servidor confirmados: null, evento emitido y encolado con el estado', async () => {
    expect(await guardarMaterialPisoRci('12', 'CPVC')).toBeNull();
    expect(mockEmit).toHaveBeenCalledTimes(1);
    expect(mockEncolar).toHaveBeenCalledTimes(1);
    expect(mockEncolar.mock.calls[0]?.[0]).toBe('p1');
    expect(mockEncolar.mock.calls[0]?.[1]?.redes?.['12']?.mat).toBe('CPVC');
  });
});
