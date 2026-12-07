import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  civilManagerLoad,
  civilManagerSave,
  defaultState,
  guardarCmSalida,
  saveCmDraft,
} from '../storage.ts';
import type { CivilManagerState } from '../types.ts';
import type { CmStorageScope } from '../storage/session.ts';
import {
  getWorkspaceSaveStatus,
  setWorkspaceWriteAccess,
} from '../../../lib/subscriptions/writeAccess.ts';

const scope = { userId: 'u1', proyectoId: '11111111-1111-4111-8111-111111111111' };
const permiso = { modulo: 'manage', ...scope } as const;
const { rpc, drafts } = vi.hoisted(() => ({
  rpc: vi.fn(),
  drafts: new Map<
    string,
    {
      state: CivilManagerState;
      version: string | null;
      pending: boolean;
      scope: string[] | null;
      presupuestos?: { editados: string[]; eliminados: string[] };
    }
  >(),
}));
const key = (value: CmStorageScope) => `${value.userId}:${value.proyectoId}`;
vi.mock('../../../lib/supabase', () => ({ supabase: { rpc } }));
vi.mock('../storage/session.ts', () => ({
  cmScopeKey: (value: CmStorageScope) => `${value.userId}:${value.proyectoId}`,
  captureCmScope: async () => scope,
}));
vi.mock('../storage/idb.ts', () => ({
  loadFromIdb: async (value: CmStorageScope) => drafts.get(key(value)) ?? null,
  saveToIdb: async (
    value: CmStorageScope,
    state: CivilManagerState,
    version: string | null,
    pending: boolean,
    scope: string[] | null = null,
    presupuestos?: { editados: string[]; eliminados: string[] },
  ) => drafts.set(key(value), { state, version, pending, scope, presupuestos }),
  hayRespaldoLegado: async () => false,
}));

describe('guardado LWW de CivilManager (el local siempre pisa la nube)', () => {
  beforeEach(async () => {
    drafts.clear();
    rpc.mockReset();
    setWorkspaceWriteAccess(permiso, 'allowed');
    rpc.mockResolvedValueOnce({
      data: {
        proyectos: [{ id: scope.proyectoId, updated_at: '2026-01-02T10:00:00Z' }],
        config: {},
      },
      error: null,
    });
    await civilManagerLoad(scope);
  });

  it('cada guardado llama cm_save_project_state SIN reloj y deja el borrador confirmado', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await Promise.all([
      civilManagerSave(defaultState(), scope),
      civilManagerSave(defaultState(), scope),
    ]);
    const saves = rpc.mock.calls
      .slice(1)
      .filter(([fn]) => fn === 'cm_save_project_state')
      .map(([, args]) => args);
    expect(saves).toHaveLength(2);
    for (const args of saves) {
      expect('p_updated_at' in args).toBe(false); // sin reloj: LWW, nunca choca
    }
    expect(drafts.get(key(scope))?.pending).toBe(false);
  });

  it('un error de red rechaza pero el borrador queda pendiente y la carga lo recupera', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'sin conexión' } });
    const draft = defaultState();
    await expect(civilManagerSave(draft, scope)).rejects.toThrow(/sin conexión/);
    expect(drafts.get(key(scope))).toMatchObject({ state: draft, pending: true });
    rpc.mockResolvedValue({ data: null, error: { message: 'sin conexión' } });
    expect(await civilManagerLoad(scope)).toBe(draft);
    await expect(civilManagerLoad({ ...scope, userId: 'u2' })).rejects.toThrow(/sin conexión/);
    await expect(civilManagerLoad({ ...scope, proyectoId: 'otro' })).rejects.toThrow(
      /sin conexión/,
    );
  });

  it('la confirmación de un guardado en vuelo no reemplaza un borrador más reciente', async () => {
    let confirm!: (result: { data: null; error: null }) => void;
    rpc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          confirm = resolve;
        }),
    );
    const saving = civilManagerSave(defaultState(), scope);
    await vi.waitFor(() => expect(confirm).toBeTypeOf('function'));
    const newer = defaultState();
    newer.config.salario_base += 100;
    await saveCmDraft(scope, newer);
    confirm({ data: null, error: null });
    await saving;
    expect(drafts.get(key(scope))).toMatchObject({ state: newer, pending: true });
  });

  it('si pierde acceso durante un guardado, el siguiente queda en IndexedDB hasta recuperar el permiso', async () => {
    let confirmar!: (respuesta: { data: null; error: null }) => void;
    rpc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          confirmar = resolve;
        }),
    );
    const primero = civilManagerSave(defaultState(), scope);
    await vi.waitFor(() => expect(confirmar).toBeTypeOf('function'));
    const nuevo = defaultState();
    nuevo.config.salario_base += 750;
    await saveCmDraft(scope, nuevo);
    const segundo = civilManagerSave(nuevo, scope);
    setWorkspaceWriteAccess(permiso, 'denied');
    confirmar({ data: null, error: null });
    await Promise.all([primero, segundo]);

    expect(rpc.mock.calls.filter(([fn]) => fn === 'cm_save_project_state')).toHaveLength(1);
    expect(drafts.get(key(scope))).toMatchObject({ state: nuevo, pending: true });
    expect(getWorkspaceSaveStatus(permiso)).toBe('draft');

    setWorkspaceWriteAccess(permiso, 'allowed');
    rpc.mockResolvedValue({ data: null, error: null });
    await civilManagerSave(nuevo, scope);
    expect(drafts.get(key(scope))?.pending).toBe(false);
    expect(getWorkspaceSaveStatus(permiso)).toBe('saved');
  });

  // ── G1 (plan 2026-11-27): alcance del borrador recuperado ──

  /** Snapshot remoto configurable: lo devuelve el SIGUIENTE loadFromSupabase. */
  function remotoCon(equipos: Array<Record<string, unknown>>) {
    return {
      proyectos: [{ id: scope.proyectoId, updated_at: '2026-01-03T10:00:00Z' }],
      config: {},
      equipos: equipos.map((e) => ({ user_id: 'u2', proyecto_id: scope.proyectoId, ...e })),
    };
  }

  it('H-01: dos clientes en colecciones distintas conservan AMBOS cambios', async () => {
    // B edita insumos y queda pendiente (su alcance: solo insumos).
    const borradorB = defaultState();
    borradorB.insumos = [
      {
        id: 'iB',
        codigo: 'IN-B',
        nombre: 'Cemento de B',
        unidad: 'KG',
        origen: 'Local',
        categoria: '',
        subcategoria: '',
        marca_referencia: '',
        costo_unitario: 90,
        fecha_cotizacion: '',
        apu_basico_id: '',
        proveedor_id: '',
      },
    ];
    await saveCmDraft(scope, borradorB);
    const alcance = drafts.get(key(scope))?.scope ?? [];
    expect(alcance).toContain('insumos');
    expect(alcance).not.toContain('equipos'); // B nunca editó equipos
    // A (otro cliente) guarda SU equipo en la nube; B recarga contra esa base.
    rpc.mockResolvedValueOnce({
      data: remotoCon([
        { id: 'eA', codigo: 'EQ-A', nombre: 'Equipo de A', tipo: '', unidad: 'h', costo_hora: 50 },
      ]),
      error: null,
    });
    const cargado = await civilManagerLoad(scope);
    // Mezcla H-01: insumos del borrador de B + equipos del servidor de A.
    expect(cargado?.insumos.map((i) => i.id)).toEqual(['iB']);
    expect(cargado?.equipos.map((e) => e.id)).toEqual(['eA']);
    // El guardado de B envía SOLO su alcance: el equipo de A no vuelve a subirse.
    rpc.mockResolvedValue({ data: null, error: null });
    await civilManagerSave(cargado!, scope);
    const enviado = rpc.mock.calls.filter(([fn]) => fn === 'cm_save_project_state').at(-1)![1]
      .p_state as Record<string, unknown> | undefined;
    expect(Object.keys(enviado!)).toContain('insumos');
    expect(Object.keys(enviado!)).not.toContain('equipos');
  });

  it('H-01 mixto: proveedor por colecciones + presupuestos por ID se componen sin pisarse', async () => {
    // B confirma una base con proveedor y presupuestos P0/P1; luego, sin conexión, edita el
    // proveedor y P1, y borra P0. Mientras tanto A guardó P2 en la nube (B nunca lo vio).
    const semilla = defaultState();
    semilla.proveedores = [
      { id: 'provX', codigo: 'PR-X', nombre: 'Proveedor confirmado' },
    ] as unknown as CivilManagerState['proveedores'];
    semilla.presupuestos = [
      { id: 'P0', codigo: 'B0', nombre: 'Presupuesto 0' },
      { id: 'P1', codigo: 'B1', nombre: 'Presupuesto 1' },
    ] as unknown as CivilManagerState['presupuestos'];
    rpc.mockResolvedValue({ data: null, error: null });
    await civilManagerSave(semilla, scope);

    const borradorB = structuredClone(semilla);
    borradorB.proveedores[0].nombre = 'Proveedor de B';
    borradorB.presupuestos = [
      { id: 'P1', codigo: 'B1', nombre: 'Presupuesto 1 editado por B' },
    ] as unknown as CivilManagerState['presupuestos'];
    await saveCmDraft(scope, borradorB);
    // El borrador MIXTO sobrevive el ciclo guardar→cargar en IDB (IndexedDB): los DOS alcances.
    expect(drafts.get(key(scope))?.scope).toEqual(['proveedores', 'presupuestos']);
    expect(drafts.get(key(scope))?.presupuestos).toEqual({ editados: ['P1'], eliminados: ['P0'] });

    rpc.mockResolvedValueOnce({
      data: {
        proyectos: [{ id: scope.proyectoId, updated_at: '2026-01-04T10:00:00Z' }],
        config: {},
        proveedores: [{ id: 'provA', codigo: 'PR-A', nombre: 'Proveedor de A' }],
        presupuestos: [
          { id: 'P0', codigo: 'B0', nombre: 'Presupuesto 0' },
          { id: 'P1', codigo: 'B1', nombre: 'Presupuesto 1' },
          { id: 'P2', codigo: 'B2', nombre: 'Presupuesto de A' },
        ],
      },
      error: null,
    });
    const cargado = await civilManagerLoad(scope);
    // Capa por colecciones: el proveedor del borrador pisa el del remoto.
    expect(cargado?.proveedores.map((p) => p.nombre)).toEqual(['Proveedor de B']);
    // Capa por ID: P1 editado del borrador, P0 borrado NO revive y P2 ajeno SOBREVIVE.
    expect(cargado?.presupuestos.map((p) => p.id)).toEqual(['P2', 'P1']);
    expect(cargado?.presupuestos.find((p) => p.id === 'P1')?.nombre).toBe(
      'Presupuesto 1 editado por B',
    );
    expect(cargado?.presupuestos.find((p) => p.id === 'P2')?.nombre).toBe('Presupuesto de A');
    expect(cargado?.presupuestos.some((p) => p.id === 'P0')).toBe(false);

    rpc.mockResolvedValue({ data: null, error: null });
    await civilManagerSave(cargado!, scope);
    // El siguiente delta envía solo lo pendiente: alcance de colecciones + parche por ID, SIN P2.
    const envio = rpc.mock.calls
      .filter(([fn]) => fn === 'cm_save_project_state_patch')
      .at(-1)![1] as {
      p_state: Record<string, unknown>;
      p_presupuestos_patch: { upserts: Array<{ id: string }>; deleteIds: string[] };
    };
    expect(Object.keys(envio.p_state)).toContain('proveedores');
    expect('presupuestos' in envio.p_state).toBe(false);
    expect(envio.p_presupuestos_patch.upserts.map((p) => p.id)).toEqual(['P1']);
    expect(envio.p_presupuestos_patch.deleteIds).toEqual(['P0']);
  });

  it('H-02: una confirmación tardía deja la edición de salida pendiente con su alcance', async () => {
    let confirm!: (result: { data: null; error: null }) => void;
    rpc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          confirm = resolve;
        }),
    );
    const saving = civilManagerSave(defaultState(), scope);
    await vi.waitFor(() => expect(confirm).toBeTypeOf('function'));
    const salida = defaultState();
    salida.config.salario_base += 100;
    await saveCmDraft(scope, salida);
    await guardarCmSalida(scope, salida);
    confirm({ data: null, error: null });
    await saving;
    // La confirmación del estado VIEJO no borra la salida: sigue pendiente con su alcance.
    expect(drafts.get(key(scope))).toMatchObject({
      state: salida,
      pending: true,
      scope: expect.arrayContaining(['config']),
    });
    // Recarga: la configuración de la salida sobrevive; el resto viene del servidor.
    rpc.mockResolvedValueOnce({
      data: remotoCon([]),
      error: null,
    });
    const cargado = await civilManagerLoad(scope);
    expect(cargado?.config.salario_base).toBe(salida.config.salario_base);
  });

  it('H-04: un fallo de IndexedDB avisa de verdad (saveCmDraft false, salida rechaza)', async () => {
    // El mock de arriba no puede fallar: parcheamos el módulo para ESTE test.
    const idb = await import('../storage/idb.ts');
    const espia = vi.spyOn(idb, 'saveToIdb').mockResolvedValue(false);
    const local = defaultState();
    await expect(saveCmDraft(scope, local)).resolves.toBe(false);
    await expect(guardarCmSalida(scope, local)).rejects.toThrow(/IndexedDB/);
    espia.mockRestore();
  });

  it('borrador LEGADO (sin alcance): se recupera entero y el primer guardado manda solo el delta', async () => {
    const legado = defaultState();
    legado.config.salario_base += 55;
    drafts.set(key(scope), { state: legado, version: null, pending: true, scope: null });
    rpc.mockResolvedValueOnce({
      data: remotoCon([]),
      error: null,
    });
    const cargado = await civilManagerLoad(scope);
    expect(cargado).toBe(legado); // sin alcance: estado entero del borrador
    rpc.mockResolvedValue({ data: null, error: null });
    await civilManagerSave(legado, scope);
    const enviado = rpc.mock.calls.filter(([fn]) => fn === 'cm_save_project_state').at(-1)![1]
      .p_state as Record<string, unknown> | undefined;
    // Solo lo que difiere de la base sube: nada ambiguo se reenvía entero.
    expect(Object.keys(enviado!)).toContain('config');
    expect(Object.keys(enviado!)).not.toContain('equipos');
  });

  it('borrador recuperado sin remoto: el guardado relee la base y no pisa lo ajeno', async () => {
    // Edición local pendiente (config) y sin cambios de presupuestos.
    const local = defaultState();
    local.config.salario_base += 321;
    local.presupuestos = [] as unknown as CivilManagerState['presupuestos'];
    await saveCmDraft(scope, local);
    // La carga remota falla: el borrador se recupera y conserva su alcance.
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'sin conexión' } });
    expect(await civilManagerLoad(scope)).toEqual(local);
    // Vuelve la red y otra sesión creó un presupuesto mientras tanto.
    rpc.mockResolvedValueOnce({
      data: {
        proyectos: [{ id: scope.proyectoId, updated_at: '2026-01-06T10:00:00Z' }],
        config: {},
        presupuestos: [{ id: 'P-AJENO', codigo: 'BX', nombre: 'De otra sesión' }],
      },
      error: null,
    });
    rpc.mockResolvedValue({ data: null, error: null });
    await civilManagerSave(local, scope);
    const enviado = rpc.mock.calls.filter(([fn]) => fn === 'cm_save_project_state').at(-1)![1]
      .p_state as Record<string, unknown> | undefined;
    expect(Object.keys(enviado!)).toContain('config');
    expect(Object.keys(enviado!)).not.toContain('presupuestos');
  });

  it('borrador recuperado sin remoto: una edición POSTERIOR también viaja al conciliar', async () => {
    // Al recuperar sin red, el alcance es una foto (config). Si el usuario edita OTRA
    // colección después, el primer guardado debe sumarla, no perderla.
    const local = defaultState();
    local.config.salario_base += 321;
    await saveCmDraft(scope, local);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'sin conexión' } });
    const recuperado = await civilManagerLoad(scope);
    expect(recuperado).toEqual(local);
    // Edición nueva FUERA del alcance registrado:
    recuperado!.equipos = [
      {
        id: 'eNuevo',
        codigo: 'EQ-N',
        nombre: 'Equipo nuevo',
        tipo: '',
        unidad: 'h',
        costo_hora: 10,
      },
    ] as unknown as CivilManagerState['equipos'];
    rpc.mockResolvedValueOnce({ data: remotoCon([]), error: null });
    rpc.mockResolvedValue({ data: null, error: null });
    await civilManagerSave(recuperado!, scope);
    const enviado = rpc.mock.calls.filter(([fn]) => fn === 'cm_save_project_state').at(-1)![1]
      .p_state as Record<string, unknown> | undefined;
    expect(Object.keys(enviado!)).toContain('config');
    expect(Object.keys(enviado!)).toContain('equipos');
  });

  it('H-01 guarda: alcance por ID de presupuestos VACÍO cae al comportamiento por colecciones', async () => {
    // B edita solo proveedores: el alcance fino de presupuestos sale vacío y la recuperación
    // queda idéntica a la por colecciones pura — presupuestos íntegros del remoto.
    const borradorB = defaultState();
    borradorB.proveedores = [
      { id: 'provB', codigo: 'PR-B', nombre: 'Proveedor de B' },
    ] as unknown as CivilManagerState['proveedores'];
    await saveCmDraft(scope, borradorB);
    expect(drafts.get(key(scope))?.presupuestos).toEqual({ editados: [], eliminados: [] });
    rpc.mockResolvedValueOnce({
      data: {
        proyectos: [{ id: scope.proyectoId, updated_at: '2026-01-05T10:00:00Z' }],
        config: {},
        proveedores: [{ id: 'provA', codigo: 'PR-A', nombre: 'Proveedor de A' }],
        presupuestos: [{ id: 'PX', codigo: 'BX', nombre: 'Presupuesto del remoto' }],
      },
      error: null,
    });
    const cargado = await civilManagerLoad(scope);
    expect(cargado?.proveedores.map((p) => p.nombre)).toEqual(['Proveedor de B']); // alcance
    expect(cargado?.presupuestos.map((p) => p.id)).toEqual(['PX']); // remoto intacto
  });

  it('borrador con alcance por ID vacío y SIN alcance de colecciones cae a LEGADO', async () => {
    const legado = defaultState();
    legado.config.salario_base += 7;
    drafts.set(key(scope), {
      state: legado,
      version: null,
      pending: true,
      scope: null,
      presupuestos: { editados: [], eliminados: [] },
    });
    rpc.mockResolvedValueOnce({ data: remotoCon([]), error: null });
    const cargado = await civilManagerLoad(scope);
    expect(cargado).toBe(legado); // nada pendiente ni por colecciones ni por ID: estado entero
  });
});
