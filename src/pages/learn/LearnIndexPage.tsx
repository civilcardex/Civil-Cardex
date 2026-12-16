import { Link } from 'react-router';
import Navbar from '../../components/Navbar.tsx';
import { usePageMeta } from '../../hooks/usePageMeta.ts';
import {
  docsPath,
  metaDeRuta,
  ROUTE_META,
  type ArticuloMeta,
  type RouteMeta,
} from '../../seo/routeMeta.ts';
import { enlaceEntreHosts } from '../../lib/siteOrigins.ts';

/** Fecha ISO (YYYY-MM-DD) a texto legible en español con mes largo. Ej: '2026-11-11' -> '11 de noviembre de 2026'.
 *  El 'T00:00:00' fuerza medianoche LOCAL: sin él, JS lee la fecha como UTC y en Colombia (UTC-5) muestra el día anterior. */
function fechaLegible(iso: string): string {
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${iso}T00:00:00`));
}

/** Índice Aprende (/aprender): lee los artículos de ROUTE_META (entradas con `articulo`), sin lista a mano —registrar ahí basta para entrar al índice—.
 *  Mismo cascarón visual que ArticlePage; el JSON-LD lo inyecta el prerender, aquí no se duplica.
 *  Ej: una entrada nueva en ROUTE_META aparece sola en la lista. */
export default function LearnIndexPage() {
  usePageMeta(metaDeRuta('/aprender')?.title, metaDeRuta('/aprender')?.description);
  const articulos = ROUTE_META.filter(
    (m): m is RouteMeta & { articulo: ArticuloMeta } => m.articulo !== undefined,
  );
  /* Agrupa por categoría (ArticuloMeta.categoria) en orden de primera aparición en ROUTE_META;
   * sin categoría cae en «General». Ej: Hunter y Hazen-Williams bajo «Agua fría». */
  const grupos: { categoria: string; items: (RouteMeta & { articulo: ArticuloMeta })[] }[] = [];
  for (const m of articulos) {
    const categoria = m.articulo.categoria ?? 'General';
    const existente = grupos.find((g) => g.categoria === categoria);
    if (existente) existente.items.push(m);
    else grupos.push({ categoria, items: [m] });
  }
  return (
    <div className="landing-root min-h-screen bg-surface-bg text-on-surface flex flex-col">
      <Navbar />
      <main className="flex-1 pt-16">
        <div className="max-w-3xl mx-auto w-full min-w-0 px-4 py-10">
          <header>
            <p className="text-[11px] font-mono uppercase tracking-widest text-on-surface-variant mb-3">
              Aprende · Ingeniería hidrosanitaria
            </p>
            <h1 className="text-headline-sm font-bold text-on-surface leading-tight">Aprende</h1>
            <p className="text-[14px] text-on-surface-variant mt-3 leading-relaxed">
              Guías de diseño para proyectos en América Latina: redes hidrosanitarias, agua
              caliente, gas, contra incendio, equipos de presión, presupuestos y normativa por país,
              con ejemplos numéricos. Consulta la{' '}
              <Link
                to={enlaceEntreHosts('docs', docsPath('normas_pais'))}
                className="text-primary underline"
              >
                normativa por país
              </Link>{' '}
              antes de aplicar un criterio a tu proyecto.
            </p>
          </header>

          {grupos.map((g) => (
            <section key={g.categoria} className="mt-8">
              <h2 className="text-[12px] font-mono uppercase tracking-widest text-on-surface-variant">
                {g.categoria}
              </h2>
              <ul className="mt-4 space-y-4">
                {g.items.map((m) => (
                  <li key={m.path}>
                    <article className="border border-outline-variant rounded-lg p-5 transition-colors hover:border-on-surface-variant">
                      <h3 className="text-[17px] font-bold leading-snug">
                        <Link
                          to={m.path}
                          className="text-on-surface hover:text-primary transition-colors"
                        >
                          {m.title}
                        </Link>
                      </h3>
                      <p className="text-[13.5px] text-on-surface-variant mt-2 leading-relaxed">
                        {m.articulo.descripcion}
                      </p>
                      <div className="flex items-center gap-2 mt-3 text-[12px] text-on-surface-variant">
                        <span aria-hidden="true" className="material-symbols-outlined text-base!">
                          calendar_today
                        </span>
                        <time dateTime={m.articulo.fechaPublicacion}>
                          {fechaLegible(m.articulo.fechaPublicacion)}
                        </time>
                        <span aria-hidden="true">·</span>
                        <span>{m.articulo.autor}</span>
                      </div>
                    </article>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}
