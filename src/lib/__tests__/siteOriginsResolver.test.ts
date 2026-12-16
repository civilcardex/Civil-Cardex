import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CLAVE_INTENCION,
  consumirIntencionNavegacion,
  esIntencionValida,
  guardarIntencionNavegacion,
  leerIntencionNavegacion,
  limpiarIntencionNavegacion,
  resolverDestino,
} from '../siteOrigins.ts';

/** Cobertura de cada fila del contrato §3: el resolvedor único traduce/cruza/error sin montar editores ajenos. */
const UUID = '316b6fcc-57de-4e7c-a1d2-edf0a53e5fb5';

describe('resolverDestino: filas §3', () => {
  it('públicas de www se quedan en www', () => {
    expect(resolverDestino('www', '/')).toMatchObject({
      tipo: 'interno',
      host: 'www',
      destino: '/',
    });
    expect(resolverDestino('www', '/aprender/metodo-hunter').host).toBe('www');
    expect(resolverDestino('www', '/civilflow')).toMatchObject({ host: 'www' });
    expect(resolverDestino('www', '/terminos').host).toBe('www');
    expect(resolverDestino('app', '/').tipo).toBe('external');
  });
  it('login/register/restablecer → app misma ruta', () => {
    for (const p of ['/login', '/register', '/restablecer'])
      expect(resolverDestino('www', p)).toMatchObject({
        tipo: 'external',
        host: 'app',
        destino: p,
      });
  });
  it('perfil/proyectos → app /proyectos', () => {
    expect(resolverDestino('www', '/perfil')).toMatchObject({
      tipo: 'legacy',
      host: 'app',
      destino: '/proyectos',
    });
    expect(resolverDestino('app', '/proyectos')).toMatchObject({
      host: 'app',
      destino: '/proyectos',
    });
  });
  it('empresa y catalogomaestro → app', () => {
    expect(resolverDestino('www', '/empresa')).toMatchObject({ host: 'app', destino: '/empresa' });
    expect(resolverDestino('www', '/catalogomaestro')).toMatchObject({
      tipo: 'legacy',
      host: 'app',
      destino: '/catalogo',
    });
  });
  it('civilflowareatrabajo traduce pestaña (ejemplo §3)', () => {
    expect(resolverDestino('www', `/civilflowareatrabajo/${UUID}/cargaPlanos`)).toMatchObject({
      tipo: 'legacy',
      host: 'app',
      destino: `/flow/${UUID}/planos`,
    });
    expect(resolverDestino('app', `/flow/${UUID}/informacionGeneral`).destino).toBe(
      `/flow/${UUID}/general`,
    );
    expect(resolverDestino('app', `/flow/${UUID}/dibujoRedes`).destino).toBe(`/flow/${UUID}/visor`);
  });
  it('civilmanagerareatrabajo conserva sección y catálogo', () => {
    expect(
      resolverDestino('www', `/civilmanagerareatrabajo/${UUID}/catalogos/equipos`).destino,
    ).toBe(`/manager/${UUID}/catalogos/equipos`);
    expect(resolverDestino('www', `/civilmanagerareatrabajo/${UUID}/apus`).destino).toBe(
      `/manager/${UUID}/apus`,
    );
  });
  it('dibujoRedes/visor → visor de app sin UUID inventados', () => {
    expect(resolverDestino('www', `/dibujoRedes/${UUID}`)).toMatchObject({
      host: 'app',
      destino: `/flow/${UUID}/dibujo`,
    });
    expect(resolverDestino('www', '/dibujoRedes').destino).toBe('/flow/dibujo');
    expect(resolverDestino('www', '/visor').destino).toBe('/flow/dibujo');
    expect(resolverDestino('www', '/visor/sufijo-arbitrario').tipo).toBe('error');
  });
  it('UUID inválido o combo incompatible → error (sin editor)', () => {
    expect(resolverDestino('app', '/flow/no-uuid/planos').tipo).toBe('error');
    expect(resolverDestino('app', `/flow/${UUID}/pestana-falsa`).tipo).toBe('error');
    expect(resolverDestino('app', `/flow/${UUID}/planos/extra`).tipo).toBe('error');
    expect(resolverDestino('app', `/manager/${UUID}/catalogos/falso`).tipo).toBe('error');
    // Unificación ponytail Fase 1: los mismos combos que el guard rechaza (parser compartido).
    expect(resolverDestino('app', `/manager/${UUID}/apus/insumos`).tipo).toBe('error');
    expect(resolverDestino('app', `/manager/${UUID}/unknown`).tipo).toBe('error');
    expect(resolverDestino('app', '/manager/catalogos/falso').tipo).toBe('error');
    expect(resolverDestino('app', '/flow/planos/extra').tipo).toBe('error');
  });
  it('solo-pestaña flow y solo-sección manager (que sí emite el builder) no son error', () => {
    expect(resolverDestino('app', '/flow/planos')).toMatchObject({
      host: 'app',
      destino: '/flow/planos',
    });
    expect(resolverDestino('www', '/civilflowareatrabajo/parametrosDiseno')).toMatchObject({
      tipo: 'legacy',
      destino: '/flow/parametros',
    });
    expect(resolverDestino('app', '/manager/catalogos/insumos')).toMatchObject({
      host: 'app',
      destino: '/manager/catalogos/insumos',
    });
    expect(resolverDestino('app', '/manager/catalogos')).toMatchObject({
      destino: '/manager/catalogos',
    });
    expect(resolverDestino('app', '/flow/dibujo')).toMatchObject({
      host: 'app',
      destino: '/flow/dibujo',
    });
  });
  it('áreas sin ID, pricing y welcome', () => {
    expect(resolverDestino('www', '/planos')).toMatchObject({
      tipo: 'legacy',
      host: 'app',
      destino: '/flow',
    });
    expect(resolverDestino('www', '/dashboard').destino).toBe('/flow');
    expect(resolverDestino('app', '/pricing', '?modulo=flow').host).toBe('www');
    expect(resolverDestino('www', '/pricing', '?ref=X')).toMatchObject({
      tipo: 'interno',
      host: 'www',
    });
    expect(resolverDestino('www', '/welcome')).toMatchObject({ host: 'app', destino: '/welcome' });
    expect(resolverDestino('app', '/welcome', '?ref=X')).toMatchObject({
      tipo: 'interno',
      host: 'app',
    });
  });
  it('docs → docs y ruta desconocida → error', () => {
    expect(resolverDestino('www', '/docs')).toMatchObject({
      tipo: 'external',
      host: 'docs',
      destino: '/',
    });
    expect(resolverDestino('www', '/docs/flow/gas')).toMatchObject({
      host: 'docs',
      destino: '/flow/gas',
    });
    expect(resolverDestino('www', '/ruta-que-no-existe').tipo).toBe('error');
  });
  it('conserva query y hash al traducir', () => {
    expect(
      resolverDestino('www', `/civilflowareatrabajo/${UUID}/cargaPlanos`, '?a=1', '#s').destino,
    ).toBe(`/flow/${UUID}/planos?a=1#s`);
  });
});

describe('intención pre-login', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    });
  });
  it('acepta ruta interna válida y consume una sola vez', () => {
    guardarIntencionNavegacion(`/flow/${UUID}/planos?a=1#s`);
    expect(leerIntencionNavegacion()).toBe(`/flow/${UUID}/planos?a=1#s`);
    expect(consumirIntencionNavegacion()).toBe(`/flow/${UUID}/planos?a=1#s`);
    expect(consumirIntencionNavegacion()).toBeNull();
  });
  it('rechaza externas, login y errores del resolvedor', () => {
    expect(esIntencionValida('https://evil.test/x')).toBe(false);
    expect(esIntencionValida('//evil.test')).toBe(false);
    expect(esIntencionValida('/login')).toBe(false);
    expect(esIntencionValida('/flow/no-uuid')).toBe(false);
    guardarIntencionNavegacion('https://evil.test');
    expect(sessionStorage.getItem(CLAVE_INTENCION)).toBeNull();
  });
  it.each(['/flow/dibujo', `/flow/${UUID}/dibujo`])('restaura %s al iniciar sesión', (path) => {
    const url = path + '?piso=2#red';
    guardarIntencionNavegacion(url);
    expect(consumirIntencionNavegacion()).toBe(url);
    expect(consumirIntencionNavegacion()).toBeNull();
    expect(esIntencionValida('/flow/invalido/dibujo')).toBe(false);
    expect(esIntencionValida(path + '/extra')).toBe(false);
  });
  it('limpiar borra la intención', () => {
    guardarIntencionNavegacion('/proyectos');
    limpiarIntencionNavegacion();
    expect(leerIntencionNavegacion()).toBeNull();
  });
  it.each(['flow', 'manage'])('retoma la creación en %s una vez', (modulo) => {
    const path = '/proyectos?crear=' + modulo;
    guardarIntencionNavegacion(path);
    expect(consumirIntencionNavegacion()).toBe(path);
    expect(consumirIntencionNavegacion()).toBeNull();
  });
});
