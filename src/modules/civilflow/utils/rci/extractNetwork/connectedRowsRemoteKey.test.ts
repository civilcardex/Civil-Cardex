// Contratos de resolverClaveRemota (stage 9.6 extraction from connectedRows.ts):
// proximity wins over the first name match, and each source has its fallback order.
import { describe, expect, it } from 'vitest';
import { resolverClaveRemota } from './connectedRowsRemoteKey.ts';

const punto = (x: number, y: number) => ({ x, y });
const base = {
  nombreRemoto: 'B',
  puntoRemoto: punto(0, 0),
  tolRemoto: 1,
  clavePorNombre: new Map([['B', { clave: 'REG-B', punto: punto(50, 50) }]]),
  nudos: [] as { letra: string; def?: boolean; nombre?: string; pos: number }[],
  splitPuntos: [] as { punto: { x: number; y: number }; key: string; nombre: string }[],
  puntoTroncoEn: () => null as { x: number; y: number } | null,
};

describe('resolverClaveRemota', () => {
  it('registro cercano al extremo remoto gana', () => {
    expect(resolverClaveRemota(base)).toBe('REG-B');
  });

  it('registro lejos: cae a la primera coincidencia por nombre (histórico)', () => {
    expect(resolverClaveRemota({ ...base, tolRemoto: 0.5 })).toBe('REG-B');
  });

  it('nudo definido cercano en el tronco gana sobre el registro lejano', () => {
    const r = resolverClaveRemota({
      ...base,
      tolRemoto: 1,
      clavePorNombre: new Map([['B', { clave: 'REG-B', punto: punto(50, 50) }]]),
      nudos: [{ letra: 'N-B', def: true, nombre: 'B', pos: 3 }],
      puntoTroncoEn: (pos) => (pos === 3 ? punto(0.5, 0) : null),
    });
    expect(r).toBe('N-B');
  });

  it('sin registro ni nudo: usa el contacto de split cercano', () => {
    const r = resolverClaveRemota({
      ...base,
      clavePorNombre: new Map(),
      splitPuntos: [
        { punto: punto(9, 9), key: 'SP-LEJOS', nombre: 'B' },
        { punto: punto(0.2, 0), key: 'SP-CERCA', nombre: 'B' },
      ],
    });
    expect(r).toBe('SP-CERCA');
  });

  it('sin nombre remoto no resuelve nada', () => {
    expect(resolverClaveRemota({ ...base, nombreRemoto: '' })).toBeUndefined();
  });
});
