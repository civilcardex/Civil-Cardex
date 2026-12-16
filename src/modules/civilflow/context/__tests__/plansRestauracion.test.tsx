// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import {
  h,
  ctx,
  pdf,
  metas,
  montar,
  montarConMetas,
  montarConFallo,
  esperar,
  bombear,
  descargasDiferidas,
  idsDe,
  bajadasDe,
  prepararCaso,
  limpiarCaso,
} from '../planRestoreFixtures.tsx';
// Import directo (no re-exportado del fixture): el binding re-exportado de un módulo
// mockeado llega undefined en el test; el directo sí es la misma instancia del mock.
import { downloadPlanPDF } from '../../services/pdfStorageService.ts';
import { saveProyectoPlansMeta } from '../../services/projectDataService.ts';
import { leerProyectoUnaVez } from '../../services/projectOpen.ts';
import { PLANS_META_KEY } from '../../constants/storage-keys.ts';

describe('PlansContext H-05: restauración con fallidos visibles y guardado por unión', () => {
  beforeEach(() => prepararCaso());

  afterEach(async () => limpiarCaso());

  it('6 metas en BD + 1 descarga rechazada → 5 vivos, el 6º visible como fallido y LOS 6 metas en cada guardado', async () => {
    await montarConFallo(6);

    expect(
      ctx()
        .plans.map((p) => p.id)
        .sort(),
    ).toEqual([1, 2, 3, 4, 5]);
    expect(ctx().metaCanonica.map((m) => m.id)).toEqual([1, 2, 3, 4, 5, 6]);
    const fal = ctx().planRestore.fallidos[0];
    expect(fal.id).toBe(6);
    expect(fal.motivo).toBe('descarga');
    expect(fal.name).toBe('plano_6.pdf');

    // Guardado local (persistMeta): la ÚLTIMA escritura de plans_meta lleva los 6 ids.
    const escriturasMeta = h.storage.escrituras.filter((e) => e.key === PLANS_META_KEY);
    expect(escriturasMeta.length).toBeGreaterThan(0);
    expect(escriturasMeta[escriturasMeta.length - 1].ids).toEqual([1, 2, 3, 4, 5, 6]);

    // Guardado nube (debounce 1200 ms): LOS 6 metas → el guard de save_planos_meta no borra nada.
    await act(async () => {
      vi.advanceTimersByTime(1300);
      await Promise.resolve();
    });
    expect(saveProyectoPlansMeta).toHaveBeenCalled();
    const ultima = vi.mocked(saveProyectoPlansMeta).mock.calls.at(-1)!;
    expect(ultima[0]).toBe('proj-1');
    expect(ultima[1].map((m) => m.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('restauración local con PDF que no llega → entra a fallidos visible y la unión conserva los 3', async () => {
    h.storage.meta = metas(3);
    h.idb.archivos.set(1, pdf('plano_1.pdf'));
    h.idb.archivos.set(2, pdf('plano_2.pdf'));
    // el 3 no está en IndexedDB y el poller (sleep simulado) lo agota → fallido

    await montar();
    await esperar(() => ctx().planRestore.fallidos.length === 1);

    expect(
      ctx()
        .plans.map((p) => p.id)
        .sort(),
    ).toEqual([1, 2]);
    const fal = ctx().planRestore.fallidos[0];
    expect(fal.id).toBe(3);
    expect(fal.motivo).toBe('descarga');
    expect(ctx().metaCanonica.map((m) => m.id)).toEqual([1, 2, 3]);
    // La nube NO se consulta (había planos locales): la visibilidad no depende de ella.
    expect(leerProyectoUnaVez).not.toHaveBeenCalled();

    const escriturasMeta = h.storage.escrituras.filter((e) => e.key === PLANS_META_KEY);
    expect(escriturasMeta[escriturasMeta.length - 1].ids).toEqual([1, 2, 3]);

    await act(async () => {
      vi.advanceTimersByTime(1300);
      await Promise.resolve();
    });
    const ultima = vi.mocked(saveProyectoPlansMeta).mock.calls.at(-1)!;
    expect(ultima[1].map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('plano ELEGIDO (3) baja y se publica SOLO antes de la cola; respuestas fuera de orden se anexan al llegar', async () => {
    const pendientes = descargasDiferidas();
    localStorage.setItem('civilflow_visor_activePlanId', '3'); // el visor tenía elegido el 3
    await montarConMetas(3);

    // El elegido baja primero y en solitario: la cola de dos aún no arrancó.
    await esperar(() => bajadasDe(3) === 1);
    expect(bajadasDe(1)).toBe(0);
    expect(bajadasDe(2)).toBe(0);
    expect(ctx().planRestore.cargando).toEqual([3]);

    pendientes.get(3)!();
    await esperar(
      () => idsDe(ctx().plans).length === 1 && bajadasDe(1) === 1 && bajadasDe(2) === 1,
    );
    expect(idsDe(ctx().plans)).toEqual([3]); // publicado antes de que llegue el resto

    // Fuera de orden: la 2 termina antes que la lenta 1 y se anexa sin esperar a la 1.
    pendientes.get(2)!();
    await esperar(() => idsDe(ctx().plans).length === 2);
    expect(idsDe(ctx().plans)).toEqual([3, 2]);
    expect(ctx().planRestore.cargando).toEqual([1]);
    expect(ctx().cloudRestoreDone).toBe(false);

    pendientes.get(1)!();
    await esperar(() => ctx().plans.length === 3 && ctx().cloudRestoreDone);
    expect(idsDe(ctx().plans)).toEqual([3, 2, 1]);
    expect(ctx().planRestore).toEqual({ cargando: [], fallidos: [] });
  });

  it('plano retirado DURANTE su descarga (restauración inicial) → no se cachea, no se publica, no queda fallido y la cola sigue', async () => {
    const pendientes = descargasDiferidas();
    await montarConMetas(2);
    await esperar(() => bajadasDe(1) === 1);

    ctx().removePlan(1); // el usuario lo quita mientras el PDF aún baja
    pendientes.get(1)!();

    // La cola avanza al siguiente plano aunque el primero haya sido retirado en vuelo.
    await esperar(() => bajadasDe(2) === 1);
    expect(idsDe(ctx().plans)).not.toContain(1);
    expect(h.idb.llamadasStore.some(([id]) => id === 1)).toBe(false);
    expect(ctx().planRestore.fallidos.map((f) => f.id)).not.toContain(1);
    expect(ctx().planRestore.cargando).not.toContain(1);
    expect(ctx().metaCanonica.map((m) => m.id)).toEqual([2]);

    pendientes.get(2)!();
    await esperar(() => ctx().plans.length === 1 && ctx().cloudRestoreDone);
    expect(idsDe(ctx().plans)).toEqual([2]);
  });

  it('el PRIMER plano rechaza la descarga → fallido visible con su meta y el resto se publica igual', async () => {
    vi.mocked(downloadPlanPDF).mockImplementation(async (_p, id, name) => {
      if (id === 1) throw new Error('pdf caído');
      return pdf(name);
    });
    await montarConMetas(3);
    await esperar(
      () =>
        ctx().plans.length === 2 &&
        ctx().planRestore.fallidos.length === 1 &&
        ctx().cloudRestoreDone,
    );

    expect(idsDe(ctx().plans).sort()).toEqual([2, 3]);
    const fal = ctx().planRestore.fallidos[0];
    expect(fal.id).toBe(1);
    expect(fal.motivo).toBe('descarga');
    expect(fal.name).toBe('plano_1.pdf');
    expect(h.idb.llamadasStore.some(([id]) => id === 1)).toBe(false);
    expect(ctx().metaCanonica.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('un PDF que llega null en la cola → ese plano queda fallido y los demás se publican', async () => {
    vi.mocked(downloadPlanPDF).mockImplementation(async (_p, id, name) =>
      id === 2 ? null : pdf(name),
    );
    await montarConMetas(3);
    await esperar(
      () =>
        ctx().plans.length === 2 &&
        ctx().planRestore.fallidos.length === 1 &&
        ctx().cloudRestoreDone,
    );

    expect(idsDe(ctx().plans).sort()).toEqual([1, 3]);
    expect(ctx().planRestore.fallidos.map((f) => f.id)).toEqual([2]);
    expect(ctx().planRestore.fallidos[0].motivo).toBe('descarga');
    expect(ctx().metaCanonica.map((m) => m.id)).toEqual([1, 2, 3]);
  });

  it('proyecto cambiado DURANTE la descarga inicial → la respuesta tardía no se cachea ni se publica', async () => {
    const pendientes = descargasDiferidas();
    await montarConMetas(2);
    await esperar(() => bajadasDe(1) === 1);

    h.storage.activo = 'proj-2'; // otra apertura cambió el proyecto activo a mitad de la bajada
    pendientes.get(1)!();
    await esperar(() => bajadasDe(2) === 1);
    pendientes.get(2)!();
    await esperar(() => ctx().cloudRestoreDone);

    expect(h.idb.llamadasStore).toHaveLength(0); // nada de la apertura anterior repuebla la caché
    expect(ctx().plans).toEqual([]); // ni se publica lo bajado para el proyecto anterior
    expect(
      ctx()
        .planRestore.fallidos.map((f) => f.id)
        .sort(),
    ).toEqual([1, 2]);
    expect(ctx().planRestore.cargando).toEqual([]);
  });

  it('resetPlans durante la descarga de A → la respuesta tardía no contamina a B (ni en la ventana reset→activar B)', async () => {
    const pendientes = descargasDiferidas();
    await montarConMetas(2);
    await esperar(() => bajadasDe(1) === 1);
    const escriturasAntesReset = h.storage.escrituras.length;

    // useProyectoPorUrl: resetPlans() primero, setActiveProyectoId(B) después — entre ambos
    // el activo sigue siendo proj-1, así que solo la generación puede frenar la publicación.
    await act(async () => {
      ctx().resetPlans();
    });
    expect(h.storage.activo).toBe('proj-1');
    pendientes.get(1)!();
    await bombear(60);

    expect(ctx().plans).toEqual([]);
    expect(ctx().planRestore.fallidos).toEqual([]);
    expect(ctx().planRestore.cargando).toEqual([]);
    expect(ctx().metaCanonica).toEqual([]);
    expect(h.idb.llamadasStore).toHaveLength(0);

    // Ya con B activo: la cola huérfana ni siquiera descarga el plano 2 de A, y nada de A
    // aparece en publicados/fallidos ni se escribe local ni nube para B.
    h.storage.activo = 'proj-2';
    await bombear(60);
    expect(bajadasDe(2)).toBe(0);
    expect(ctx().plans).toEqual([]);
    expect(ctx().planRestore.fallidos).toEqual([]);
    expect(ctx().metaCanonica).toEqual([]);
    expect(ctx().planRestore.cargando).toEqual([]);

    const posteriores = h.storage.escrituras.slice(escriturasAntesReset);
    expect(posteriores.every((e) => e.ids.every((id) => id !== 1 && id !== 2))).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(1300);
      await Promise.resolve();
    });
    const llamadasB = vi.mocked(saveProyectoPlansMeta).mock.calls.filter((c) => c[0] === 'proj-2');
    expect(llamadasB.every((c) => c[1].every((m) => m.id !== 1 && m.id !== 2))).toBe(true);
  });

  it('removePlan de un fallido lo quita de la unión y de fallidos (borrado explícito)', async () => {
    await montarConFallo(6);
    ctx().removePlan(6);
    await esperar(() => ctx().planRestore.fallidos.length === 0 && ctx().metaCanonica.length === 5);

    expect(ctx().metaCanonica.map((m) => m.id)).toEqual([1, 2, 3, 4, 5]);
    await act(async () => {
      vi.advanceTimersByTime(1300);
      await Promise.resolve();
    });
    const ultima = vi.mocked(saveProyectoPlansMeta).mock.calls.at(-1)!;
    expect(ultima[1].map((m) => m.id)).toEqual([1, 2, 3, 4, 5]);
  });
});
