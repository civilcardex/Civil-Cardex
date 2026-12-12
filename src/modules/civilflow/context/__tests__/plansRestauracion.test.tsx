// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, useEffect } from 'react';
import { renderEnJsdom, type RenderResult } from '../../../../test/render.tsx';

/* H-05: los planos cuya descarga falla quedaban INVISIBLES (fuera de plans y de fallidos) y la
   restauración parcial BORRABA sus metadatos de BD (save_planos_meta recibe la lista parcial).
   Aquí se prueba el arreglo: fallidos VISIBLES con meta completa + guardado por UNIÓN de metas
   (nada se borra) + reintento con guards de sesión/proyecto tras cada await. */

const h = vi.hoisted(() => {
  return {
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
});

vi.mock('../../services/storageService.ts', () => ({
  loadFromStorage: (key: string, fallback: unknown) =>
    key === 'plans_meta' ? h.storage.meta : fallback,
  saveToStorage: (key: string, valor: { id: number }[]) => {
    h.storage.escrituras.push({ key, ids: valor.map((m) => m.id) });
    return true;
  },
  removeFromStorage: (key: string) => {
    h.storage.borradas.push(key);
  },
  getActiveProyectoId: () => h.storage.activo,
}));

vi.mock('../../services/idbStorage.ts', () => ({
  storePDF: vi.fn(async (id: number, file: File) => {
    h.idb.llamadasStore.push([id, file]);
    h.idb.archivos.set(id, file);
  }),
  loadPDF: vi.fn(async (id: number) => h.idb.archivos.get(id) ?? null),
  deletePDF: vi.fn(async () => true),
}));

vi.mock('../../services/pdfStorageService.ts', () => ({
  uploadPlanPDF: vi.fn(async () => undefined),
  deletePlanPDF: vi.fn(async () => true),
  deletePlanMeta: vi.fn(async () => true),
  downloadPlanPDF: vi.fn(async () => null),
}));

vi.mock('../../services/projectDataService.ts', () => ({
  saveProyectoPlansMeta: vi.fn(async () => true),
}));

vi.mock('../../services/projectOpen.ts', () => ({
  leerProyectoUnaVez: vi.fn(async () => ({ estado: 'vacio', data: null, error: null })),
}));

vi.mock('../../components/shared/sequentialLoad.ts', () => ({
  sleep: vi.fn(async () => undefined),
}));

vi.mock('../../../lib/supabase', () => ({ supabase: h.supabase }));

import { PlansProvider, usePlans } from '../PlansContext.tsx';
import { downloadPlanPDF } from '../../services/pdfStorageService.ts';
import { saveProyectoPlansMeta } from '../../services/projectDataService.ts';
import { leerProyectoUnaVez } from '../../services/projectOpen.ts';
import { storePDF } from '../../services/idbStorage.ts';
import { PLANS_META_KEY } from '../../constants/storage-keys.ts';

type Ctx = ReturnType<typeof usePlans>;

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

const ctx = () => {
  expect(ctxActual).not.toBeNull();
  return ctxActual!;
};

const pdf = (name: string) => new File(['%PDF-1.4 prueba'], name, { type: 'application/pdf' });

const metas = (n: number) =>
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
async function esperar(pred: () => boolean): Promise<void> {
  for (let i = 0; i < 600 && !pred(); i++) {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  }
  expect(pred()).toBe(true);
}

async function montar(): Promise<void> {
  ctxActual = null;
  montado = await renderEnJsdom(
    <PlansProvider>
      <Probe />
    </PlansProvider>,
  );
}

/** Descargas diferidas por id: cada una queda en vuelo hasta que el test la resuelve. */
function descargasDiferidas() {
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
async function montarConMetas(n: number): Promise<void> {
  vi.mocked(leerProyectoUnaVez).mockResolvedValue({
    estado: 'datos',
    data: { plans_meta: metas(n) },
    error: null,
  } as unknown as Awaited<ReturnType<typeof leerProyectoUnaVez>>);
  await montar();
}

/** Bombea microtareas sin condición: para aserciones de «no pasó nada» tras resolver. */
async function bombear(n = 40): Promise<void> {
  await act(async () => {
    for (let i = 0; i < n; i++) await Promise.resolve();
  });
}

const idsDe = (lista: { id: number }[]) => lista.map((p) => p.id);
const bajadasDe = (id: number) =>
  vi.mocked(downloadPlanPDF).mock.calls.filter((c) => c[1] === id).length;

/** Escenario base: 6 metas en BD, el PDF 6 rechaza la descarga → 5 vivos + 1 fallido visible. */
async function montarConFallo(n = 6): Promise<void> {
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

describe('PlansContext H-05: restauración con fallidos visibles y guardado por unión', () => {
  beforeEach(() => {
    localStorage.clear();
    h.storage.activo = 'proj-1';
    h.storage.meta = [];
    h.storage.escrituras.length = 0;
    h.storage.borradas.length = 0;
    h.idb.archivos.clear();
    h.idb.llamadasStore.length = 0;
    h.session.uid = 'u1';
    vi.mocked(h.supabase.auth.getSession).mockImplementation(async () => sesion(h.session.uid));
    vi.mocked(leerProyectoUnaVez).mockReset();
    vi.mocked(leerProyectoUnaVez).mockResolvedValue({ estado: 'vacio', data: null, error: null });
    vi.mocked(downloadPlanPDF).mockReset();
    vi.mocked(downloadPlanPDF).mockResolvedValue(null);
    vi.mocked(saveProyectoPlansMeta).mockReset();
    vi.mocked(saveProyectoPlansMeta).mockResolvedValue(true);
    vi.mocked(storePDF).mockReset();
    vi.mocked(storePDF).mockImplementation(async (id: number, file: File) => {
      h.idb.llamadasStore.push([id, file]);
      h.idb.archivos.set(id, file);
    });
    vi.useFakeTimers();
  });

  afterEach(async () => {
    if (montado) await montado.unmount();
    montado = null;
    vi.useRealTimers();
  });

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

/** Espera a que la bajada del id en vuelo termine (cargando vuelve a vaciarse). */
function bajandoTerminó(id: number): boolean {
  return ctxActual !== null && !ctxActual.planRestore.cargando.includes(id);
}
