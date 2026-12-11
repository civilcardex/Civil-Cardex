import { describe, it, expect } from 'vitest';

// Guardas de restauración extraídas de PlansContext (mismo comportamiento): un plano retirado
// o duplicado nunca vuelve a la lista por una descarga tardía, y las transiciones de
// cargando/fallido conservan las referencias cuando no hay cambio.

import {
  agregarLoteSiAusentes,
  agregarSiAusente,
  conCargando,
  conFallido,
  conOk,
  esArchivoPdf,
  faltantesDesdeMetas,
  metasDesdePlanes,
  pendientesTrasResueltos,
  planItemDeMeta,
  restauradosDesdeMetas,
  sinCargando,
  sinPlanDeRestauracion,
  type PlanRestoreState,
} from '../planSelection.ts';
import type { PlanMeta } from '../../lib/shared/projectTypes.ts';
import type { PlanFallido } from '../planMetaUnion.ts';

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

const archivo = (name: string) => new File(['%PDF-1.4'], name, { type: 'application/pdf' });

describe('metasDesdePlanes: quita el File y conserva la meta', () => {
  it('los planos vivos quedan como metas sin binario, en orden', () => {
    const res = metasDesdePlanes([
      { ...meta(1), file: archivo('a.pdf') },
      { ...meta(2), file: archivo('b.pdf') },
    ]);
    expect(res.map((m) => m.id)).toEqual([1, 2]);
    expect(res[0]).not.toHaveProperty('file');
    expect(res[1].name).toBe('plano_2.pdf');
  });

  it('las metas puras pasan intactas', () => {
    const res = metasDesdePlanes([meta(3)]);
    expect(res).toEqual([meta(3)]);
  });
});

describe('planItemDeMeta: meta + PDF → plano vivo', () => {
  it('por defecto el nombre es el de la meta y los factores vacíos quedan null', () => {
    const file = archivo('disco.pdf');
    const item = planItemDeMeta(meta(1, { name: 'meta.pdf', factorX: 0 }), file);
    expect(item).toMatchObject({ id: 1, name: 'meta.pdf', factorX: null, factorY: null });
    expect(item.file).toBe(file);
  });

  it('con nombre explícito manda ese (la restauración local usa file.name)', () => {
    const item = planItemDeMeta(meta(1, { name: 'meta.pdf' }), archivo('disco.pdf'), 'disco.pdf');
    expect(item.name).toBe('disco.pdf');
  });
});

describe('esArchivoPdf', () => {
  it('acepta por MIME y por extensión en cualquier caja', () => {
    expect(esArchivoPdf({ type: 'application/pdf', name: 'x' })).toBe(true);
    expect(esArchivoPdf({ type: '', name: 'PLANO.PDF' })).toBe(true);
    expect(esArchivoPdf({ type: 'image/png', name: 'foto.jpg' })).toBe(false);
    expect(esArchivoPdf({ type: '', name: undefined })).toBe(false);
  });
});

describe('transiciones de restauración', () => {
  const estado: PlanRestoreState = { cargando: [1], fallidos: [fallido(2)] };

  it('conCargando anexa y no duplica (misma referencia si ya estaba)', () => {
    expect(conCargando(estado, 1)).toBe(estado);
    expect(conCargando(estado, 3).cargando).toEqual([1, 3]);
  });

  it('conOk saca el id de cargando y de fallidos', () => {
    const res = conOk({ cargando: [2, 3], fallidos: [fallido(2), fallido(4)] }, 2);
    expect(res.cargando).toEqual([3]);
    expect(res.fallidos.map((f) => f.id)).toEqual([4]);
  });

  it('conFallido reemplaza al mismo id y anexa los nuevos, sacando de cargando', () => {
    const res = conFallido(
      { cargando: [2, 5], fallidos: [fallido(2), fallido(4)] },
      fallido(2, 'guardado'),
    );
    expect(res.cargando).toEqual([5]);
    expect(res.fallidos.map((f) => [f.id, f.motivo])).toEqual([
      [2, 'guardado'],
      [4, 'descarga'],
    ]);
    const nuevo = conFallido(estado, fallido(9));
    expect(nuevo.fallidos.map((f) => f.id)).toEqual([2, 9]);
  });

  it('sinCargando solo limpia en vuelo; sinPlanDeRestauracion limpia ambos', () => {
    expect(sinCargando(estado, 1)).toEqual({ cargando: [], fallidos: [fallido(2)] });
    expect(sinPlanDeRestauracion({ cargando: [2], fallidos: [fallido(2)] }, 2)).toEqual({
      cargando: [],
      fallidos: [],
    });
  });
});

describe('guardas de publicación (retirados / duplicados / carga tardía)', () => {
  it('agregarSiAusente no publica un retirado ni un duplicado (misma referencia)', () => {
    const prev = [{ id: 1 }];
    const retirados = new Set([3]);
    expect(agregarSiAusente(prev, { id: 3 }, retirados)).toBe(prev);
    expect(agregarSiAusente(prev, { id: 1 }, retirados)).toBe(prev);
    expect(agregarSiAusente(prev, { id: 2 }, retirados)).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('sin conjunto de retirados solo guarda el duplicado', () => {
    const prev = [{ id: 1 }];
    expect(agregarSiAusente(prev, { id: 1 })).toBe(prev);
    expect(agregarSiAusente(prev, { id: 2 })).toEqual([{ id: 1 }, { id: 2 }]);
  });

  it('agregarLoteSiAusentes salta duplicados del lote y de prev, en orden', () => {
    const res = agregarLoteSiAusentes([{ id: 1 }], [{ id: 1 }, { id: 2 }, { id: 2 }, { id: 3 }]);
    expect(res.map((p) => p.id)).toEqual([1, 2, 3]);
  });

  it('restauradosDesdeMetas conserva el orden y el nombre del archivo; faltantes lista los sin PDF', () => {
    const metas = [meta(1), meta(2), meta(3)];
    const archivos = [null, archivo('dos.pdf'), archivo('tres.pdf')];
    const res = restauradosDesdeMetas(metas, archivos);
    expect(res.map((p) => p.id)).toEqual([2, 3]);
    expect(res[0].name).toBe('dos.pdf');
    expect(faltantesDesdeMetas(metas, archivos)).toEqual([{ id: 1, m: meta(1) }]);
  });

  it('pendientesTrasResueltos compara ids como texto (número o cadena)', () => {
    const pendientes = [
      { id: 1, m: meta(1) },
      { id: '2', m: meta(2) },
    ];
    expect(pendientesTrasResueltos(pendientes, new Set(['2']))).toEqual([{ id: 1, m: meta(1) }]);
  });
});
