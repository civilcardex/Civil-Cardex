import { describe, it, expect } from 'vitest';
import { calcUCacumulado, descargaDeAparato } from '../componentHelpers.tsx';
import { APARATOS_DEF } from '../../constants';
import type { Tramo } from '../../context/tramosReducer.ts';
import type { ApsItem } from '../../context/ApparatusContext.tsx';

/**
 * Acumulados de UC (Unidades de Consumo): se indexan por clave de tramo (id + piso), no por id a
 * secas. Ej: RAF1 en piso 1 con 2 UC y RAF1 en piso 2 con 8 UC deben conservar cada uno su valor.
 */

const AP = APARATOS_DEF.filter((a) => a.id === 'lvm');

describe('calcUCacumulado · claves', () => {
  it('no pisa filas con el mismo id en pisos distintos', () => {
    const tramos = [
      { id: 'RAF1', _key: 'RAF1-P1', piso: 1, fixtures: { lvm: 4 } },
      { id: 'RAF1', _key: 'RAF1-P2', piso: 2, fixtures: { lvm: 16 } },
    ] as Tramo[];
    expect(calcUCacumulado(tramos, AP, 'uc_af')).toEqual({ 'RAF1-P1': 2, 'RAF1-P2': 8 });
  });

  it('mantiene las dependencias recibeDe guardadas por id (dato legado)', () => {
    const tramos = [
      { id: 'A', piso: 1, fixtures: { lvm: 2 }, recibeDe: [] },
      { id: 'B', piso: 1, fixtures: { lvm: 2 }, recibeDe: ['A'] },
    ] as Tramo[];
    expect(calcUCacumulado(tramos, AP, 'uc_af')).toEqual({ A: 1, B: 2 });
  });
});

describe('descargaDeAparato · ctrl → columna Hunter', () => {
  const aps = (ctrl: string) => [{ id: 'x', ctrl }] as unknown as ApsItem[];

  it('tanque, válvula de descarga (con o sin tilde) y el resto sin dato', () => {
    expect(descargaDeAparato('x', aps('Tanque'))).toBe('tanque');
    expect(descargaDeAparato('x', aps('Válvula de mezclado'))).toBeUndefined();
    expect(descargaDeAparato('x', aps('Valvula de descarga'))).toBe('valvula');
    expect(descargaDeAparato('x', aps('Válvula flush'))).toBe('valvula');
    expect(descargaDeAparato('x', aps('Llave'))).toBeUndefined();
    expect(descargaDeAparato('x', aps('Grifería'))).toBeUndefined();
  });

  it('sin el aparato en aps usa el ctrl por defecto del catálogo', () => {
    expect(descargaDeAparato('san', [])).toBe('tanque');
    expect(descargaDeAparato('lvm', [])).toBeUndefined();
    expect(descargaDeAparato('duc', [])).toBeUndefined();
  });
});
