import { vi, expect } from 'vitest';
import { act, useEffect } from 'react';
import { renderEnJsdom, type RenderResult } from '../../../test/render.tsx';

/* H-05: los planos cuya descarga falla quedaban INVISIBLES (fuera de plans y de fallidos) y la
   restauración parcial BORRABA sus metadatos de BD (save_planos_meta recibe la lista parcial).
   Aquí se prueba el arreglo: fallidos VISIBLES con meta completa + guardado por UNIÓN de metas
   (nada se borra) + reintento con guards de sesión/proyecto tras cada await. */
// La preparación (mocks de módulo ANTES del primer import que los consume, promesas
// controladas nuevas por caso y montaje) vive aquí; los escenarios quedan en
// plansRestauracion.test.tsx (cola inicial) y plansRestauracionRetry.test.tsx (reintentos).

const hEstado = vi.hoisted(() => {
  const estado = {
    storage: {
      activo: 'proj-1' as string | null,
      meta: [] as unknown[],
      escrituras: [] as { key: string; ids: number[] }[],
      borradas: [] as string[],
    },
    session: { uid: 'u1' as string | null },
    idb: { archivos: new Map<number, File>(), llamadasStore: [] as [number, File][] },
    supabase: { auth: { getSession: vi.fn() } },
  };
  (globalThis as { __plansRestoreH?: typeof estado }).__plansRestoreH = estado;
  return estado;
});

// Vitest no permite exportar la variable hoisted directamente; el alias público lee el
// mismo objeto desde globalThis (identidad compartida con los mocks de este archivo).
export const h = (globalThis as { __plansRestoreH?: typeof hEstado }).__plansRestoreH ?? hEstado;

vi.mock('../services/storageService.ts', () => ({
  loadFromStorage: (key: string, fallback: unknown) =>
    key === 'plans_meta' ? hEstado.storage.meta : fallback,
  saveToStorage: (key: string, valor: { id: number }[]) => {
    hEstado.storage.escrituras.push({ key, ids: valor.map((m) => m.id) });
    return true;
  },
  removeFromStorage: (key: string) => {
    hEstado.storage.borradas.push(key);
  },
  getActiveProyectoId: () => hEstado.storage.activo,
}));

vi.mock('../services/idbStorage.ts', () => ({
  storePDF: vi.fn(async (id: number, file: File) => {
    hEstado.idb.llamadasStore.push([id, file]);
    hEstado.idb.archivos.set(id, file);
  }),
  loadPDF: vi.fn(async (id: number) => hEstado.idb.archivos.get(id) ?? null),
  deletePDF: vi.fn(async () => true),
}));

vi.mock('../services/pdfStorageService.ts', () => ({
  uploadPlanPDF: vi.fn(async () => undefined),
  deletePlanPDF: vi.fn(async () => true),
  deletePlanMeta: vi.fn(async () => true),
  downloadPlanPDF: vi.fn(async () => null),
}));

vi.mock('../services/projectDataService.ts', () => ({
  saveProyectoPlansMeta: vi.fn(async () => true),
}));

vi.mock('../services/projectOpen.ts', () => ({
  leerProyectoUnaVez: vi.fn(async () => ({ estado: 'vacio', data: null, error: null })),
}));

vi.mock('../components/shared/sequentialLoad.ts', () => ({
  sleep: vi.fn(async () => undefined),
}));

vi.mock('../../../lib/supabase', () => ({ supabase: hEstado.supabase }));

import { PlansProvider, usePlans } from './PlansContext.tsx';
import { downloadPlanPDF } from '../services/pdfStorageService.ts';
import { saveProyectoPlansMeta } from '../services/projectDataService.ts';
import { leerProyectoUnaVez } from '../services/projectOpen.ts';
import { storePDF } from '../services/idbStorage.ts';
import { PLANS_META_KEY } from '../constants/storage-keys.ts';

export { downloadPlanPDF, saveProyectoPlansMeta, leerProyectoUnaVez, storePDF, PLANS_META_KEY };

export type Ctx = ReturnType<typeof usePlans>;

let ctxActual: Ctx | null = null;
let montado: RenderResult | null = null;

function Probe() {
  const value = usePlans();
  // La captura va en efecto (no en el cuerpo): asignar en render es un side effect que el
  // guard de react-hooks rechaza, y en tests el efecto corre dentro de cada act().
  useEffect(() => {
    ctxActual = value;
  });
  return null;
}

export const ctx = () => {
  expect(ctxActual).not.toBeNull();
  return ctxActual!;
};

export const pdf = (name: string) =>
  new File(['%PDF-1.4 prueba'], name, { type: 'application/pdf' });

export const metas = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: i + 1,
    name: `plano_${i + 1}.pdf`,
    nivel: null,
    scale: 100,
    status: 'confirmed',
    origen: null,
    factorX: null,
    factorY: null,
    calGlobal: null,
    definedScale: null,
  }));

const sesion = (uid: string | null) => ({
  data: { session: uid ? { user: { id: uid } } : null },
  error: null,
});

/** Bombea microtareas dentro de act hasta que el predicado se cumple (o agota). */
export async function esperar(pred: () => boolean): Promise<void> {
  for (let i = 0; i < 600 && !pred(); i++) {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  }
  expect(pred()).toBe(true);
}

export async function montar(): Promise<void> {
  ctxActual = null;
  montado = await renderEnJsdom(
    <PlansProvider>
      <Probe />
    </PlansProvider>,
  );
}

/** Descargas diferidas por id: cada una queda en vuelo hasta que el test la resuelve. */
export function descargasDiferidas() {
  const pendientes = new Map<number, () => void>();
  vi.mocked(downloadPlanPDF).mockImplementation(
    (_p, id, name) =>
      new Promise<File | null>((res) => {
        pendientes.set(id, () => res(pdf(name)));
      }),
  );
  return pendientes;
}

/** Escenario nube con N metas y las descargas ya configuradas por el test. */
export async function montarConMetas(n: number): Promise<void> {
  vi.mocked(leerProyectoUnaVez).mockResolvedValue({
    estado: 'datos',
    data: { plans_meta: metas(n) },
    error: null,
  } as unknown as Awaited<ReturnType<typeof leerProyectoUnaVez>>);
  await montar();
}

/** Bombea microtareas sin condición: para aserciones de «no pasó nada» tras resolver. */
export async function bombear(n = 40): Promise<void> {
  await act(async () => {
    for (let i = 0; i < n; i++) await Promise.resolve();
  });
}

export const idsDe = (lista: { id: number }[]) => lista.map((p) => p.id);
export const bajadasDe = (id: number) =>
  vi.mocked(downloadPlanPDF).mock.calls.filter((c) => c[1] === id).length;

/** Escenario base: 6 metas en BD, el PDF 6 rechaza la descarga → 5 vivos + 1 fallido visible. */
export async function montarConFallo(n = 6): Promise<void> {
  vi.mocked(leerProyectoUnaVez).mockResolvedValue({
    estado: 'datos',
    data: { plans_meta: metas(n) },
    error: null,
  } as unknown as Awaited<ReturnType<typeof leerProyectoUnaVez>>);
  vi.mocked(downloadPlanPDF).mockImplementation(async (_p, id, name) => {
    if (id === n) throw new Error('pdf caído');
    return pdf(name);
  });
  await montar();
  await esperar(() => ctx().plans.length === n - 1 && ctx().planRestore.fallidos.length === 1);
}

/** Espera a que la bajada del id en vuelo termine (cargando vuelve a vaciarse). */
export function bajandoTerminó(id: number): boolean {
  return ctxActual !== null && !ctxActual.planRestore.cargando.includes(id);
}

/** Arranque común de cada caso: limpia storage/IndexedDB simulados, sesión y mocks, y
 *  activa los temporizadores falsos (antes el `beforeEach` del describe original). */
export function prepararCaso(): void {
  localStorage.clear();
  hEstado.storage.activo = 'proj-1';
  hEstado.storage.meta = [];
  hEstado.storage.escrituras.length = 0;
  hEstado.storage.borradas.length = 0;
  hEstado.idb.archivos.clear();
  hEstado.idb.llamadasStore.length = 0;
  hEstado.session.uid = 'u1';
  vi.mocked(hEstado.supabase.auth.getSession).mockImplementation(async () =>
    sesion(hEstado.session.uid),
  );
  vi.mocked(leerProyectoUnaVez).mockReset();
  vi.mocked(leerProyectoUnaVez).mockResolvedValue({ estado: 'vacio', data: null, error: null });
  vi.mocked(downloadPlanPDF).mockReset();
  vi.mocked(downloadPlanPDF).mockResolvedValue(null);
  vi.mocked(saveProyectoPlansMeta).mockReset();
  vi.mocked(saveProyectoPlansMeta).mockResolvedValue(true);
  vi.mocked(storePDF).mockReset();
  vi.mocked(storePDF).mockImplementation(async (id: number, file: File) => {
    hEstado.idb.llamadasStore.push([id, file]);
    hEstado.idb.archivos.set(id, file);
  });
  vi.useFakeTimers();
}

/** Cierre común de cada caso: desmonta el proveedor y restaura los temporizadores reales. */
export async function limpiarCaso(): Promise<void> {
  if (montado) await montado.unmount();
  montado = null;
  vi.useRealTimers();
}
