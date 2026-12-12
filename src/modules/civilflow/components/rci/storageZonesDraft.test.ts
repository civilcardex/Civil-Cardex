/**
 * Extra (revisión 2026-12-11): validación y fusión del borrador de zonas de
 * almacenamiento RCI (Red Contra Incendio), puros. Ej: zona sin arrume → error que
 * nombra la zona; arrume de 9 m con techo de 3 m → altura inválida.
 */
import { describe, expect, it, vi } from 'vitest';
import { aplicarBorradorZonas, validarBorradorZonas } from './storageZonesDraft.ts';
import type { PisoRow, RciState, ZonaAlmacenamientoRci } from '../../lib/rci/types.ts';

/** Zona incompleta de fábrica (sin arrume/techo): el caso válido la completa vía `over`. */
const zona = (over: Partial<ZonaAlmacenamientoRci> = {}): ZonaAlmacenamientoRci =>
  ({
    id: 'z1',
    piso: '12',
    nombre: 'Zona A',
    tipo: 'Mercancía',
    ...over,
  }) as ZonaAlmacenamientoRci;

/** Piso 3 mínimo (planId '12') al que cuelgan las zonas; `over` pisa techo/alturas (m). */
const piso = (over: Partial<PisoRow> = {}): PisoRow =>
  ({ planId: '12', planta: '12', nombre: 'Piso 3', ...over }) as unknown as PisoRow;

describe('validarBorradorZonas', () => {
  it('una zona incompleta no se puede guardar y avisa con su nombre', () => {
    const r = validarBorradorZonas([zona()], [piso()]);
    expect(r.error).toContain('Zona A');
    expect(r.error).toContain('complete TODOS los campos');
  });

  it('arrume por encima del techo es altura inválida', () => {
    const r = validarBorradorZonas([zona({ arrume: '9' })], [piso({ htecho: '3' })]);
    expect(r.error).toContain('alturas inválidas');
    expect(r.arrumes).toEqual([9]);
  });

  it('borrador vacío es válido (sin error) y sin arrumes', () => {
    expect(validarBorradorZonas([], [piso()])).toEqual({ error: null, arrumes: [] });
  });
});

describe('aplicarBorradorZonas', () => {
  it('fusiona altas/ediciones, retira eliminadas y marca el piso inicializado', () => {
    const previa = { id: 'z0', piso: '12', nombre: 'Vieja' } as ZonaAlmacenamientoRci;
    const editada = zona({ id: 'z1', nombre: 'Nueva' });
    const estado = {
      pisos: { rows: [piso()] },
      clas: { zonasAlmacenamiento: [previa, zona({ id: 'z2', nombre: 'Borrada' })] },
    } as unknown as RciState;
    const editar = vi.fn((fn: (e: RciState) => RciState) => fn(estado));
    aplicarBorradorZonas({
      ctx: { editar } as never,
      pisoClave: '12',
      borrador: [editada],
      eliminadas: new Set(['z2']),
    });
    const aplicada = editar.mock.calls[0][0](estado) as unknown as {
      pisos: { rows: Array<{ zonasInicializadas?: boolean }> };
      clas: { zonasAlmacenamiento: ZonaAlmacenamientoRci[] };
    };
    const nombres = aplicada.clas.zonasAlmacenamiento.map((z) => z.nombre);
    expect(nombres).toEqual(['Vieja', 'Nueva']);
    expect(aplicada.pisos.rows[0].zonasInicializadas).toBe(true);
  });
});
