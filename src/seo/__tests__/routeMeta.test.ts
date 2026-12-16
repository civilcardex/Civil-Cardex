import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Redirects permanentes servidos por Pages (public/_redirects): origen -> {destino, estado}. */
const REDIRECTS = new Map(
  readFileSync(join(process.cwd(), 'public', '_redirects'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l.trim() && !l.trim().startsWith('#'))
    .map((l) => {
      const [source, destination, status] = l.trim().split(/\s+/);
      return [source, { destination, status }] as const;
    }),
);
import { docData } from '../../modules/civilflow/pages/docs/data/index.ts';
import { DOC_CATEGORIES, ROUTE_META, SITE_URL, docsPath, metaDeRuta } from '../routeMeta.ts';

/**
 * Las metas de las rutas públicas salen de UNA sola tabla (routeMeta.ts): el prerender la
 * consume para el HTML y las páginas la consumen en el cliente. Si divergen, el crawler ve
 * una cosa y el navegador otra.
 */

describe('ROUTE_META', () => {
  it('cada ruta tiene título, descripción, changefreq y prioridad', () => {
    for (const m of ROUTE_META) {
      expect(m.path.startsWith('/'), `${m.path} debe empezar con /`).toBe(true);
      expect(m.title.length, `${m.path} sin título`).toBeGreaterThan(0);
      expect(m.description.length, `${m.path} sin descripción`).toBeGreaterThan(50);
      expect(['monthly', 'weekly', 'yearly']).toContain(m.changefreq);
      expect(m.priority).toMatch(/^(0\.\d|1\.0)$/);
    }
  });

  it('no hay rutas repetidas', () => {
    const paths = ROUTE_META.map((m) => m.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('las categorías públicas de documentación tienen ruta y metadatos únicos', () => {
    // 25 rutas propias (…, /privacidad, /reembolsos, /cookies, 12 artículos Aprender) + una por categoría de docs.
    expect(ROUTE_META).toHaveLength(25 + DOC_CATEGORIES.length);
    expect(SITE_URL).toBe('https://www.civilcardex.com');
    expect(DOC_CATEGORIES.map(({ id }) => id).sort()).toEqual(Object.keys(docData).sort());
    const redirects = new Map([...REDIRECTS].map(([s, r]) => [s, r.destination]));
    for (const category of DOC_CATEGORIES) {
      // Slug esperado re-derivado a mano (NFD sin diacríticos, minúsculas, guiones): si
      // routeMeta.ts cambia un slug literal, este cruce contra docData y los redirects
      // de public/_redirects tiene que fallar — por eso NO se importa ninguna regla de slug.
      const nombre = docData[category.id].name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const modulo = category.id.startsWith('manager') ? 'manager' : 'flow';
      expect(category.slug).toBe(`${modulo}-${nombre}`);
      expect(metaDeRuta(docsPath(category.id))?.title).toContain(category.title);
      expect(redirects.get(`/docs/${category.id}`)).toBe(docsPath(category.id));
    }
  });

  it('/docs usa su título completo con marca como título', () => {
    expect(metaDeRuta('/docs')).toMatchObject({
      title: 'Documentación de Civil Flow y Civil Manager',
    });
  });

  it('/aprender existe como índice: SIN articulo (no es un artículo)', () => {
    const indice = ROUTE_META.find((m) => m.path === '/aprender');
    expect(indice).toBeTruthy();
    expect(indice?.articulo).toBeUndefined();
    expect(indice?.title.length).toBeGreaterThan(0);
    // el índice lista las entradas con articulo: 2 originales + Batch A (4) + Batch B/C (6) = 12
    expect(ROUTE_META.filter((m) => m.articulo).length).toBeGreaterThanOrEqual(12);
  });

  it('las rutas de artículo llevan articulo completo y ninguna otra lo lleva', () => {
    for (const m of ROUTE_META) {
      if (m.path.startsWith('/aprender/')) {
        expect(m.articulo, `${m.path} sin articulo`).toBeTruthy();
        expect(m.articulo?.autor.length, `${m.path} sin autor`).toBeGreaterThan(0);
        expect(m.articulo?.fechaPublicacion, `${m.path} sin fecha YYYY-MM-DD`).toMatch(
          /^\d{4}-\d{2}-\d{2}$/,
        );
        expect(
          m.articulo?.descripcion.length,
          `${m.path} sin descripción de artículo`,
        ).toBeGreaterThan(50);
      } else {
        expect(m.articulo, `${m.path} no debería llevar articulo`).toBeUndefined();
      }
    }
  });

  it('Método Hunter vive en /aprender y la sección legacy /aprende redirige', () => {
    expect(ROUTE_META.find((m) => m.path === '/aprender/metodo-hunter')?.articulo).toBeTruthy();
    expect(metaDeRuta('/aprende/metodo-hunter')).toBeNull();
    expect(ROUTE_META.some((m) => m.path.startsWith('/aprende/'))).toBe(false);
    expect(REDIRECTS.get('/aprende')).toEqual({ destination: '/aprender', status: '301' });
    expect(REDIRECTS.get('/aprende/*')).toEqual({ destination: '/aprender/:splat', status: '301' });
    expect(REDIRECTS.get('/aprender/hunter-ntc-1500')).toEqual({
      destination: '/aprender/metodo-hunter',
      status: '301',
    });
  });

  it('las rutas privadas (login, registro, visor) NO se prerenderizan', () => {
    const paths = ROUTE_META.map((m) => m.path);
    for (const privada of ['/login', '/register', '/restablecer', '/visor', '/perfil']) {
      expect(paths).not.toContain(privada);
    }
  });
});

describe('metaDeRuta', () => {
  it('devuelve título y descripción de la ruta', () => {
    const meta = metaDeRuta('/pricing');
    expect(meta?.title).toBeTruthy();
    expect(meta?.description.length).toBeGreaterThan(50);
  });

  it('acepta la ruta con barra final', () => {
    expect(metaDeRuta('/pricing/')?.title).toBe(metaDeRuta('/pricing')?.title);
  });

  it('la raíz es "/"', () => {
    expect(metaDeRuta('/')?.title).toBeTruthy();
  });

  it('una ruta desconocida devuelve null (la página define sus propias metas)', () => {
    expect(metaDeRuta('/ruta-que-no-existe')).toBe(null);
  });
});
