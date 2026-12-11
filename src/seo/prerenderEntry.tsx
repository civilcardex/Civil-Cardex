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
import LearnIndexPage from '../pages/learn/LearnIndexPage.tsx';
import { DOC_CATEGORIES, docsPath } from './routeMeta.ts';

/** Páginas públicas prerenderizables — las mismas rutas de ROUTE_META (src/seo/routeMeta.ts).
 *  Import DIRECTO (no lazy): renderToString de un lazy renderiza el fallback vacío. */
const PAGES: Record<string, React.ReactNode> = {
  '/': <LandingPage />,
  '/pricing': <PricingPage />,
  '/docs': <DocsPage />,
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
  '/aprende': <LearnIndexPage />,
  '/aprender/metodo-hunter': <HunterNtc1500Page />,
  '/aprende/fuerza-tractiva-sanitaria': <SanTractiveForcePage />,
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

/** Re-export para que scripts/prerender.mjs lea las metas del MISMO bundle que renderiza (una sola fuente, servidor y HTML no divergen). */
export { ROUTE_META, SITE_URL } from './routeMeta.ts';
