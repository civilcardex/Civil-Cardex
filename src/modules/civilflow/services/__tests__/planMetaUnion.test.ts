import { describe, it, expect } from 'vitest';

// H-05: la unión de metas conocidas es la corrección del daño destructivo — persistir solo
// los planos publicados borraba de cf_planos (y de localStorage) los metadatos de los cuyo
// PDF falló. Estas funciones son puras: mismo contrato que consume PlansContext.

import { filasDePlanos, unionMetas, upsertMetas, type PlanFallido } from '../planMetaUnion.ts';
import type { PlanMeta } from '../../lib/shared/projectTypes.ts';

const meta = (id: number, extra: Partial<PlanMeta> = {}): PlanMeta => ({
  id,
  name: `plano_${id}.pdf`,
  nivel: null,
  scale: 100,
  status: 'confirmed',
  ...extra,
});

const fallido = (id: number, motivo: PlanFallido['motivo'] = 'descarga'): PlanFallido => ({
  ...meta(id),
  motivo,
});

describe('upsertMetas: actualiza por id sin reordenar', () => {
  it('los entrantes nuevos se anexan y los existentes se refrescan en su lugar', () => {
    const prev = [meta(1, { name: 'viejo.pdf' }), meta(2)];
    const res = upsertMetas(prev, [meta(3), meta(1, { name: 'nuevo.pdf' })]);
    expect(res.map((m) => m.id)).toEqual([1, 2, 3]);
    expect(res.find((m) => m.id === 1)?.name).toBe('nuevo.pdf');
  });

  it('entrantes vacíos devuelven la misma lista', () => {
    const prev = [meta(1)];
    expect(upsertMetas(prev, [])).toBe(prev);
  });
});

describe('unionMetas: exitosos + fallidos + pendientes, nada se pierde', () => {
  it('un fallido sin PDF vivo permanece en la unión (antes se borraba de BD)', () => {
    const canonicos = [meta(1), meta(2), meta(3)];
    const vivos = [meta(1), meta(2)]; // el 3 falló y no se publicó
    const res = unionMetas(canonicos, vivos, [fallido(3)]);
    expect(res.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('el vivo es la fuente más fresca: pisa al canónico con los edits del usuario', () => {
    const res = unionMetas(
      [meta(1, { name: 'de_bd.pdf' })],
      [meta(1, { name: 'renombrado.pdf' })],
      [],
    );
    expect(res[0].name).toBe('renombrado.pdf');
  });

  it('vivos o fallidos sin posición canónica van al final en orden estable', () => {
    const res = unionMetas([meta(1)], [meta(9), meta(1)], [fallido(8)]);
    expect(res.map((m) => m.id)).toEqual([1, 9, 8]);
  });

  it('removePlan ya quitó la meta canónica: la unión tampoco la resurrecta', () => {
    const canonicos = [meta(1), meta(2)];
    const vivos = [meta(1)]; // el 2 fue ELIMINADO explícitamente
    const res = unionMetas(canonicos, vivos, []);
    expect(res.map((m) => m.id)).toEqual([1, 2]);
    // (la no-resurrección la garantiza removePlan sacándolo de canónicos, no la unión)
    const sinEl2 = unionMetas([meta(1)], [meta(1)], []);
    expect(sinEl2.map((m) => m.id)).toEqual([1]);
  });
});

describe('filasDePlanos: fallidos en su posición de la meta original', () => {
  it('intercala el fallido entre los vivos según el orden canónico', () => {
    const vivos = [
      { id: 1, name: 'a' },
      { id: 3, name: 'c' },
    ];
    const res = filasDePlanos(vivos, [fallido(2)], [1, 2, 3]);
    expect(res.map((f) => (f.clase === 'cargado' ? f.plan.id : f.meta.id))).toEqual([1, 2, 3]);
    expect(res[0].clase).toBe('cargado');
    expect(res[1].clase).toBe('fallido');
    expect(res[2].clase).toBe('cargado');
  });

  it('vivos nuevos (sin meta canónica) se anexan al final', () => {
    const res = filasDePlanos([{ id: 5, name: 'nuevo' }], [], [1]);
    expect(res).toHaveLength(1);
    expect(res[0]).toEqual({ clase: 'cargado', plan: { id: 5, name: 'nuevo' } });
  });

  it('sin orden canónico (lista vacía) no pierde filas', () => {
    const res = filasDePlanos([{ id: 1 }], [fallido(2)], []);
    expect(res.map((f) => f.clase)).toEqual(['cargado', 'fallido']);
  });

  it('un id vivo y fallido a la vez muestra el vivo (defensivo)', () => {
    const res = filasDePlanos([{ id: 1, name: 'vivo' }], [fallido(1)], [1]);
    expect(res).toHaveLength(1);
    expect(res[0].clase).toBe('cargado');
  });
});
