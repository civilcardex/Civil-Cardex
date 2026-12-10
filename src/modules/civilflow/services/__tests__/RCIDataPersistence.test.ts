import { describe, it, expect, beforeEach, vi } from 'vitest';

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
//  F) LWW (ped. usuario 2026-11-24): el save NO manda p_cliente_ts — el local siempre pisa.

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

import { loadRciDatos, saveRciDatos } from '../projectDataService.ts';
import {} from '../../lib/rci/index.ts';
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

  it('F: LWW — el save NO manda p_cliente_ts (el local siempre pisa)', async () => {
    fila = {
      datos: JSON.parse(JSON.stringify(ejemploVerificacion())),
      updated_at: '2026-11-01T10:00:00Z',
    };
    await loadRciDatos('p1');
    await expect(saveRciDatos('p1', ejemploVerificacion())).resolves.toBe(true);
    const save = mockRpc.mock.calls.find(([name]) => name === 'save_rci_datos');
    expect(save?.[1].p_proyecto_id).toBe('p1');
    expect('p_cliente_ts' in (save?.[1] ?? {})).toBe(false);
  });

  it('F2: LWW — un remoto más nuevo NO bloquea: el guardado local lo pisa', async () => {
    // El cliente nunca leyó la fila (o la leyó vieja): sin p_cliente_ts el servidor pisa
    // siempre — el guardado local gana (ped. usuario 2026-11-24).
    fila = { datos: { de: 'otra-sesion' }, updated_at: '2026-11-02T10:00:00Z' };
    await expect(saveRciDatos('p1', ejemploVerificacion())).resolves.toBe(true);
    expect(fila.datos).toEqual(JSON.parse(JSON.stringify(ejemploVerificacion())));
    expect(alertas).not.toHaveBeenCalled();
  });

  it('F3: árbitro — sin lectura previa el save usa Date.now() y escribe igual (1er guardado)', async () => {
    // Proyecto NUNCA leído en esta sesión (otro id: el árbitro recordado es por proyecto).
    fila = { datos: { de: 'otra-sesion' }, updated_at: '2020-01-01T00:00:00Z' };
    await expect(saveRciDatos('p-sin-lectura', ejemploVerificacion())).resolves.toBe(true);
    expect(fila.datos).toEqual(JSON.parse(JSON.stringify(ejemploVerificacion())));
  });
});
