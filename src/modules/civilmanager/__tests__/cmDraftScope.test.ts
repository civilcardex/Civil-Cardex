import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  civilManagerLoad,
  civilManagerSave,
  cmDraftPendiente,
  defaultState,
  guardarCmSalida,
  saveCmDraft,
} from '../storage.ts';
import type { CivilManagerState } from '../types.ts';
import { fijarBaseCm, limpiarAlcanceRecuperado } from '../storage/rpc.ts';
import {
  cmTestMocks,
  cmTestScope as scope,
  cmTestScopeKey as key,
  resetCmTestScope,
} from './cmTestScope.ts';

const { rpc, drafts } = cmTestMocks;
vi.mock('../../../lib/supabase', async () => (await import('./cmTestScope.ts')).cmSupabaseMock());
vi.mock('../storage/session.ts', async () => (await import('./cmTestScope.ts')).cmSessionMock());
vi.mock('../storage/idb.ts', async () => (await import('./cmTestScope.ts')).cmIdbMock());

describe('alcance del borrador recuperado de CivilManager (dos clientes y presupuestos)', () => {
  beforeEach(() => resetCmTestScope(civilManagerLoad));

  // ── G1 (plan 2026-11-27): alcance del borrador recuperado ──

  /** Snapshot remoto configurable: lo devuelve el SIGUIENTE loadFromSupabase. */
  function remotoCon(equipos: Array<Record<string, unknown>>) {
    return {
      proyectos: [{ id: scope.proyectoId, updated_at: '2026-01-03T10:00:00Z' }],
      config: {},
      equipos: equipos.map((e) => ({ user_id: 'u2', proyecto_id: scope.proyectoId, ...e })),
    };
  }

  /** Último guardado remoto y su carga útil: `p_state` (singletons/completo) y `p_patch`
   *  (colecciones por ID). Sirve para ambos protocolos (nuevo y respaldo). */
  function ultimoGuardado(): {
    fn: string;
    p_state: Record<string, unknown>;
    p_patch: Record<string, { upserts: Record<string, unknown>[]; deleteIds: string[] }>;
  } {
    const [fn, args] = rpc.mock.calls
      .filter(([f]) => f === 'cm_patch_state' || f === 'cm_save_project_state')
      .at(-1)!;
    return { fn, p_state: args.p_state, p_patch: args.p_patch ?? {} };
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
    const { p_patch } = ultimoGuardado();
    expect(Object.keys(p_patch)).toContain('insumos');
    expect(p_patch.equipos).toBeUndefined();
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
    // El proveedor remoto conserva su identidad.
    expect(cargado?.proveedores.map((p) => p.nombre)).toEqual(['Proveedor de A', 'Proveedor de B']);
    // Capa por ID: P1 editado del borrador, P0 borrado NO revive y P2 ajeno SOBREVIVE.
    expect(cargado?.presupuestos.map((p) => p.id)).toEqual(['P2', 'P1']);
    expect(cargado?.presupuestos.find((p) => p.id === 'P1')?.nombre).toBe(
      'Presupuesto 1 editado por B',
    );
    expect(cargado?.presupuestos.find((p) => p.id === 'P2')?.nombre).toBe('Presupuesto de A');
    expect(cargado?.presupuestos.some((p) => p.id === 'P0')).toBe(false);

    rpc.mockResolvedValue({ data: null, error: null });
    await civilManagerSave(cargado!, scope);
    // El siguiente delta envía solo lo pendiente: colecciones por ID, SIN P2.
    const envio = ultimoGuardado();
    expect(Object.keys(envio.p_patch)).toContain('proveedores');
    expect('presupuestos' in envio.p_state).toBe(false);
    expect(envio.p_patch.presupuestos.upserts.map((p) => p.id)).toEqual(['P1']);
    expect(envio.p_patch.presupuestos.deleteIds).toEqual(['P0']);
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
    const { p_state: enviado } = ultimoGuardado();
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
    const { p_state: enviado } = ultimoGuardado();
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
    const { p_state, p_patch } = ultimoGuardado();
    expect(Object.keys(p_state)).toContain('config');
    expect(Object.keys(p_patch)).toContain('equipos');
  });

  it('borrador sin base: una edición durante la relectura diferida viaja y conserva lo ajeno', async () => {
    const local = defaultState();
    local.config.salario_base += 321;
    await saveCmDraft(scope, local);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'sin conexión' } });
    expect(await civilManagerLoad(scope)).toEqual(local);

    // La relectura del servidor al guardar queda en vuelo; durante la espera llega otra edición.
    let soltarLectura!: (result: { data: unknown; error: null }) => void;
    rpc.mockResolvedValue({ data: null, error: null });
    rpc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          soltarLectura = resolve;
        }),
    );
    const saving = civilManagerSave(local, scope);
    await vi.waitFor(() => expect(soltarLectura).toBeTypeOf('function'));
    const durante = structuredClone(local);
    durante.insumos = [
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
    ] as unknown as CivilManagerState['insumos'];
    await saveCmDraft(scope, durante);
    soltarLectura({
      data: remotoCon([
        {
          id: 'eAjeno',
          codigo: 'EQ-AJENO',
          nombre: 'Equipo ajeno',
          tipo: '',
          unidad: 'h',
          costo_hora: 50,
        },
      ]),
      error: null,
    });
    await saving;

    const { p_state, p_patch } = ultimoGuardado();
    expect(Object.keys(p_state)).toContain('config');
    expect(Object.keys(p_patch)).toContain('insumos'); // la edición de durante la espera no se pierde
    expect(p_patch.equipos).toBeUndefined();
    const guardado = drafts.get(key(scope))?.state;
    expect(guardado?.insumos.map((i) => i.id)).toEqual(['iB']);
    expect(guardado?.equipos.map((e) => e.id)).toEqual(['eAjeno']); // lo ajeno del remoto sobrevive
    expect(guardado?.config.salario_base).toBe(durante.config.salario_base);
  });

  it('borrador sin base: si la relectura diferida falla, el borrador más reciente no se pisa', async () => {
    const local = defaultState();
    local.config.salario_base += 321;
    await saveCmDraft(scope, local);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'sin conexión' } });
    expect(await civilManagerLoad(scope)).toEqual(local);

    let soltarLectura!: (result: { data: null; error: { message: string } }) => void;
    rpc.mockResolvedValue({ data: null, error: null });
    rpc.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          soltarLectura = resolve;
        }),
    );
    const saving = civilManagerSave(local, scope);
    await vi.waitFor(() => expect(soltarLectura).toBeTypeOf('function'));
    const durante = structuredClone(local);
    durante.config.salario_base += 999;
    await saveCmDraft(scope, durante);
    soltarLectura({ data: null, error: { message: 'sin conexión' } });
    await saving;

    expect(cmDraftPendiente(scope)).toBe(durante);
    expect(drafts.get(key(scope))?.state).toBe(durante);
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
    expect(cargado?.proveedores.map((p) => p.nombre)).toEqual(['Proveedor de A', 'Proveedor de B']); // alcance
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

  it('F1: editar desde el estado conciliado devuelto no borra los equipos remotos recuperados', async () => {
    const local = defaultState();
    local.config.salario_base += 321;
    await saveCmDraft(scope, local);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'sin conexión' } });
    expect(await civilManagerLoad(scope)).toEqual(local);
    // Al reconectar, el remoto trae un equipo que el estado local nunca tuvo.
    rpc.mockResolvedValueOnce({
      data: remotoCon([
        {
          id: 'eAjeno',
          codigo: 'EQ-AJENO',
          nombre: 'Equipo ajeno',
          tipo: '',
          unidad: 'h',
          costo_hora: 50,
        },
      ]),
      error: null,
    });
    rpc.mockResolvedValue({ data: null, error: null });
    const conciliado = await civilManagerSave(local, scope);
    expect(conciliado?.equipos.map((e) => e.id)).toEqual(['eAjeno']);
    // Edición posterior SOLO de config, aplicada sobre el estado DEVUELTO por el guardado:
    // equipos viaja con su valor recuperado, no como [] desde la copia vieja del caller.
    const editado = {
      ...conciliado!,
      config: { ...conciliado!.config, salario_base: conciliado!.config.salario_base + 1 },
    };
    await saveCmDraft(scope, editado);
    await civilManagerSave(editado, scope);
    const { p_state: enviado } = ultimoGuardado();
    expect(Object.keys(enviado!)).toContain('config');
    expect(Object.keys(enviado!)).not.toContain('equipos');
  });

  it('F2: tras recargar sin base en memoria, editar solo config conserva el alcance [config]', async () => {
    const semilla = defaultState();
    rpc.mockResolvedValue({ data: null, error: null });
    await civilManagerSave(semilla, scope);
    const borrador = {
      ...semilla,
      config: { ...semilla.config, salario_base: semilla.config.salario_base + 10 },
    };
    await saveCmDraft(scope, borrador);
    expect(drafts.get(key(scope))?.scope).toEqual(['config']);
    // Recarga simulada: base y alcance en memoria se pierden; queda el borrador en IDB.
    fijarBaseCm(scope, null);
    limpiarAlcanceRecuperado(scope);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'sin conexión' } });
    const recuperado = await civilManagerLoad(scope);
    expect(recuperado).toEqual(borrador);
    const editado = {
      ...recuperado!,
      config: { ...recuperado!.config, salario_base: recuperado!.config.salario_base + 1 },
    };
    await saveCmDraft(scope, editado);
    // Sin base confirmada NO vuelven las 11 claves: manda el alcance recuperado + el diff real.
    expect(drafts.get(key(scope))?.scope).toEqual(['config']);
  });

  it('H-4: presupuestos editados tras recuperar offline no pierden su marca al cerrar/reabrir', async () => {
    // Borrador de solo colecciones (config) SIN marca de presupuestos: al recuperar offline el
    // alcance queda con presupuestos null; editar P1 y luego config debe conservar {P1}.
    const semilla = defaultState();
    rpc.mockResolvedValue({ data: null, error: null });
    await civilManagerSave(semilla, scope);
    const borrador = {
      ...semilla,
      config: { ...semilla.config, salario_base: semilla.config.salario_base + 5 },
    };
    await saveCmDraft(scope, borrador);
    expect(drafts.get(key(scope))?.scope).toEqual(['config']);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'sin conexión' } });
    const recuperado = await civilManagerLoad(scope);
    expect(recuperado).toEqual(borrador);
    const editado = {
      ...recuperado!,
      presupuestos: [
        { id: 'P1', codigo: 'B1', nombre: 'Presupuesto 1' },
      ] as unknown as CivilManagerState['presupuestos'],
    };
    await saveCmDraft(scope, editado);
    expect(drafts.get(key(scope))?.presupuestos).toEqual({ editados: ['P1'], eliminados: [] });
    // Cierra/reabre sin red y cambia solo config: la marca de P1 sigue en IDB.
    fijarBaseCm(scope, null);
    limpiarAlcanceRecuperado(scope);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'sin conexión' } });
    expect(await civilManagerLoad(scope)).toEqual(editado);
    await saveCmDraft(scope, {
      ...editado!,
      config: { ...editado!.config, salario_base: editado!.config.salario_base + 1 },
    });
    expect(drafts.get(key(scope))?.presupuestos).toEqual({ editados: ['P1'], eliminados: [] });
    // Al volver la red, P1 se superpone y P2 ajeno sobrevive.
    rpc.mockResolvedValueOnce({
      data: {
        proyectos: [{ id: scope.proyectoId, updated_at: '2026-01-07T10:00:00Z' }],
        config: {},
        presupuestos: [{ id: 'P2', codigo: 'B2', nombre: 'De otra sesión' }],
      },
      error: null,
    });
    const cargado = await civilManagerLoad(scope);
    expect(cargado?.presupuestos.map((p) => p.id).sort()).toEqual(['P1', 'P2']);
  });

  it.each([false, true])(
    'H-01: recupera solo filas editadas o eliminadas, carga offline=%s',
    async (offline) => {
      const original = defaultState();
      original.proveedores = ['a', 'b', 'c'].map((id) => ({
        id,
        codigo: id,
        nombre: id,
      })) as CivilManagerState['proveedores'];
      fijarBaseCm(scope, original);
      const local = structuredClone(original);
      local.proveedores[0].nombre = 'local';
      local.proveedores.pop();
      await saveCmDraft(scope, local);
      const data = {
        ...remotoCon([]),
        proveedores: [...original.proveedores, { id: 'd', codigo: 'd', nombre: 'nuevo' }],
      };
      data.proveedores[1].nombre = 'remoto';
      if (offline) {
        rpc.mockResolvedValueOnce({ data: null, error: { message: 'offline' } });
        const recuperado = await civilManagerLoad(scope);
        await guardarCmSalida(scope, recuperado!);
      }
      rpc
        .mockResolvedValueOnce({ data, error: null })
        .mockResolvedValue({ data: null, error: null });
      const mezcla = offline ? await civilManagerSave(local, scope) : await civilManagerLoad(scope);
      expect(mezcla?.proveedores.map((p) => p.nombre).sort()).toEqual(['local', 'nuevo', 'remoto']);
      if (!offline) await civilManagerSave(mezcla!, scope);
      const patch = ultimoGuardado().p_patch.proveedores;
      expect(patch.deleteIds).toEqual(['c']);
      expect(patch.upserts.map((p) => p.id)).toEqual(['a']);
    },
  );
  it('H-07: el mero reordenamiento de proveedores no deja un borrador pendiente', async () => {
    const original = defaultState();
    original.proveedores = ['a', 'b'].map((id) => ({
      id,
      codigo: id,
      nombre: id,
    })) as CivilManagerState['proveedores'];
    fijarBaseCm(scope, original);
    await guardarCmSalida(scope, { ...original, proveedores: [...original.proveedores].reverse() });
    expect(drafts.get(key(scope))?.pending).toBe(false);
  });
});
