import { describe, it, expect, beforeEach, vi } from 'vitest';

// Coordinador de apertura (plan de rendimiento 2026-12-02, ronda 3): UNA lectura de
// get_proyecto_data por proyecto, compartida por workarea, planos y redes.

const { mockLeer } = vi.hoisted(() => ({ mockLeer: vi.fn() }));
vi.mock('../projectDataService.ts', () => ({ loadProyectoDataConError: mockLeer }));

import { invalidarLecturaProyecto, leerProyectoUnaVez } from '../projectOpen.ts';

const proyecto = '11111111-1111-4111-8111-111111111111';
const otro = '22222222-2222-4222-8222-222222222222';

describe('lectura de apertura: una por proyecto, con estado distinguible', () => {
  beforeEach(() => {
    mockLeer.mockReset();
    invalidarLecturaProyecto();
  });

  it('la segunda petición del MISMO proyecto no vuelve a la BD', async () => {
    mockLeer.mockResolvedValue({ data: { plans_meta: [] }, error: null });
    await leerProyectoUnaVez(proyecto);
    await leerProyectoUnaVez(proyecto);
    expect(mockLeer).toHaveBeenCalledTimes(1);
  });

  it('distingue proyectos: cada uno se lee una vez', async () => {
    mockLeer.mockResolvedValue({ data: { plans_meta: [] }, error: null });
    await leerProyectoUnaVez(proyecto);
    await leerProyectoUnaVez(otro);
    await leerProyectoUnaVez(proyecto);
    expect(mockLeer).toHaveBeenCalledTimes(2);
  });

  it('proyecto legítimamente vacío NO es un error', async () => {
    mockLeer.mockResolvedValue({ data: null, error: null });
    const lectura = await leerProyectoUnaVez(proyecto);
    expect(lectura.estado).toBe('vacio');
  });

  it('un fallo NO se cachea: el reintento vuelve a intentar', async () => {
    mockLeer.mockResolvedValue({ data: null, error: 'sin red' });
    const primera = await leerProyectoUnaVez(proyecto);
    expect(primera.estado).toBe('error');
    mockLeer.mockResolvedValue({ data: { plans_meta: [] }, error: null });
    const segunda = await leerProyectoUnaVez(proyecto);
    expect(segunda.estado).toBe('datos');
    expect(mockLeer).toHaveBeenCalledTimes(2);
  });

  it('invalidar por id conserva el proyecto que se está abriendo', async () => {
    mockLeer.mockResolvedValue({ data: { plans_meta: [] }, error: null });
    await leerProyectoUnaVez(proyecto);
    await leerProyectoUnaVez(otro);
    invalidarLecturaProyecto(proyecto);
    await leerProyectoUnaVez(proyecto); // cacheado: no vuelve a la BD
    await leerProyectoUnaVez(otro); // se tiró: sí vuelve
    expect(mockLeer).toHaveBeenCalledTimes(3);
  });

  it('comparte la promesa EN VUELO cuando varios consumidores llegan a la vez', async () => {
    let resolver!: (v: { data: { plans_meta: unknown[] }; error: null }) => void;
    mockLeer.mockImplementation(
      () =>
        new Promise((res) => {
          resolver = res;
        }),
    );
    const p1 = leerProyectoUnaVez(proyecto);
    const p2 = leerProyectoUnaVez(proyecto);
    expect(mockLeer).toHaveBeenCalledTimes(1);
    resolver({ data: { plans_meta: [] }, error: null });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual(r2);
    expect(r1.estado).toBe('datos');
    expect(mockLeer).toHaveBeenCalledTimes(1);
  });

  it('invalidación durante vuelo: la respuesta vieja NO repuebla la caché', async () => {
    let resolverVieja!: (v: { data: { nombreProyecto: string }; error: null }) => void;
    mockLeer.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolverVieja = res;
        }),
    );
    const lecturaVieja = leerProyectoUnaVez(proyecto);
    invalidarLecturaProyecto();
    resolverVieja({ data: { nombreProyecto: 'viejo' }, error: null });
    await lecturaVieja;

    mockLeer.mockResolvedValueOnce({ data: { nombreProyecto: 'fresco' }, error: null });
    const lecturaNueva = await leerProyectoUnaVez(proyecto);
    expect(lecturaNueva.estado).toBe('datos');
    if (lecturaNueva.estado === 'datos') {
      expect(lecturaNueva.data.nombreProyecto).toBe('fresco');
    }
    expect(mockLeer).toHaveBeenCalledTimes(2);
  });

  it('cambio de cuenta (invalidación total): una respuesta tardía no contamina el siguiente proyecto', async () => {
    let resolverCuentaA!: (v: { data: { nombreProyecto: string }; error: null }) => void;
    mockLeer.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolverCuentaA = res;
        }),
    );
    const lecturaCuentaA = leerProyectoUnaVez(proyecto);
    // Logout / cambio de cuenta
    invalidarLecturaProyecto();
    // La cuenta B lee el mismo id mientras la respuesta de la cuenta A sigue en camino
    mockLeer.mockResolvedValueOnce({ data: { nombreProyecto: 'cuentaB' }, error: null });
    const lecturaCuentaB = await leerProyectoUnaVez(proyecto);
    // Llega tarde la respuesta de la cuenta A
    resolverCuentaA({ data: { nombreProyecto: 'cuentaA' }, error: null });
    await lecturaCuentaA;

    // La caché conserva los datos de cuenta B y no se re-consulta
    const lecturaCache = await leerProyectoUnaVez(proyecto);
    expect(lecturaCuentaB.estado).toBe('datos');
    expect(lecturaCache.estado).toBe('datos');
    if (lecturaCache.estado === 'datos') {
      expect(lecturaCache.data.nombreProyecto).toBe('cuentaB');
    }
    expect(mockLeer).toHaveBeenCalledTimes(2);
  });

  it('fallo en vuelo retira la promesa y permite reintentar', async () => {
    let resolverError!: (v: { data: null; error: string }) => void;
    mockLeer.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolverError = res;
        }),
    );
    const p1 = leerProyectoUnaVez(proyecto);
    const p2 = leerProyectoUnaVez(proyecto);
    expect(mockLeer).toHaveBeenCalledTimes(1);
    resolverError({ data: null, error: 'timeout' });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.estado).toBe('error');
    expect(r2.estado).toBe('error');

    mockLeer.mockResolvedValueOnce({ data: { plans_meta: [] }, error: null });
    const reintento = await leerProyectoUnaVez(proyecto);
    expect(reintento.estado).toBe('datos');
    expect(mockLeer).toHaveBeenCalledTimes(2);
  });

  it('consumidor que llega tarde a una generación vieja obtiene una lectura fresca única', async () => {
    let resolverVieja!: (v: { data: { nombreProyecto: string }; error: null }) => void;
    let resolverFresca!: (v: { data: { nombreProyecto: string }; error: null }) => void;
    mockLeer
      .mockImplementationOnce(
        () =>
          new Promise((res) => {
            resolverVieja = res;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((res) => {
            resolverFresca = res;
          }),
      );

    const pVieja = leerProyectoUnaVez(proyecto);
    invalidarLecturaProyecto();

    // Dos consumidores llegan en la nueva generación mientras pVieja sigue en vuelo:
    // arrancan UNA sola lectura fresca y la comparten entre sí.
    const pFresca1 = leerProyectoUnaVez(proyecto);
    const pFresca2 = leerProyectoUnaVez(proyecto);
    expect(mockLeer).toHaveBeenCalledTimes(2);

    resolverVieja({ data: { nombreProyecto: 'viejo' }, error: null });
    resolverFresca({ data: { nombreProyecto: 'fresco' }, error: null });

    const [, r1, r2] = await Promise.all([pVieja, pFresca1, pFresca2]);
    expect(r1.estado).toBe('datos');
    expect(r2).toEqual(r1);
    if (r1.estado === 'datos') {
      expect(r1.data.nombreProyecto).toBe('fresco');
    }
    expect(mockLeer).toHaveBeenCalledTimes(2);
  });
});
