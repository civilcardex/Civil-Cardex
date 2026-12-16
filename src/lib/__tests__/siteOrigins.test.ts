import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CM_CATALOGOS,
  CM_SECCIONES,
  SITE_TARGET,
  enlaceAbsoluto,
  esSplatAreaTrabajoValida,
  esUuid,
  familiaActual,
  originDe,
  parseFlowSplat,
  parseManagerSplat,
} from '../siteOrigins.ts';

/**
 * Destino de compilación por origen (www/app/docs): sin VITE_SITE_TARGET el build es www y la
 * familia emitida es la histórica; las funciones de origen devuelven URLs absolutas fijas.
 * Ej: enlaceAbsoluto('app', '/login') -> 'https://app.civilcardex.com/login'.
 */
describe('orígenes del sitio', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sin VITE_SITE_TARGET el destino por defecto es www', () => {
    expect(SITE_TARGET).toBe('www');
  });

  it('originDe devuelve el origen absoluto de cada destino', () => {
    expect(originDe('www')).toBe('https://www.civilcardex.com');
    expect(originDe('app')).toBe('https://app.civilcardex.com');
    expect(originDe('docs')).toBe('https://docs.civilcardex.com');
  });

  it('enlaceAbsoluto antepone el origen y normaliza la barra inicial', () => {
    expect(enlaceAbsoluto('app', '/login')).toBe('https://app.civilcardex.com/login');
    expect(enlaceAbsoluto('app', 'login')).toBe('https://app.civilcardex.com/login');
    expect(enlaceAbsoluto('www', '/')).toBe('https://www.civilcardex.com');
  });

  it('familiaActual coincide con el destino del build', () => {
    expect(familiaActual()).toBe(SITE_TARGET === 'www' ? 'antigua' : 'nueva');
  });

  it('catálogos compartidos: el parser y el validador usan las mismas secciones/catálogos', () => {
    expect(CM_SECCIONES).toEqual(['catalogos', 'apus', 'presupuestos']);
    expect(CM_CATALOGOS).toContain('insumos');
    expect(esUuid('316b6fcc-57de-4e7c-a1d2-edf0a53e5fb5')).toBe(true);
    expect(esUuid('123')).toBe(false);
    // Sin proyecto, solo-sección/pestaña es válido (la vista resuelve el activo, nunca por descarte).
    expect(parseManagerSplat('catalogos/insumos')).toEqual({
      seccion: 'catalogos',
      catalogoTab: 'insumos',
    });
    expect(parseFlowSplat('cargaPlanos')).toEqual({ tab: 'planos' });
    expect(parseFlowSplat('dibujo')).toEqual({ visor: true });
    expect(esSplatAreaTrabajoValida('manage', undefined, 'catalogos/insumos')).toBe(true);
    expect(esSplatAreaTrabajoValida('flow', undefined, 'unknown')).toBe(false);
  });

  it('un destino desconocido cae en www y uno conocido se respeta', async () => {
    vi.stubEnv('VITE_SITE_TARGET', 'otro');
    vi.resetModules();
    const desconocido = await import('../siteOrigins.ts');
    expect(desconocido.SITE_TARGET).toBe('www');
    expect(desconocido.familiaActual()).toBe('antigua');

    vi.stubEnv('VITE_SITE_TARGET', 'app');
    vi.resetModules();
    const app = await import('../siteOrigins.ts');
    expect(app.SITE_TARGET).toBe('app');
    expect(app.familiaActual()).toBe('nueva');
  });
});
