// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { EV_TRAZOS_SAVED, emitTrazosSaved, trazosDe, trazosSavedDe } from '../fixtureEvents.ts';

/** Escucha el próximo EV_TRAZOS_SAVED y devuelve su detalle leído. */
function proximo(detalle?: {
  proyectoId: string;
  planoId: number;
}): ReturnType<typeof trazosSavedDe> {
  let evento: Event | null = null;
  const h = (e: Event) => {
    evento = e;
  };
  window.addEventListener(EV_TRAZOS_SAVED, h);
  emitTrazosSaved(detalle);
  window.removeEventListener(EV_TRAZOS_SAVED, h);
  return trazosSavedDe(evento!);
}

describe('EV_TRAZOS_SAVED con identidad de proyecto y plano (ronda 4B)', () => {
  it('con identidad devuelve proyecto y plano', () => {
    expect(proximo({ proyectoId: 'p1', planoId: 7 })).toEqual({ proyectoId: 'p1', planoId: 7 });
  });

  it('sin detalle (emisor antiguo) devuelve null: el consumidor invalida amplio', () => {
    expect(proximo(undefined)).toBeNull();
  });

  it('trazosDe normaliza y descarta identidades incompletas', () => {
    expect(trazosDe('p1', '7')).toEqual({ proyectoId: 'p1', planoId: 7 });
    expect(trazosDe(42, 3)).toEqual({ proyectoId: '42', planoId: 3 });
    expect(trazosDe(null, 3)).toBeUndefined();
    expect(trazosDe('', 3)).toBeUndefined();
    expect(trazosDe('p1', 'roto')).toBeUndefined();
  });

  it('un detalle incompleto no se toma como identidad válida', () => {
    // Emisor defectuoso: planoId ausente.
    expect(proximo({ proyectoId: 'p1' } as never)).toBeNull();
    expect(proximo({ proyectoId: '', planoId: 3 })).toBeNull();
    expect(proximo({ proyectoId: 'p1', planoId: Number.NaN })).toBeNull();
  });
});
