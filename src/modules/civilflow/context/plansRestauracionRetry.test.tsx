// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import {
  h,
  ctx,
  pdf,
  montarConFallo,
  esperar,
  bombear,
  descargasDiferidas,
  idsDe,
  bajadasDe,
  bajandoTerminó,
  prepararCaso,
  limpiarCaso,
} from './planRestoreFixtures.tsx';
// Import directo (no re-exportado del fixture): el binding re-exportado de un módulo
// mockeado llega undefined en el test; el directo sí es la misma instancia del mock.
import { downloadPlanPDF } from '../services/pdfStorageService.ts';
import { storePDF } from '../services/idbStorage.ts';

describe('PlansContext H-05: reintento de un plano fallido', () => {
  beforeEach(() => prepararCaso());

  afterEach(async () => limpiarCaso());

  it('reintento exitoso → descarga SOLO ese id, storePDF y publicación', async () => {
    await montarConFallo(6);
    const bajadas6 = () => vi.mocked(downloadPlanPDF).mock.calls.filter((c) => c[1] === 6).length;
    const antes = bajadas6();
    vi.mocked(downloadPlanPDF).mockImplementation(async (_p, _id, name) => pdf(name));

    ctx().reintentarPlano(6);
    await esperar(() => ctx().plans.length === 6);

    expect(bajadas6()).toBe(antes + 1);
    expect(h.idb.llamadasStore.some(([id]) => id === 6)).toBe(true);
    expect(ctx().planRestore.fallidos).toHaveLength(0);
    expect(
      ctx()
        .plans.map((p) => p.id)
        .sort(),
    ).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('sesión cambiada durante el reintento → NO escribe IndexedDB ni agrega a plans', async () => {
    await montarConFallo(6);
    vi.mocked(downloadPlanPDF).mockImplementation(async (_p, _id, name) => {
      h.session.uid = 'otro-usuario'; // logout/cambio de cuenta a mitad de la bajada
      return pdf(name);
    });

    ctx().reintentarPlano(6);
    await esperar(() => bajandoTerminó(6));

    expect(h.idb.llamadasStore.some(([id]) => id === 6)).toBe(false);
    expect(
      ctx()
        .plans.map((p) => p.id)
        .sort(),
    ).toEqual([1, 2, 3, 4, 5]);
    expect(ctx().planRestore.fallidos.map((f) => f.id)).toContain(6);
  });

  it('proyecto cambiado durante el reintento → respuesta tardía no escribe', async () => {
    await montarConFallo(6);
    vi.mocked(downloadPlanPDF).mockImplementation(async (_p, _id, name) => {
      h.storage.activo = 'proj-2'; // otra apertura cambió el proyecto activo
      return pdf(name);
    });

    ctx().reintentarPlano(6);
    await esperar(() => bajandoTerminó(6));

    expect(h.idb.llamadasStore.some(([id]) => id === 6)).toBe(false);
    expect(
      ctx()
        .plans.map((p) => p.id)
        .sort(),
    ).toEqual([1, 2, 3, 4, 5]);
  });

  it('doble clic en REINTENTAR → una sola descarga', async () => {
    await montarConFallo(6);
    let resolver: (() => void) | null = null;
    vi.mocked(downloadPlanPDF).mockImplementation(
      (_p, _id, name) =>
        new Promise<File>((res) => {
          resolver = () => res(pdf(name));
        }),
    );
    const antes = vi.mocked(downloadPlanPDF).mock.calls.filter((c) => c[1] === 6).length;

    ctx().reintentarPlano(6);
    ctx().reintentarPlano(6); // segundo clic mientras el primero está en vuelo
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(vi.mocked(downloadPlanPDF).mock.calls.filter((c) => c[1] === 6).length).toBe(antes + 1);

    resolver!();
    await esperar(() => ctx().plans.length === 6);
    expect(vi.mocked(downloadPlanPDF).mock.calls.filter((c) => c[1] === 6).length).toBe(antes + 1);
  });

  it('fallo de GUARDADO local (storePDF rechaza) → motivo "guardado" en el fallido', async () => {
    await montarConFallo(6);
    vi.mocked(downloadPlanPDF).mockImplementation(async (_p, _id, name) => pdf(name));
    vi.mocked(storePDF).mockImplementation(async (id) => {
      if (id === 6) throw new Error('idb roto');
    });

    ctx().reintentarPlano(6);
    await esperar(() =>
      ctx().planRestore.fallidos.some((f) => f.id === 6 && f.motivo === 'guardado'),
    );

    expect(
      ctx()
        .plans.map((p) => p.id)
        .sort(),
    ).toEqual([1, 2, 3, 4, 5]);
    const fal = ctx().planRestore.fallidos.find((f) => f.id === 6);
    expect(fal?.motivo).toBe('guardado');
  });

  it('plano retirado durante el REINTENTO → la respuesta tardía no se cachea ni resucita como fallido', async () => {
    await montarConFallo(6);
    const pendientes = descargasDiferidas();
    const antes = bajadasDe(6);

    ctx().reintentarPlano(6);
    await esperar(() => bajadasDe(6) === antes + 1 && ctx().planRestore.cargando.includes(6));

    ctx().removePlan(6);
    pendientes.get(6)!();
    await bombear();

    expect(idsDe(ctx().plans).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(h.idb.llamadasStore.some(([id]) => id === 6)).toBe(false);
    expect(ctx().planRestore.fallidos.map((f) => f.id)).not.toContain(6);
    expect(ctx().metaCanonica.map((m) => m.id)).toEqual([1, 2, 3, 4, 5]);
  });
});
