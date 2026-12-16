import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.tsx';
import { useAyudaContext, usePeticionAyuda } from './help/helpContext.ts';
import AyudaPanel from './help/HelpPanel.tsx';
import { enlaceEntreHosts, SITE_TARGET } from '../lib/siteOrigins.ts';
// Cada responsabilidad vive en su host: docs y aprender se enlazan absolutos desde app
// (una navegación de React Router no ejecuta las reglas de _redirects de Pages).
// En app, los enlaces externos abren en pestaña nueva: la sesión es por origen y así
// la pestaña de app conserva la suya mientras se consulta el sitio comercial.
const NAV_LINKS = [
  { to: enlaceEntreHosts('www', '/'), label: 'INICIO' },
  { to: enlaceEntreHosts('www', '/pricing'), label: 'PRECIOS' },
  { to: enlaceEntreHosts('docs', '/'), label: 'DOCUMENTACIÓN' },
  { to: enlaceEntreHosts('www', '/aprender'), label: 'APRENDE' },
];
const RUTA_INICIO = NAV_LINKS[0].to;

/** Desde app, un destino absoluto a otro subdominio se abre en pestaña nueva. */
function propsExterno(to: string): { target?: '_blank'; rel?: string } {
  return SITE_TARGET === 'app' && to.startsWith('http')
    ? { target: '_blank', rel: 'noopener noreferrer' }
    : {};
}

function esRutaActiva(path: string, to: string) {
  // Un enlace a otro subdominio no puede estar "activo" aquí.
  if (to.startsWith('http')) return false;
  if (to === '/aprender')
    return path === '/aprender' || path.startsWith('/aprender/') || path.startsWith('/aprende/');
  return path === to;
}

/** Barra superior pública: logo, enlaces, botón AYUDA contextual (guía de la pestaña activa) e INGRESAR/perfil según sesión. Con scroll cambia de fondo. */
function Navbar() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const path = location.pathname;
  const [menuOpen, setMenuOpen] = useState(false);
  const [prevPath, setPrevPath] = useState(path);
  // Ayuda contextual (orig. usuario): las áreas de trabajo reportan su módulo/pestaña y el
  // botón abre el panel in-place junto al perfil — sin redirigir.
  const ayudaCtx = useAyudaContext();
  const peticionAyuda = usePeticionAyuda();
  const [ayudaOpen, setAyudaOpen] = useState(false);
  // Foco pedido por un deep-link (aviso vivo): solo aplica a la apertura que lo disparó;
  // al cerrar se limpia para que el botón AYUDA normal use el foco de la pantalla.
  const [focoPeticion, setFocoPeticion] = useState<string | undefined>(undefined);
  // Arranca en la seq vigente al montar: una petición de una visita anterior no debe reabrir el panel.
  const [seqVista, setSeqVista] = useState(peticionAyuda.seq);
  // Ajuste en render (mismo patrón que el cambio de ruta abajo): nueva petición = abrir con su foco.
  if (peticionAyuda.seq !== seqVista) {
    setSeqVista(peticionAyuda.seq);
    if (peticionAyuda.seq > 0) {
      setFocoPeticion(peticionAyuda.focoGrupo);
      setAyudaOpen(true);
    }
  }
  // Estable (useCallback): el efecto de foco/Escape del panel no se remonta en cada
  // scroll de la navbar (la navbar se re-renderiza con setScrollY en cada wheel).
  const cerrarAyuda = useCallback(() => {
    setAyudaOpen(false);
    setFocoPeticion(undefined);
  }, []);
  const ctxPanel =
    ayudaCtx && focoPeticion !== undefined ? { ...ayudaCtx, focoGrupo: focoPeticion } : ayudaCtx;
  if (path !== prevPath) {
    setPrevPath(path);
    setMenuOpen(false);
  }

  /* Parpadeo al volver arriba del landing (ped. usuario 2026-11-25): el scroll-snap oscila
   *  alrededor de la frontera y el estado alternaba navbar-top ↔ navbar-scrolled (altura +
   *  fondo + blur con transición de 500 ms = flicker). Arreglo: HISTÉRESIS (bajar: >50 px;
   *  subir: <25 px) + un chequeo por frame con rAF — el estado solo cambia una vez por
   *  dirección, ya no en cada cruce del umbral. */
  const [enTope, setEnTope] = useState(path === '/');

  useEffect(() => {
    let raf = 0;
    const handleScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = window.scrollY;
        setEnTope((prev) => (path === '/' ? (prev ? y < 50 : y < 25) : false));
      });
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [path]);

  const active =
    'text-primary border-b border-primary pb-1 uppercase text-xs tracking-[0.08em] font-bold cursor-pointer active-nav-glow transition-all';
  const inactive =
    'text-on-surface-variant uppercase text-xs tracking-[0.08em] font-bold hover:text-primary transition-colors px-3 py-1';

  const isLandingTop = enTope;

  return (
    <>
      <nav
        className={`navbar-gold fixed top-0 w-full z-50 flex justify-between items-center px-4 lg:px-6 transition-all duration-500 ease-in-out ${isLandingTop ? 'navbar-top h-20' : 'navbar-scrolled h-14 border-b border-outline-variant'}`}
      >
        <div className="flex items-center gap-4 md:gap-6">
          <button
            type="button"
            className="lg:hidden text-on-surface-variant p-1"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Menú"
            aria-expanded={menuOpen}
          >
            <span aria-hidden="true" className="material-symbols-outlined text-xl!">
              {menuOpen ? 'close' : 'menu'}
            </span>
          </button>
          <Link to={RUTA_INICIO} {...propsExterno(RUTA_INICIO)} className="flex items-center gap-2">
            <img
              src="/logos/civilCardexlogo-v2.webp"
              alt="CivilCardex"
              className="h-10 w-10 md:h-14 md:w-14 object-contain"
              width={40}
              height={40}
              loading="lazy"
            />
            <span className="navbar-brand font-bold text-xl md:text-2xl tracking-tighter uppercase">
              <span className="navbar-brand-a">Civil </span>
              <span className="navbar-brand-b">Cardex</span>
            </span>
          </Link>
          <ul className="navbar-links hidden lg:flex gap-4 items-center h-full">
            {NAV_LINKS.map((l) => (
              <li key={l.to}>
                <Link
                  to={l.to}
                  {...propsExterno(l.to)}
                  className={`navbar-mono ${esRutaActiva(path, l.to) ? active : inactive}`}
                  aria-current={esRutaActiva(path, l.to) ? 'page' : undefined}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex gap-3 items-center">
          {ayudaCtx && (
            <button
              type="button"
              onClick={() => setAyudaOpen(true)}
              aria-haspopup="dialog"
              aria-label={`Ayuda: ${ayudaCtx.modulo} — ${ayudaCtx.seccion}`}
              className="navbar-chip flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-all hover:bg-white/5 cursor-pointer"
            >
              <span aria-hidden="true" className="navbar-help-icon material-symbols-outlined">
                help
              </span>
              <span className="navbar-mono hidden sm:inline text-xs font-semibold text-on-surface-variant">
                AYUDA
              </span>
            </button>
          )}
          {loading ? (
            <span className="text-on-surface-variant text-xs font-mono">...</span>
          ) : user ? (
            <Link
              to={enlaceEntreHosts('app', '/proyectos')}
              className="navbar-chip flex items-center gap-2 px-3 py-1.5 rounded-md transition-all hover:bg-white/5"
            >
              <div className="navbar-avatar">
                {(user.user_metadata?.name || user.email || '?')[0].toUpperCase()}
              </div>
              <span className="navbar-mono text-xs font-semibold text-on-surface-variant hidden sm:inline">
                {user.user_metadata?.name || (user.email?.split('@') || [''])[0] || user.email}
              </span>
            </Link>
          ) : (
            <a
              href={enlaceEntreHosts('app', '/login')}
              className="navbar-login bg-primary-container text-on-primary-container px-3 md:px-4 py-1.5 uppercase text-[10px] md:text-xs tracking-[0.08em] font-bold border border-primary hover:bg-primary hover:text-on-primary transition-all"
            >
              INGRESAR
            </a>
          )}
        </div>

        {menuOpen && (
          <div className="navbar-menu absolute top-14 left-0 right-0 border-b border-outline-variant lg:hidden">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                {...propsExterno(l.to)}
                aria-current={esRutaActiva(path, l.to) ? 'page' : undefined}
                className={`navbar-mono block px-6 py-3 text-xs tracking-[0.08em] font-bold uppercase border-b border-outline-variant ${esRutaActiva(path, l.to) ? 'text-primary' : 'text-on-surface-variant hover:text-primary'}`}
              >
                {l.label}
              </Link>
            ))}
          </div>
        )}
      </nav>
      {ayudaOpen && ctxPanel && <AyudaPanel ctx={ctxPanel} onClose={cerrarAyuda} />}
    </>
  );
}

export default Navbar;
