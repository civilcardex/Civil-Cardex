// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

// PERSISTENCIA RCI (Fase 5): el estado del motor (RciState) sobrevive entre sesiones vía
// cf_rci_datos_proyecto (1:1 con el proyecto).
//
// Qué se verifica:
//  A) saveRciDatos → loadRciDatos: round-trip fiel del estado (simulando la serialización
//     jsonb real de la BD, que no conserva undefined).
//  B) load sin fila (proyecto recién creado) → null, sin throw.
//  C) Migración aún sin aplicar (tabla/función ausente: PGRST205/PGRST202) → load null y
//     save false, SIN throw y SIN alarma al canal de guardados (el cliente sigue funcionando).
//  D) Blob guardado que NO parece un RciState (dato viejo/otra fase) → null, sin crashear.
//  E) Error real de guardado → sí avisa al canal.
//  F) La versión leída protege de escrituras concurrentes.
//  H) H-1/H-9: error REAL de lectura (red/permisos) LANZA (no `null`): la pantalla no
//     crea defaults ni autoguardado sobre el diseño existente. Ausencia/inválido siguen `null`.

const { mockFrom, mockRpc, mockGetSession, alertas } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
  mockGetSession: vi.fn(),
  alertas: vi.fn(),
}));

vi.mock('../../../../lib/supabase', () => ({
  supabase: {
    auth: { getSession: mockGetSession },
    from: mockFrom,
    rpc: mockRpc,
  },
}));

vi.mock('../../../../utils/saveEvents.ts', () => ({
  emitErrorGuardado: alertas,
}));

// La pantalla RCI necesita contexto/storage para el test H-9 de componente (timer de
// autoguardado): planos/pisos vacíos y proyecto activo fijo, sin tocar los tests de servicio.
const vacio = vi.hoisted(() => [] as never[]);
vi.mock('../../context/PlansContext.tsx', () => ({ usePlans: () => ({ plans: vacio }) }));
vi.mock('../../context/ProjectContext.tsx', () => ({
  useProject: () => ({ pisos: vacio, proy: { nombre: 'P', pais: 'CO' } }),
}));
vi.mock('../storageService.ts', () => ({
  getActiveProyectoId: () => 'p1',
  saveToStorage: vi.fn(),
  loadFromStorage: vi.fn(),
}));

import { loadRciDatos, saveRciDatos } from '../projectDataService.ts';
import { espLoss } from '../../lib/rci/hydraulics.ts';
import { extraerGris, mezclarOverrides } from '../../utils/rci/extract.ts';
import { docP1, pisosEjemplo, ramalRci } from '../../utils/rci/__tests__/extractTestHelpers.ts';
import { construirInformeRci } from '../../utils/rci/RCIReport.ts';
import { sembrarRci } from '../../utils/rci/RCIRowsModel.ts';
import { ejemploVerificacion } from '../../lib/rci/example.ts';

type Err = { message: string; code?: string };

/** BD simulada: una fila 1:1 con el proyecto (PK proyecto_id). */
let fila: { datos: unknown; updated_at: string } | null = null;
let errorDeLectura: Err | null = null;

beforeEach(() => {
  fila = null;
  errorDeLectura = null;
  mockFrom.mockReset();
  mockRpc.mockReset();
  mockGetSession.mockReset();
  alertas.mockReset();
  mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
  mockFrom.mockImplementation((_tabla: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: fila, error: errorDeLectura }),
      }),
    }),
  }));
  // El RPC real (20261103000001) guarda p_datos tal cual en la columna datos (jsonb) — la
  // simulación pasa por JSON para replicar que jsonb no conserva undefined — y es árbitro:
  // con p_cliente_ts más viejo que el updated_at de la fila lanza 'rci_stale'; si escribe,
  // devuelve el updated_at efectivo.
  mockRpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === 'save_rci_datos') {
      const clienteTs = args.p_cliente_ts as string | undefined;
      if (fila && clienteTs && new Date(clienteTs) < new Date(fila.updated_at)) {
        return {
          data: null,
          error: { message: 'rci_stale: otra sesión guardó una versión más nueva del diseño RCI' },
        };
      }
      const ts = new Date().toISOString();
      fila = { datos: JSON.parse(JSON.stringify(args.p_datos)), updated_at: ts };
      return { data: ts, error: null };
    }
    return { error: { message: `rpc desconocido: ${name}` } };
  });
});

describe('persistencia RCI por proyecto', () => {
  it('dibujo, derivación, guardado y reapertura conservan dos ZZ7 hasta el informe', async () => {
    const doc = docP1();
    const especial = { cod: 'ZZ7', nombre: 'Personalizado', modo: 'Leq', valor: 5, qref: '' };
    doc.ramales!.push({
      ...ramalRci(
        'r9',
        [
          [1, -3],
          [1, -2],
          [1, -1],
          [1, 0],
        ],
        3,
        1,
      ),
      accMed: { accMed0: 'rociador', accMed1: 'ZZ7', accMed2: 'ZZ7' },
      ramalFinalDerivacion: true,
    });
    const gris = extraerGris(pisosEjemplo(doc), { catalogoEsp: [especial] });
    const estado = sembrarRci(mezclarOverrides(gris, null).estado, 'Prueba');
    estado.esp = [...estado.esp, especial];
    expect(await saveRciDatos('p1', estado)).toBe(true);
    const guardado = await loadRciDatos('p1');
    const abrir = () =>
      sembrarRci(
        mezclarOverrides(extraerGris(pisosEjemplo(doc), { catalogoEsp: guardado?.esp }), guardado)
          .estado,
        'Prueba',
      );
    const nuevo = abrir();
    const esp = nuevo.redes.p1.ramales.find((r) => r.id === 'p1|r9')?.esp;
    expect(esp).toBe('2ZZ7+VM+DF');
    expect(espLoss(esp, nuevo.esp, 50, 100).leq).toBeCloseTo(
      espLoss('VM+DF', nuevo.esp, 50, 100).leq + 10,
    );
    expect(construirInformeRci(nuevo)).not.toBeNull();
    const r = doc.ramales!.find((x) => x.id === 'r9')!;
    r.accMed = { accMed0: 'rociador' };
    expect(abrir().redes.p1.ramales.find((x) => x.id === 'p1|r9')?.esp).toBe('VM+DF');
  });

  it('A: save + load devuelven el mismo RciState (round-trip vía jsonb)', async () => {
    const estado = ejemploVerificacion();
    await expect(saveRciDatos('p1', estado)).resolves.toBe(true);
    expect(mockRpc).toHaveBeenCalledWith(
      'save_rci_datos',
      expect.objectContaining({ p_proyecto_id: 'p1' }),
    );
    const loaded = await loadRciDatos('p1');
    expect(loaded).toEqual(JSON.parse(JSON.stringify(estado)));
    // La alarma de guardado jamás suena en un guardado exitoso.
    expect(alertas).not.toHaveBeenCalled();
  });

  it('preserva las fichas parciales y la altura histórica al guardar con almacenamiento en No', async () => {
    const estado = ejemploVerificacion();
    estado.clas.almacen = 'No';
    estado.clas.arrumeH = 2.5;
    estado.clas.zonasAlmacenamiento = [
      { id: 'z1', piso: 'piso-1', nombre: 'Repuestos', arrume: '2.1' },
      { id: 'z2', piso: 'piso-1', nombre: 'Archivo' },
    ];
    await expect(saveRciDatos('p1', estado)).resolves.toBe(true);
    const loaded = await loadRciDatos('p1');
    expect(loaded?.clas).toMatchObject({
      almacen: 'No',
      arrumeH: 2.5,
      zonasAlmacenamiento: estado.clas.zonasAlmacenamiento,
    });
  });

  it('G: ficha vieja con `pale` se normaliza a `estiba` al abrir y sobrevive guardar/recargar', async () => {
    const estado = ejemploVerificacion();
    estado.clas.zonasAlmacenamiento = [
      { id: 'z1', piso: 'piso-1', nombre: 'Archivo', pale: 'Sin palé' },
      { id: 'z2', piso: 'piso-1', nombre: 'Bodega', pale: 'Madera' },
      { id: 'z3', piso: 'piso-1', nombre: 'Rack', estiba: 'Metal', pale: 'Sin palé' },
    ];
    fila = { datos: JSON.parse(JSON.stringify(estado)), updated_at: '2026-11-01T10:00:00Z' };
    const abierto = await loadRciDatos('p1');
    const esperado = [
      { id: 'z1', piso: 'piso-1', nombre: 'Archivo', estiba: 'Sin estiba' },
      { id: 'z2', piso: 'piso-1', nombre: 'Bodega', estiba: 'Madera' },
      { id: 'z3', piso: 'piso-1', nombre: 'Rack', estiba: 'Metal' },
    ];
    expect(abierto?.clas.zonasAlmacenamiento).toEqual(esperado);
    await expect(saveRciDatos('p1', abierto!)).resolves.toBe(true);
    expect((await loadRciDatos('p1'))?.clas.zonasAlmacenamiento).toEqual(esperado);
  });

  it('B: load sin fila → null', async () => {
    await expect(loadRciDatos('p-vacio')).resolves.toBeNull();
  });

  it('C: tabla/función ausente (migración sin aplicar) → null/false sin throw ni alarma', async () => {
    errorDeLectura = {
      code: 'PGRST205',
      message: "Could not find the table 'public.cf_rci_datos_proyecto' in the schema cache",
    };
    await expect(loadRciDatos('p1')).resolves.toBeNull();
    mockRpc.mockResolvedValue({
      error: {
        code: 'PGRST202',
        message:
          'Could not find the function public.save_rci_datos(uuid, jsonb) in the schema cache',
      },
    });
    await expect(saveRciDatos('p1', ejemploVerificacion())).resolves.toBe(false);
    // devError limpio: el canal de alertas de guardados NO suena en este camino.
    expect(alertas).not.toHaveBeenCalled();
  });

  it('D: blob que no parece un RciState → null (sin crashear con datos viejos)', async () => {
    fila = { datos: { hola: 'mundo' }, updated_at: '2026-11-01T10:00:00Z' };
    await expect(loadRciDatos('p1')).resolves.toBeNull();
    fila = { datos: 'no-soy-objeto', updated_at: '2026-11-01T10:00:00Z' };
    await expect(loadRciDatos('p1')).resolves.toBeNull();
  });

  it('E: error real de guardado (no ausencia) SÍ avisa al canal de guardados', async () => {
    mockRpc.mockResolvedValue({ error: { message: 'no_autorizado' } });
    await expect(saveRciDatos('p1', ejemploVerificacion())).resolves.toBe(false);
    expect(alertas).toHaveBeenCalledWith('save-rci', 'no_autorizado');
  });

  it('dos editores: confirma guardados sucesivos y rechaza la copia vieja', async () => {
    const { cargarEditorRci } = await import('../projectDataService.ts');
    const a = await cargarEditorRci('p1');
    const b = await cargarEditorRci('p1');
    const est = { ...ejemploVerificacion(), revisionLocal: a.revision };
    expect(await saveRciDatos('p1', est)).toBe(true);
    expect(await saveRciDatos('p1', est)).toBe(true);
    expect(await saveRciDatos('p1', { ...est, revisionLocal: b.revision })).toBe(false);
    expect(alertas).toHaveBeenCalledWith('save-rci', expect.stringContaining('rci_stale'));
  });

  it('sin lectura previa no sobrescribe el diseño existente', async () => {
    fila = { datos: ejemploVerificacion(), updated_at: '2026-11-02T10:00:00Z' };
    expect(await saveRciDatos('p1', ejemploVerificacion())).toBe(false);
  });

  it('H: error real de lectura (red) LANZA, no devuelve null: con diseño existente en BD, sin write', async () => {
    // Diseño existente guardado; la lectura falla de verdad (código no-ausencia).
    fila = {
      datos: JSON.parse(JSON.stringify(ejemploVerificacion())),
      updated_at: '2026-11-01T10:00:00Z',
    };
    errorDeLectura = { code: 'PGRST301', message: 'conexión perdida' };
    await expect(loadRciDatos('p1')).rejects.toThrow('conexión perdida');
    // Sin lectura exitosa la pantalla nunca llega a crear defaults ni a disparar el
    // autoguardado: el RPC de guardado jamás se invoca en este camino.
    expect(mockRpc).not.toHaveBeenCalledWith('save_rci_datos', expect.anything());
  });

  it('H: excepción del cliente de lectura también LANZA (no se disfraza de ausencia)', async () => {
    mockFrom.mockImplementation(() => {
      throw new Error('red caída');
    });
    await expect(loadRciDatos('p1')).rejects.toThrow('red caída');
  });
});

describe('H-9 RCI: read fallido no dispara el autoguardado (600 ms)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('carga diseño existente, read falla, avanza el timer y NO hay write', async () => {
    // Diseño existente en BD; la lectura falla de verdad.
    fila = {
      datos: JSON.parse(JSON.stringify(ejemploVerificacion())),
      updated_at: '2026-11-01T10:00:00Z',
    };
    errorDeLectura = { code: 'PGRST301', message: 'conexión perdida' };
    vi.useFakeTimers();
    const { default: RciDesign } = await import('../../components/rci/RCIDesign.tsx');
    const cont = document.createElement('div');
    const root = createRoot(cont);
    try {
      await act(async () => {
        root.render(createElement(RciDesign));
      });
      // Aviso visible en vez de defaults editables…
      expect(cont.textContent).toContain('No se pudo cargar el diseño guardado');
      // …y tras avanzar el debounce de autoguardado (600 ms) sigue sin haber write.
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });
      expect(mockRpc).not.toHaveBeenCalledWith('save_rci_datos', expect.anything());
      // La fila existente sigue intacta.
      expect(fila?.datos).toEqual(JSON.parse(JSON.stringify(ejemploVerificacion())));
    } finally {
      await act(async () => root.unmount());
    }
  });
});

describe('Informe de la red contra incendio', () => {
  it.each(['red', 'datos inválidos', 'tabla ausente'])(
    'bloquea el informe sin repetir lecturas ante %s',
    async (caso) => {
      if (caso === 'datos inválidos') fila = { datos: {}, updated_at: '2026-11-01T10:00:00Z' };
      else errorDeLectura = { message: caso, code: caso === 'red' ? 'PGRST301' : 'PGRST205' };
      const { useRciInforme } = await import('../../components/workareaContent/useRCIReport.ts');
      function Informe() {
        const { aviso, informe } = useRciInforme(true);
        return createElement('span', null, informe ? 'calculado' : aviso);
      }
      const cont = document.createElement('div');
      const root = createRoot(cont);
      try {
        await act(async () => root.render(createElement(Informe)));
        await act(async () => root.render(createElement(Informe)));
        expect(cont.textContent).toContain('Error de lectura');
        expect(mockFrom).toHaveBeenCalledTimes(1);
      } finally {
        await act(async () => root.unmount());
      }
    },
  );
});

it('H-03: bloquea la memoria mientras haya un borrador RCI pendiente en esta pestaña', async () => {
  fila = { datos: ejemploVerificacion(), updated_at: '2026-11-01T10:00:00Z' };
  const clave = 'rci_pendiente:u1:p1';
  sessionStorage.setItem(clave, JSON.stringify({ est: {}, id: 'a' }));
  const { useRciInforme } = await import('../../components/workareaContent/useRCIReport.ts');
  function Informe() {
    const { aviso } = useRciInforme(true);
    return createElement('span', null, aviso ?? 'sin aviso');
  }
  const cont = document.createElement('div');
  const root = createRoot(cont);
  try {
    await act(async () => root.render(createElement(Informe)));
    expect(cont.textContent).toContain('sin guardar');
  } finally {
    await act(async () => root.unmount());
    sessionStorage.removeItem(clave);
  }
});

it('H-8: el borrador de OTRA cuenta en la misma pestaña no bloquea el informe', async () => {
  fila = { datos: ejemploVerificacion(), updated_at: '2026-11-01T10:00:00Z' };
  // La pestaña conserva el borrador de u1; la sesión activa ahora es u2 sobre el MISMO proyecto.
  mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u2' } } } });
  const clave = 'rci_pendiente:u1:p1';
  sessionStorage.setItem(clave, JSON.stringify({ est: {}, id: 'a' }));
  const { useRciInforme } = await import('../../components/workareaContent/useRCIReport.ts');
  function Informe() {
    const { aviso } = useRciInforme(true);
    return createElement('span', null, aviso ?? 'sin aviso');
  }
  const cont = document.createElement('div');
  const root = createRoot(cont);
  try {
    await act(async () => root.render(createElement(Informe)));
    expect(cont.textContent).toBe('sin aviso');
  } finally {
    await act(async () => root.unmount());
    sessionStorage.removeItem(clave);
  }
});

it('recupera el borrador de esta cuenta, conserva el fallo y confirma al volver la conexión', async () => {
  const { default: RciDesign } = await import('../../components/rci/RCIDesign.tsx');
  const scroll = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const clave = 'rci_pendiente:u1:p1';
  const est = {
    ...ejemploVerificacion(),
    revisionLocal: { cuenta: 'u1', proyecto: 'p1', ts: '1970-01-01T00:00:00Z', sesion: 'original' },
  };
  sessionStorage.setItem(clave, JSON.stringify({ est, id: 'a' }));
  mockRpc.mockResolvedValueOnce({ error: { message: 'sin conexión' } });
  vi.useFakeTimers();
  const cont = document.createElement('div');
  const root = createRoot(cont);
  try {
    await act(async () => root.render(createElement(RciDesign)));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    expect(cont.textContent).toContain('Guardado sin confirmar');
    expect(sessionStorage.getItem(clave)).toBeTruthy();
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(mockFrom).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(clave)).toBeNull();
    expect(fila).not.toBeNull();
  } finally {
    await act(async () => root.unmount());
    vi.useRealTimers();
    HTMLElement.prototype.scrollIntoView = scroll;
    vi.unstubAllGlobals();
    sessionStorage.removeItem(clave);
  }
});
