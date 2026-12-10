/** Round-trip de los flags de la ronda RCI en la cadena de BD: esMuro (guías/muros) y
 *  esRectFuego (rectángulo de fuego definido) deben sobrevivir mapper ida → fila → mapper
 *  vuelta — antes se perdían (sin columna ni campo en el mapper) y al recargar con caché
 *  fría los muros volvían grises. Ej: guideLineToRow→rowToGuideLine conserva esMuro. */
import { describe, it, expect } from 'vitest';
import {
  guideLineToRow,
  rowToGuideLine,
  areaToRow,
  rowToArea,
  ramalToRow,
  rowToRamal,
} from '../storage/planRowMappers.ts';
import type { PlanoGuideLine, PlanoArea, PlanoRamal } from '../../lib/PlanoEngine/PlanoState.ts';

const UID = 'user-1';
const PLANO = 12;

describe('round-trip BD de los flags RCI', () => {
  it('esMuro de la guía sobrevive ida y vuelta', () => {
    const guia: PlanoGuideLine = {
      id: 'GL1',
      net: 'rci',
      pts: [
        [0, 0],
        [100, 0],
      ],
      esMuro: true,
    };
    const row = guideLineToRow(PLANO, UID, guia);
    expect(row.es_muro).toBe(true);
    const deNuevo = rowToGuideLine(row as unknown as Record<string, unknown>);
    expect(deNuevo.esMuro).toBe(true);
    expect(deNuevo.id).toBe('GL1');
    expect(deNuevo.pts).toEqual([
      [0, 0],
      [100, 0],
    ]);
  });

  it('guía normal (sin esMuro) vuelve esMuro false — no contamina', () => {
    const guia: PlanoGuideLine = {
      id: 'GL2',
      net: 'af',
      pts: [
        [0, 0],
        [50, 0],
      ],
    };
    const deNuevo = rowToGuideLine(
      guideLineToRow(PLANO, UID, guia) as unknown as Record<string, unknown>,
    );
    expect(deNuevo.esMuro).toBe(false);
  });

  it('esRectFuego del área sobrevive ida y vuelta', () => {
    const area: PlanoArea = {
      id: 'AR1',
      pts: [
        [0, 0],
        [100, 0],
        [100, 80],
        [0, 80],
      ],
      color: 'rgba(0,220,229,0.12)',
      label: 'AREA1',
      labelX: 50,
      labelY: 40,
      labelAngle: 0,
      areaM2: 99.06,
      net: 'rci',
      esRectFuego: true,
    };
    const row = areaToRow(PLANO, UID, area);
    expect(row.es_rect_fuego).toBe(true);
    const deNuevo = rowToArea(row as unknown as Record<string, unknown>);
    expect(deNuevo.esRectFuego).toBe(true);
    expect(deNuevo.areaM2).toBeCloseTo(99.06);
  });

  it('área normal (sin esRectFuego) vuelve false — no contamina', () => {
    const area: PlanoArea = {
      id: 'AR2',
      pts: [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      color: '',
      label: 'AREA2',
      labelX: 5,
      labelY: 5,
      labelAngle: 0,
      areaM2: 1,
    };
    const deNuevo = rowToArea(areaToRow(PLANO, UID, area) as unknown as Record<string, unknown>);
    expect(deNuevo.esRectFuego).toBe(false);
  });

  /** La posición arrastrada de las etiquetas Inicio/Final debe sobrevivir el viaje a la base
   *  de datos; sin columna en el mapper el texto volvía al sitio automático al recargar. */
  it('extremosEtiquetas del ramal sobrevive ida y vuelta', () => {
    const ramal = {
      id: 'RRCI1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [200, 0],
      ],
      extremosEtiquetas: { ini: [5, 15], fin: [210, -8] },
    } as unknown as PlanoRamal;
    const fila = ramalToRow(PLANO, UID, ramal);
    expect(fila.extremos_etiquetas).toEqual({ ini: [5, 15], fin: [210, -8] });
    const deNuevo = rowToRamal(fila as unknown as Record<string, unknown>);
    expect(deNuevo.extremosEtiquetas).toEqual({ ini: [5, 15], fin: [210, -8] });
  });

  /** Círculos guía de radio S ocultos por ramal: viajan a la BD y vuelven; una fila vieja
   *  (sin columna) deja undefined = visibles, sin romper la carga. */
  it('circulosOcultos del ramal sobrevive ida y vuelta', () => {
    const ramal = {
      id: 'RRCI1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [200, 0],
      ],
      circulosOcultos: true,
    } as unknown as PlanoRamal;
    const fila = ramalToRow(PLANO, UID, ramal);
    expect(fila.circulos_ocultos).toBe(true);
    const deNuevo = rowToRamal(fila as unknown as Record<string, unknown>);
    expect(deNuevo.circulosOcultos).toBe(true);
  });

  it('fila vieja sin circulos_ocultos → undefined (apagados por defecto, no rompe)', () => {
    const deNuevo = rowToRamal({ client_id: 'RRCI1', net: 'rci', tipo: 'ramal' });
    expect(deNuevo.circulosOcultos).toBeUndefined();
  });

  it('ramal sin flag: se persiste oculto (apagado por defecto, no vuelve visible)', () => {
    const ramal = {
      id: 'RRCI1',
      net: 'rci',
      tipo: 'ramal',
      pts: [
        [0, 0],
        [200, 0],
      ],
    } as unknown as PlanoRamal;
    expect(ramalToRow(PLANO, UID, ramal).circulos_ocultos).toBe(true);
  });
});
