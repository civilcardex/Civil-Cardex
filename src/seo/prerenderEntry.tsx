import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { AuthProvider } from '../context/AuthContext.tsx';
import LandingPage from '../pages/LandingPage.tsx';
import PricingPage from '../pages/PricingPage.tsx';
import DocsPage from '../modules/civilflow/pages/DocsPage.tsx';
import ModulePage from '../pages/ModulePage.tsx';
import TermsPage from '../pages/TermsPage.tsx';
import PrivacyPage from '../pages/PrivacyPage.tsx';
import RefundPage from '../pages/RefundPage.tsx';
import CookiesPage from '../pages/CookiesPage.tsx';
import HunterNtc1500Page from '../pages/learn/HunterNtc1500Page.tsx';
import SanTractiveForcePage from '../pages/learn/SanTractiveForcePage.tsx';
import HazenWilliamsPage from '../pages/learn/HazenWilliamsPage.tsx';
import DrainageUnitsPage from '../pages/learn/DrainageUnitsPage.tsx';
import ManningPartialFlowPage from '../pages/learn/ManningPartialFlowPage.tsx';
import RationalRainMethodPage from '../pages/learn/RationalRainMethodPage.tsx';
import HotWaterPage from '../pages/learn/HotWaterPage.tsx';
import GasRenouardPage from '../pages/learn/GasRenouardPage.tsx';
import RciSprinklerPage from '../pages/learn/RciSprinklerPage.tsx';
import PressureEquipmentPage from '../pages/learn/PressureEquipmentPage.tsx';
import ApuCostPage from '../pages/learn/ApuCostPage.tsx';
import CountryStandardPage from '../pages/learn/CountryStandardPage.tsx';
import LearnIndexPage from '../pages/learn/LearnIndexPage.tsx';
import { DOC_CATEGORIES, ROUTE_META, docsPath } from './routeMeta.ts';
import { SITE_TARGET } from '../lib/siteOrigins.ts';

/** Páginas públicas prerenderizables — las mismas rutas de ROUTE_META (src/seo/routeMeta.ts).
 *  Import DIRECTO (no lazy): renderToString de un lazy renderiza el fallback vacío. */
/** Índice /docs en el prerender: h1 propio «Documentación» + enlaces a cada guía. DocsPage
 *  por defecto abre la primera guía (su h1 contradecía el title del índice); la app en
 *  cliente no cambia — esto es solo la foto que indexa el crawler. */
const DocsIndexPrerender = () => (
  <main>
    <h1>Documentación</h1>
    <p>{ROUTE_META.find((m) => m.path === '/docs')?.description}</p>
    <ul>
      {DOC_CATEGORIES.map((c) => (
        <li key={c.id}>
          <a href={docsPath(c.id)}>{c.title}</a>
        </li>
      ))}
    </ul>
  </main>
);
const PAGES: Record<string, React.ReactNode> = {
  // '/' por artefacto: www = landing comercial; docs = DocsPage (índice en la raíz del host,
  // ROUTE_META_DOCS[0] con canónica docs). El resto de páginas www no se piden en docs.
  '/': SITE_TARGET === 'docs' ? <DocsPage /> : <LandingPage />,
  '/pricing': <PricingPage />,
  '/docs': <DocsIndexPrerender />,
  ...Object.fromEntries(DOC_CATEGORIES.map(({ id }) => [docsPath(id), <DocsPage />])),
  '/civilflow': <ModulePage moduleId="flow" />,
  '/civilstructure': <ModulePage moduleId="structure" />,
  '/civilterrain': <ModulePage moduleId="terrain" />,
  '/civilmanager': <ModulePage moduleId="manage" />,
  '/civilroads': <ModulePage moduleId="roads" />,
  '/terminos': <TermsPage />,
  '/privacidad': <PrivacyPage />,
  '/reembolsos': <RefundPage />,
  '/cookies': <CookiesPage />,
  '/aprender': <LearnIndexPage />,
  '/aprender/metodo-hunter': <HunterNtc1500Page />,
  '/aprender/fuerza-tractiva-sanitaria': <SanTractiveForcePage />,
  '/aprender/perdidas-hazen-williams': <HazenWilliamsPage />,
  '/aprender/ud-vs-uc': <DrainageUnitsPage />,
  '/aprender/manning-flujo-parcial': <ManningPartialFlowPage />,
  '/aprender/metodo-racional-lluvias': <RationalRainMethodPage />,
  '/aprender/agua-caliente': <HotWaterPage />,
  '/aprender/metodo-renouard-gas': <GasRenouardPage />,
  '/aprender/rociadores-densidad-area': <RciSprinklerPage />,
  '/aprender/equipos-presion-bombeo': <PressureEquipmentPage />,
  '/aprender/apu-costo-directo': <ApuCostPage />,
  '/aprender/verificar-norma-por-pais': <CountryStandardPage />,
};

/** Render en servidor (SSR, Server-Side Rendering) de una ruta pública. Sin datos de usuario (AuthProvider arranca sin sesión,
 *  los efectos no corren en renderToString) — el HTML nunca contiene nada user-specific. */
export function renderPage(url: string): string {
  const el = PAGES[url];
  if (!el) return '';
  return renderToString(
    <AuthProvider>
      <StaticRouter location={url}>{el}</StaticRouter>
    </AuthProvider>,
  );
}

/** Re-export para que scripts/prerender.mjs lea las metas del MISMO bundle que renderiza (una sola fuente, servidor y HTML no divergen).
 *  ROUTE_META_DOCS/SITE_URL_DOCS: el sitemap/canónica propios de docs (raíz + 17 categorías). */
export { ROUTE_META, ROUTE_META_DOCS, SITE_URL, SITE_URL_DOCS } from './routeMeta.ts';
