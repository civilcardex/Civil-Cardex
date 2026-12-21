import React, { Suspense, useEffect } from 'react';
import type { ReactNode } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigationType } from 'react-router';
import Layout from './layouts/Layout.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { ProtectedRoute } from './components/ProtectedRoute.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ROUTE_META_DOCS } from './seo/routeMeta.ts';
import { destinoDocs } from './lib/legacyEntries.ts';
import {
  SITE_TARGET,
  consumirIntencionNavegacion,
  enlaceAbsoluto,
  resolverDestino,
} from './lib/siteOrigins.ts';
import { GlobalAlertDialog } from './modules/civilflow/components/GlobalAlertDialog.tsx';
// LAZY: los providers de civilflow (Project/Tramos/Plans/Apparatus/Rainwater + strokesDb)
// solo se usan en /dibujoRedes y /civilflowareatrabajo — estáticos arrastraban ~210 KB de
// contexto+persistencia al preload de la HOME (saveToCloud chunk).
// Las rutas públicas redirigen a app. La condición de compilación evita distribuir
// los editores en www y docs, incluso cuando React.lazy se declara fuera del árbol.
const incluirPrivadas = import.meta.env.DEV || import.meta.env.VITE_SITE_TARGET === 'app';
function RutaPrivadaFueraDeApp(): never {
  throw new Error('El editor solo se publica en el destino app.');
}
const CivilFlowProviders = incluirPrivadas
  ? React.lazy(() =>
      import('./modules/civilflow/context/CivilFlowProviders.tsx').then((m) => ({
        default: m.CivilFlowProviders,
      })),
    )
  : RutaPrivadaFueraDeApp;
import { CargandoProyecto } from './modules/civilflow/components/shared/LoadingProject';

// Una sola pantalla de carga en toda la app: el Suspense y el gate de datos usan la MISMA pieza
// (CargandoProyecto), así abrir un proyecto no encadena dos pantallas distintas. El texto nombra
// lo que se está abriendo —el visor carga el PDF (planos y redes), el resto un proyecto— y lo
// elige la ruta para que el fallback de React y el preload de index.html digan lo mismo.
const Fallback = () => {
  const { pathname } = useLocation();
  return pathname.startsWith('/dibujoRedes') ||
    pathname.startsWith('/visor') ||
    pathname.endsWith('/dibujo') ? (
    <CargandoProyecto texto="Cargando planos y redes…" />
  ) : (
    <CargandoProyecto />
  );
};

// ponytail: Lazy/Guarded son tipos DISTINCTOS en la misma posición de ruta — navegar entre
// una ruta estática y una lazy REMONTA la frontera de error (limpia hasError). Intencional:
// el comportamiento original reutilizaba la instancia y arrastraba el estado de error entre
// rutas hasta pulsar Reintentar.
/** Envoltura de ruta ESTÁTICA (import directo): solo frontera de error, sin Suspense.
 *  Ej: / -> <Lazy><LandingPage /></Lazy>. */
function Lazy({ children }: { children: ReactNode }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
}

/** Envoltura de ruta LAZY: frontera de error + Suspense con el fallback único.
 *  Ej: /docs -> <Guarded><DocsPage /></Guarded>. */
function Guarded({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={<Fallback />}>{children}</Suspense>
    </ErrorBoundary>
  );
}

/** Adaptador de compatibilidad en www (Fase 6.4): el login ordinario y los editores ya no viven
 *  aquí; el resolvedor decide el destino y el documento cruza con replace (sin rebote atrás/adelante).
 *  Ej: www /login → app /login. Ruta desconocida → 404 de www (ningún editor sustituto). */
function CompatRedirect({ desde }: { desde: 'www' | 'app' | 'docs' }) {
  const { pathname, search, hash } = useLocation();
  const destino =
    desde !== 'docs' && /^\/docs(?:\/|$)/.test(pathname)
      ? ({ tipo: 'external', host: 'docs', destino: destinoDocs(pathname, search, hash) } as const)
      : resolverDestino(desde, pathname, search, hash);
  const externo =
    destino.tipo !== 'error' && destino.host !== SITE_TARGET
      ? enlaceAbsoluto(destino.host, destino.destino)
      : null;
  useEffect(() => {
    if (externo) window.location.replace(externo);
  }, [externo]);
  if (destino.tipo === 'error') return ELEMENTO_NOT_FOUND;
  if (destino.host === SITE_TARGET) return <Navigate to={destino.destino} replace />;
  return null;
}

/** Normaliza un alias histórico dentro de app UNA vez con reemplazo antes de montar el editor.
 *  Ej: /civilflowareatrabajo/<uuid>/cargaPlanos → /flow/<uuid>/planos. Enlace inválido → 404. */
function AliasApp() {
  const { pathname, search, hash } = useLocation();
  const destino = resolverDestino('app', pathname, search, hash);
  if (destino.tipo === 'error') return ELEMENTO_NOT_FOUND;
  const actual = `${pathname}${search}${hash}`;
  if (destino.destino === actual) return ELEMENTO_NOT_FOUND;
  return <Navigate to={destino.destino} replace />;
}

/** Redirige la sección legacy /aprende/<slug> a /aprender/<slug> conservando query y hash.
 *  Ej: /aprende/ud-vs-uc?x=1 -> /aprender/ud-vs-uc?x=1. En producción lo hace public/_redirects. */
function LegacyLearnRedirect() {
  const { pathname, search, hash } = useLocation();
  const resto = pathname.slice('/aprende'.length);
  return <Navigate to={`/aprender${resto}${search}${hash}`} replace />;
}

// Rutas ligeras - import estatico
import LandingPage from './pages/LandingPage.tsx';
import LoginPage from './pages/auth/LoginPage.tsx';
import RegisterPage from './pages/auth/RegisterPage.tsx';
import ResetPasswordPage from './pages/auth/ResetPasswordPage.tsx';
import TermsPage from './pages/TermsPage.tsx';
import PrivacyPage from './pages/PrivacyPage.tsx';
import RefundPage from './pages/RefundPage.tsx';
import CookiesPage from './pages/CookiesPage.tsx';
import CookieBanner from './components/CookieBanner.tsx';
import PricingPage from './pages/PricingPage.tsx';
import WelcomePage from './pages/WelcomePage.tsx';
import RequireModule from './components/subscriptions/RequireModule.tsx';

import NotFound from './pages/NotFound.tsx';

const ProfilePage = incluirPrivadas
  ? React.lazy(() => import('./pages/auth/ProfilePage.tsx'))
  : RutaPrivadaFueraDeApp;
const LocalRecoveryPage = React.lazy(() => import('./pages/LocalRecoveryPage.tsx'));

// Rutas pesadas - lazy
const ViewerPage = incluirPrivadas
  ? React.lazy(() => import('./modules/civilflow/pages/ViewerPage.tsx'))
  : RutaPrivadaFueraDeApp;
const DocsPage = React.lazy(() => import('./modules/civilflow/pages/DocsPage.tsx'));
const HunterNtc1500Page = React.lazy(() => import('./pages/learn/HunterNtc1500Page.tsx'));
const SanTractiveForcePage = React.lazy(() => import('./pages/learn/SanTractiveForcePage.tsx'));
const HazenWilliamsPage = React.lazy(() => import('./pages/learn/HazenWilliamsPage.tsx'));
const DrainageUnitsPage = React.lazy(() => import('./pages/learn/DrainageUnitsPage.tsx'));
const ManningPartialFlowPage = React.lazy(() => import('./pages/learn/ManningPartialFlowPage.tsx'));
const RationalRainMethodPage = React.lazy(() => import('./pages/learn/RationalRainMethodPage.tsx'));
const HotWaterPage = React.lazy(() => import('./pages/learn/HotWaterPage.tsx'));
const GasRenouardPage = React.lazy(() => import('./pages/learn/GasRenouardPage.tsx'));
const RciSprinklerPage = React.lazy(() => import('./pages/learn/RciSprinklerPage.tsx'));
const PressureEquipmentPage = React.lazy(() => import('./pages/learn/PressureEquipmentPage.tsx'));
const ApuCostPage = React.lazy(() => import('./pages/learn/ApuCostPage.tsx'));
const CountryStandardPage = React.lazy(() => import('./pages/learn/CountryStandardPage.tsx'));
const LearnIndexPage = React.lazy(() => import('./pages/learn/LearnIndexPage.tsx'));
const WorkAreaCivilFlowPage = incluirPrivadas
  ? React.lazy(() => import('./modules/civilflow/pages/WorkAreaCivilFlowPage.tsx'))
  : RutaPrivadaFueraDeApp;
const WorkAreaCivilManagerPage = incluirPrivadas
  ? React.lazy(() => import('./pages/WorkAreaCivilManagerPage.tsx'))
  : RutaPrivadaFueraDeApp;
const CatalogoMaestroPage = incluirPrivadas
  ? React.lazy(() => import('./modules/civilflow/pages/CatalogMasterPage.tsx'))
  : RutaPrivadaFueraDeApp;
const CompanyPage = incluirPrivadas
  ? React.lazy(() => import('./pages/CompanyPage.tsx'))
  : RutaPrivadaFueraDeApp;
const ModulePage = React.lazy(() => import('./pages/ModulePage.tsx'));

/** Sube al inicio SOLO en navegación nueva (PUSH/REPLACE, sin él /pricing heredaba la posición
 *  de la landing). En atrás/adelante (POP) el navegador ya restaura la posición y forzarla al
 *  tope la perdía.
 *  Ej: landing → /pricing sube; Atrás vuelve a la landing donde estabas. */
function ScrollToTop() {
  const { pathname } = useLocation();
  const navType = useNavigationType();
  useEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navType]);
  return null;
}

// Elementos compartidos por los tres árboles: la misma vista con la misma envoltura en cada
// ruta. El árbol se elige por SITE_TARGET (destino de compilación), nunca por pathname, así
// que navegar entre un alias y su ruta nueva no remonta proveedores ni fronteras.
const ELEMENTO_PERFIL = (
  <Guarded>
    <ProfilePage />
  </Guarded>
);
const ELEMENTO_EMPRESA = (
  <Guarded>
    <CompanyPage />
  </Guarded>
);
const ELEMENTO_CATALOGO = (
  <Guarded>
    <CatalogoMaestroPage />
  </Guarded>
);
// Área de Flow: RequireModule 'flow' + CivilFlowProviders, igual que hoy en /civilflowareatrabajo.
const ELEMENTO_FLOW = (
  <RequireModule modulo="flow">
    <ErrorBoundary>
      <CivilFlowProviders>
        <Suspense fallback={<Fallback />}>
          <WorkAreaCivilFlowPage />
        </Suspense>
      </CivilFlowProviders>
    </ErrorBoundary>
  </RequireModule>
);
// Área de Manager: RequireModule 'manage', igual que hoy en /civilmanagerareatrabajo.
const ELEMENTO_MANAGER = (
  <RequireModule modulo="manage">
    <Guarded>
      <WorkAreaCivilManagerPage />
    </Guarded>
  </RequireModule>
);
// Visor independiente: fuera de Layout y del ProtectedRoute general, con su frontera + proveedores.
const ELEMENTO_VISOR = (
  <ErrorBoundary>
    <RequireModule modulo="flow">
      <CivilFlowProviders>
        <Suspense fallback={<Fallback />}>
          <ViewerPage />
        </Suspense>
      </CivilFlowProviders>
    </RequireModule>
  </ErrorBoundary>
);
// Transferencia local entre orígenes (Fase 2D): exportar en el host viejo, importar en el nuevo.
const ELEMENTO_RECUPERACION = (
  <Guarded>
    <LocalRecoveryPage />
  </Guarded>
);
const ELEMENTO_DOCS = (
  <Guarded>
    <DocsPage />
  </Guarded>
);
const ELEMENTO_NOT_FOUND = (
  <Lazy>
    <NotFound />
  </Lazy>
);

/** Rutas ligeras con import directo (frontera de error sin Suspense). Ej: /login. Función
 *  (no componente): <Routes> exige hijos <Route> o <Fragment> — se llama, no se renderiza. */
function rutasLigeras(rutas: readonly (readonly [string, React.ComponentType])[]) {
  return rutas.map(([path, Pagina]) => (
    <Route
      key={path}
      path={path}
      element={
        <Lazy>
          <Pagina />
        </Lazy>
      }
    />
  ));
}

/** Área protegida común: ProtectedRoute + Layout con su frontera (el Navbar no desmonta el árbol). Función (no componente). */
function areaProtegida(children: ReactNode) {
  return (
    <Route element={<ProtectedRoute />}>
      <Route
        element={
          <ErrorBoundary>
            <Layout />
          </ErrorBoundary>
        }
      >
        {children}
      </Route>
    </Route>
  );
}

/** Tabla de rutas de www (idéntica a la histórica): públicas, lazy, redirects y 404. Ej: /civilflowareatrabajo exige sesión y asiento de 'flow'. */
function RutasWww() {
  return (
    <Routes>
      {/* Rutas públicas ligeras */}
      <Route
        path="/"
        element={
          <Lazy>
            <LandingPage />
          </Lazy>
        }
      />
      {/* Rutas ligeras (import directo + Lazy: frontera de error sin Suspense) */}
      {/* Las solicitudes nuevas van a app. Los correos antiguos se leen en www. */}
      <Route path="/login" element={<CompatRedirect desde="www" />} />
      <Route path="/register" element={<CompatRedirect desde="www" />} />
      <Route
        path="/restablecer"
        element={
          <Lazy>
            <ResetPasswordPage />
          </Lazy>
        }
      />
      {rutasLigeras([
        ['/terminos', TermsPage],
        ['/privacidad', PrivacyPage],
        ['/reembolsos', RefundPage],
        ['/cookies', CookiesPage],
        ['/pricing', PricingPage],
        ['/welcome', WelcomePage],
      ])}
      <Route path="/dibujoRedes/:proyectoId?" element={<CompatRedirect desde="www" />} />

      {/* Rutas lazy públicas (envoltura idéntica → mapa; las de envoltura distinta van aparte) */}
      <Route path="/docs/:category?" element={<CompatRedirect desde="www" />} />
      {(
        [
          ['/civilflow', 'flow'],
          ['/civilstructure', 'structure'],
          ['/civilterrain', 'terrain'],
          ['/civilmanager', 'manage'],
          ['/civilroads', 'roads'],
        ] as const
      ).map(([path, modulo]) => (
        <Route
          key={path}
          path={path}
          element={
            <Guarded>
              <ModulePage moduleId={modulo} />
            </Guarded>
          }
        />
      ))}
      {(
        [
          ['/aprender', LearnIndexPage],
          ['/aprender/metodo-hunter', HunterNtc1500Page],
          ['/aprender/fuerza-tractiva-sanitaria', SanTractiveForcePage],
          ['/aprender/perdidas-hazen-williams', HazenWilliamsPage],
          ['/aprender/ud-vs-uc', DrainageUnitsPage],
          ['/aprender/manning-flujo-parcial', ManningPartialFlowPage],
          ['/aprender/metodo-racional-lluvias', RationalRainMethodPage],
          ['/aprender/agua-caliente', HotWaterPage],
          ['/aprender/metodo-renouard-gas', GasRenouardPage],
          ['/aprender/rociadores-densidad-area', RciSprinklerPage],
          ['/aprender/equipos-presion-bombeo', PressureEquipmentPage],
          ['/aprender/apu-costo-directo', ApuCostPage],
          ['/aprender/verificar-norma-por-pais', CountryStandardPage],
        ] as const
      ).map(([path, Pagina]) => (
        <Route
          key={path}
          path={path}
          element={
            <Guarded>
              <Pagina />
            </Guarded>
          }
        />
      ))}

      {/* Redirects */}
      {/* Legacy /aprende/* -> /aprender/* (la sección se unificó en «aprender»). */}
      <Route path="/aprende" element={<LegacyLearnRedirect />} />
      <Route path="/aprende/*" element={<LegacyLearnRedirect />} />
      <Route
        path="/aprender/hunter-ntc-1500"
        element={<Navigate to="/aprender/metodo-hunter" replace />}
      />
      <Route path="/visor/*" element={<CompatRedirect desde="www" />} />
      <Route path="/planos" element={<CompatRedirect desde="www" />} />
      <Route path="/dashboard" element={<CompatRedirect desde="www" />} />

      {/* Áreas privadas → app vía resolvedor (Fase 6.4). Rescate local: sigue en www durante
          la preparación; tras verificar datos se retira (§3/§6.5, agente C). */}
      <Route path="/civilflowareatrabajo/*" element={<CompatRedirect desde="www" />} />
      <Route path="/civilmanagerareatrabajo/*" element={<CompatRedirect desde="www" />} />
      <Route path="/perfil" element={<CompatRedirect desde="www" />} />
      <Route path="/empresa" element={<CompatRedirect desde="www" />} />
      <Route path="/catalogomaestro" element={<CompatRedirect desde="www" />} />
      {areaProtegida(<Route path="/recuperacion-local" element={ELEMENTO_RECUPERACION} />)}

      {/* 404 catch-all */}
      <Route path="*" element={ELEMENTO_NOT_FOUND} />
    </Routes>
  );
}

/** Raíz de app: espera la sesión y entra a proyectos o a login (nunca 404). Con sesión y
 *  intención pendiente, continúa a su destino (consumo único). Ej: raíz con intención → /flow/<uuid>. */
function EntradaApp() {
  const { user, loading } = useAuth();
  if (loading) return <CargandoProyecto texto="Comprobando sesión…" />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={consumirIntencionNavegacion() ?? '/proyectos'} replace />;
}

/** Tabla de rutas de app: auth/pagos, rutas nuevas y las históricas como alias a las mismas vistas. Ej: /flow/<uuid> y /civilflowareatrabajo/<uuid> abren el mismo área. */
function RutasApp() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <Lazy>
            <EntradaApp />
          </Lazy>
        }
      />
      {rutasLigeras([
        ['/login', LoginPage],
        ['/register', RegisterPage],
        ['/restablecer', ResetPasswordPage],
        ['/pricing', PricingPage],
        ['/welcome', WelcomePage],
      ])}
      <Route path="/docs/:category?" element={<CompatRedirect desde="app" />} />
      {/* Visor independiente: formas nuevas (fuera de Layout) y la histórica normalizada. */}
      <Route path="/flow/:proyectoId/dibujo" element={ELEMENTO_VISOR} />
      <Route path="/flow/dibujo" element={ELEMENTO_VISOR} />
      <Route path="/dibujoRedes/:proyectoId?" element={<AliasApp />} />

      {/* Aliases históricos en app: normalización única con reemplazo antes de montar editores. */}
      <Route path="/visor/*" element={<AliasApp />} />
      <Route path="/planos" element={<AliasApp />} />
      <Route path="/dashboard" element={<AliasApp />} />

      {/* Rutas protegidas: nuevas directas + alias históricos vía AliasApp. */}
      {areaProtegida(
        <>
          <Route path="/proyectos" element={ELEMENTO_PERFIL} />
          <Route path="/perfil" element={<AliasApp />} />
          <Route path="/empresa" element={ELEMENTO_EMPRESA} />
          <Route path="/catalogo" element={ELEMENTO_CATALOGO} />
          <Route path="/catalogomaestro" element={<AliasApp />} />
          <Route path="/flow/*" element={ELEMENTO_FLOW} />
          <Route path="/civilflowareatrabajo/*" element={<AliasApp />} />
          <Route path="/manager/*" element={ELEMENTO_MANAGER} />
          <Route path="/civilmanagerareatrabajo/*" element={<AliasApp />} />
          <Route path="/recuperacion-local" element={ELEMENTO_RECUPERACION} />
        </>,
      )}

      {/* 404 catch-all (nunca redirige a perfil) */}
      <Route path="*" element={ELEMENTO_NOT_FOUND} />
    </Routes>
  );
}

/** Tabla de rutas de docs: las 18 públicas de ROUTE_META_DOCS (raíz + 17 categorías) y el
 *  alias histórico /docs/:category?. Ej: /flow/gas y /docs/gas muestran la misma guía. */
function RutasDocs() {
  return (
    <Routes>
      {ROUTE_META_DOCS.map((m) => (
        <Route key={m.path} path={m.path} element={ELEMENTO_DOCS} />
      ))}
      <Route path="/docs/:category?" element={ELEMENTO_DOCS} />
      <Route path="*" element={ELEMENTO_NOT_FOUND} />
    </Routes>
  );
}

/** Elige el árbol de rutas según el destino de compilación (SITE_TARGET, no el pathname). */
function App() {
  return (
    <AuthProvider>
      <GlobalAlertDialog />
      <ScrollToTop />
      <a
        href="#app-content"
        className="skip-link"
        style={{ position: 'absolute', left: '-9999px', zIndex: 9999 }}
        onFocus={(e) => {
          e.currentTarget.style.left = '16px';
          e.currentTarget.style.top = '16px';
        }}
        onBlur={(e) => {
          e.currentTarget.style.left = '-9999px';
        }}
      >
        Saltar al contenido principal
      </a>
      <div
        id="app-content"
        className="min-h-screen bg-surface-bg text-on-surface font-sans flex flex-col"
      >
        {/* page-fade: el fade corre al montar (sin key por pathname — la remontaba el redirect cosmético). */}
        {/* La selección del árbol depende del destino de compilación, nunca del pathname. */}
        <div className="page-fade">
          {SITE_TARGET === 'docs' ? (
            <RutasDocs />
          ) : SITE_TARGET === 'app' ? (
            <RutasApp />
          ) : (
            <RutasWww />
          )}
        </div>
      </div>
      {/* Consentimiento de cookies: visible en toda la app hasta decidir. */}
      <CookieBanner />
    </AuthProvider>
  );
}

export default App;
