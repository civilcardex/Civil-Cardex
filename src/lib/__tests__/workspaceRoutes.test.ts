import { describe, expect, it } from 'vitest';
import { resolverDestino } from '../siteOrigins.ts';
import {
  esSplatAreaTrabajoValida,
  extraerSufijoFlow,
  extraerSufijoManager,
  normalizarRutaAreaTrabajo,
  parseFlowPath,
  parseFlowSplat,
  parseManagerPath,
  parseManagerSplat,
  proyectoDesdeRuta,
  rutaCatalogo,
  rutaEmpresa,
  rutaFlow,
  rutaManager,
  rutaPerfil,
  rutaVisor,
} from '../workspaceRoutes.ts';

const A = '316b6fcc-57de-4e7c-a1d2-edf0a53e5fb5';
const B = '6f0a1d2e-3b4c-4d5e-8f9a-0b1c2d3e4f5a';

/**
 * Guard de la Fase 1: la lectura y la construcción de rutas de área de trabajo viven en un
 * solo módulo y ambas familias se leen con la misma intención. Si un constructor cambia su
 * formato sin cambiar su lector, estos tests fallan antes de tocar la navegación real.
 * Ej: rutaFlow(A, 'planos') debe volver a parsearse como { proyectoId: A, tab: 'planos' }.
 */
describe('rutas de área de trabajo', () => {
  it('construir y leer devuelve la misma intención en la familia antigua', () => {
    expect(parseFlowSplat(rutaFlow(A, 'planos').replace('/civilflowareatrabajo', ''))).toEqual({
      proyectoId: A,
      tab: 'planos',
    });
    expect(
      parseManagerSplat(
        rutaManager(A, 'catalogos', 'equipos').replace('/civilmanagerareatrabajo', ''),
      ),
    ).toEqual({ proyectoId: A, seccion: 'catalogos', catalogoTab: 'equipos' });
  });

  it('construir y leer devuelve la misma intención en la familia nueva', () => {
    expect(rutaFlow(A, 'planos', 'nueva')).toBe(`/flow/${A}/planos`);
    expect(parseFlowSplat(rutaFlow(A, 'planos', 'nueva').replace('/flow', ''))).toEqual({
      proyectoId: A,
      tab: 'planos',
    });
    expect(rutaManager(A, 'apus', undefined, 'nueva')).toBe(`/manager/${A}/apus`);
    expect(
      parseManagerSplat(rutaManager(A, 'apus', undefined, 'nueva').replace('/manager', '')),
    ).toEqual({ proyectoId: A, seccion: 'apus' });
  });

  it('la familia por defecto sigue siendo la antigua (no se emite nada nuevo)', () => {
    expect(rutaFlow(A, 'info')).toBe(`/civilflowareatrabajo/${A}/informacionGeneral`);
    expect(rutaManager(A, 'presupuestos')).toBe(`/civilmanagerareatrabajo/${A}/presupuestos`);
    expect(rutaVisor(A)).toBe(`/dibujoRedes/${A}`);
    expect(rutaPerfil()).toBe('/perfil');
    expect(rutaCatalogo()).toBe('/catalogomaestro');
    expect(rutaEmpresa()).toBe('/empresa');
  });

  it('los constructores nuevos de visor, perfil y catálogo usan la ruta de destino', () => {
    expect(rutaVisor(A, 'nueva')).toBe(`/flow/${A}/dibujo`);
    expect(rutaVisor(undefined, 'nueva')).toBe('/flow/dibujo');
    expect(rutaPerfil('nueva')).toBe('/proyectos');
    expect(rutaCatalogo('nueva')).toBe('/catalogo');
    expect(rutaEmpresa('nueva')).toBe('/empresa');
  });

  it('la pestaña inválida se omite al construir y se marca al leer (nunca se ignora en silencio)', () => {
    expect(rutaFlow(A, 'no-existe')).toBe(`/civilflowareatrabajo/${A}`);
    expect(parseFlowSplat(`${A}/no-existe`)).toEqual({ proyectoId: A, invalido: 'no-existe' });
    expect(parseManagerSplat(`${A}/catalogos/no-existe`)).toEqual({
      proyectoId: A,
      seccion: 'catalogos',
      invalido: 'no-existe',
    });
  });

  it('un identificador antiguo no se convierte en proyecto ni en destino editable', () => {
    expect(parseFlowSplat('123')).toEqual({ legacyId: '123' });
    expect(parseManagerSplat('123')).toEqual({ legacyId: '123' });
    expect(normalizarRutaAreaTrabajo('/civilflowareatrabajo/123')).toBe(
      '/civilflowareatrabajo/123',
    );
    expect(normalizarRutaAreaTrabajo('/manager/123')).toBe('/manager/123');
  });

  it('normalizar dos veces da el mismo resultado (idempotente) en ambas familias', () => {
    const casos = [
      `/civilflowareatrabajo/${A}/cargaPlanos`,
      `/flow/${A}/planos`,
      `/civilflowareatrabajo/${A}`,
      `/flow/${A}`,
      `/civilmanagerareatrabajo/${A}/catalogos/equipos`,
      `/manager/${A}/catalogos/equipos`,
      `/manager/${A}`,
      '/civilflowareatrabajo',
      '/flow',
    ];
    for (const ruta of casos) {
      const una = normalizarRutaAreaTrabajo(ruta);
      expect(normalizarRutaAreaTrabajo(una), ruta).toBe(una);
    }
  });

  it('el pathname completo se lee extrayendo el prefijo una sola vez', () => {
    expect(extraerSufijoFlow(`/civilflowareatrabajo/${A}/cargaPlanos`)).toBe(`${A}/cargaPlanos`);
    expect(extraerSufijoFlow(`/flow/${A}/general`)).toBe(`${A}/general`);
    expect(extraerSufijoFlow('/flow')).toBe('');
    expect(extraerSufijoFlow('/pricing')).toBeNull();
    expect(extraerSufijoManager(`/manager/${A}/apus`)).toBe(`${A}/apus`);
    expect(extraerSufijoManager('/docs')).toBeNull();
    expect(parseFlowPath(`/civilflowareatrabajo/${A}/cargaPlanos`)).toEqual({
      proyectoId: A,
      tab: 'planos',
    });
    expect(parseFlowPath('/otra-cosa')).toEqual({});
    expect(parseManagerPath(`/manager/${B}/presupuestos`)).toEqual({
      proyectoId: B,
      seccion: 'presupuestos',
    });
  });

  it('el guard de suscripción resuelve solo UUIDs válidos y nunca por descarte', () => {
    expect(proyectoDesdeRuta('flow', A)).toBe(A);
    expect(proyectoDesdeRuta('flow', 'no-uuid')).toBeUndefined();
    expect(proyectoDesdeRuta('flow', undefined, `${A}/planos`)).toBe(A);
    expect(proyectoDesdeRuta('manage', undefined, `${B}/catalogos`)).toBe(B);
    // null = inválido explícito: el guard no debe caer al proyecto activo por descarte.
    expect(proyectoDesdeRuta('flow', undefined, '123')).toBeNull();
    expect(proyectoDesdeRuta('flow', undefined, `${A}/unknown`)).toBeNull();
    expect(proyectoDesdeRuta('manage', undefined, undefined)).toBeUndefined();
  });
});

/**
 * Round-trip de la unificación (auditoría ponytail Fase 1, 2026-12): CADA dirección que un
 * constructor emite debe ser aceptada por el parser, por el validador del guard y por el
 * resolvedor — el generador nunca produce una dirección que otro rechace o ignore en silencio.
 * Ej: rutaManager(undefined, 'catalogos', 'insumos', 'nueva') es válida en las 3 capas.
 */
describe('round-trip builder → parser → guard → resolvedor', () => {
  const FAMILIAS = ['antigua', 'nueva'] as const;

  for (const familia of FAMILIAS) {
    it(`flow: cada ruta generada conserva proyecto y pestaña (${familia})`, () => {
      for (const tab of [
        undefined,
        'info',
        'planos',
        'datos',
        'visor',
        'redes',
        'iso',
        'inf',
        'crit',
      ]) {
        for (const proyecto of [undefined, A]) {
          const ruta = rutaFlow(proyecto, tab ?? null, familia);
          const parseado = parseFlowPath(ruta);
          expect(parseado.legacyId, ruta).toBeUndefined();
          expect(parseado.invalido, ruta).toBeUndefined();
          expect(parseado.proyectoId, ruta).toBe(proyecto);
          expect(parseado.tab, ruta).toBe(tab);
          const sufijo = extraerSufijoFlow(ruta);
          expect(esSplatAreaTrabajoValida('flow', undefined, sufijo ?? ''), ruta).toBe(true);
          expect(resolverDestino('app', ruta).tipo, ruta).not.toBe('error');
        }
      }
    });

    it(`manager: cada ruta generada conserva proyecto, sección y catálogo (${familia})`, () => {
      const casos: Array<[string | undefined, string | undefined, string | undefined]> = [
        [undefined, undefined, undefined],
        [undefined, 'catalogos', undefined],
        [undefined, 'catalogos', 'insumos'],
        [undefined, 'apus', undefined],
        [undefined, 'presupuestos', undefined],
        [A, undefined, undefined],
        [A, 'catalogos', 'equipos'],
        [A, 'apus', undefined],
        [A, 'presupuestos', undefined],
        [B, 'catalogos', 'proveedores'],
      ];
      for (const [proyecto, seccion, catalogoTab] of casos) {
        const ruta = rutaManager(proyecto, seccion, catalogoTab, familia);
        const parseado = parseManagerPath(ruta);
        expect(parseado.legacyId, ruta).toBeUndefined();
        expect(parseado.invalido, ruta).toBeUndefined();
        expect(parseado.proyectoId, ruta).toBe(proyecto);
        expect(parseado.seccion, ruta).toBe(seccion);
        expect(parseado.catalogoTab, ruta).toBe(catalogoTab);
        const sufijo = extraerSufijoManager(ruta);
        expect(esSplatAreaTrabajoValida('manage', undefined, sufijo ?? ''), ruta).toBe(true);
        expect(resolverDestino('app', ruta).tipo, ruta).not.toBe('error');
      }
    });
  }

  it('visor: ambas formas generadas son válidas y el resolvedor las cruza a app', () => {
    for (const ruta of [rutaVisor(A, 'nueva'), rutaVisor(undefined, 'nueva')]) {
      expect(parseFlowPath(ruta).visor, ruta).toBe(true);
      expect(resolverDestino('app', ruta).tipo, ruta).not.toBe('error');
    }
    expect(rutaVisor(A, 'nueva')).toBe(`/flow/${A}/dibujo`);
    expect(rutaVisor(undefined, 'nueva')).toBe('/flow/dibujo');
  });

  it('el builder nunca emite los combos que el guard/resolvedor rechazan', () => {
    // El catálogo se omite fuera de 'catalogos': /manager/<uuid>/apus/insumos no sale del builder.
    expect(rutaManager(A, 'apus', 'insumos', 'nueva')).toBe(`/manager/${A}/apus`);
    // La pestaña desconocida se omite: /flow/<uuid>/unknown no sale del builder.
    expect(rutaFlow(A, 'unknown', 'nueva')).toBe(`/flow/${A}`);
  });

  it.each([
    ['flow', `${A}/unknown`],
    ['flow', `${A}/planos/extra`],
    ['flow', `planos/extra`],
    ['manage', `${A}/apus/insumos`],
    ['manage', `${A}/unknown`],
    ['manage', `${A}/catalogos/equipos/extra`],
    ['manage', `catalogos/falso`],
    ['manage', `apus/insumos`],
    ['manage', `unknown`],
  ] as const)(
    'combo incompatible %s/%s: parser, guard y resolvedor coinciden en rechazar',
    (modulo, splat) => {
      const ruta = modulo === 'flow' ? `/flow/${splat}` : `/manager/${splat}`;
      const parseado = modulo === 'flow' ? parseFlowSplat(splat) : parseManagerSplat(splat);
      expect(parseado.invalido ?? parseado.legacyId, ruta).toBeTruthy();
      expect(esSplatAreaTrabajoValida(modulo, undefined, splat), ruta).toBe(false);
      expect(resolverDestino('app', ruta).tipo, ruta).toBe('error');
      expect(proyectoDesdeRuta(modulo, undefined, splat), ruta).toBeNull();
    },
  );
});
