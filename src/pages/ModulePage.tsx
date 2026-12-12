import { useEffect, useRef, useState, type ComponentType } from 'react';
import ModulePageLayout from '../components/ModulePageLayout.tsx';
import FlowHero from '../modules/civilflow/components/modulePage/FlowHero.tsx';
import ManageHero from '../components/modulePage/ManageHero.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { docsPath, metaDeRuta } from '../seo/routeMeta.ts';
import { MODULES_DATA, PAISES_PROYECTO_TEXTO, type ModuleHeroProps } from './moduleData.ts';
import ProjectCreateDialog from '../modules/civilflow/components/shared/ProjectCreateDialog.tsx';
import ProjectCreateDialogCM from '../modules/civilmanager/components/shared/ProjectCreateDialogCM.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { Link, useNavigate } from 'react-router';
import { useSuscripciones } from '../hooks/useSubscriptions.ts';
import { verificarAccesoModulo } from '../lib/subscriptions/subscriptionsService.ts';

interface ModulePageProps {
  moduleId: 'flow' | 'structure' | 'terrain' | 'manage' | 'roads';
}

const HERO_BY_LAYOUT: Record<string, ComponentType<ModuleHeroProps>> = {
  flow: FlowHero,
  manage: ManageHero,
};

// Columnas de la tabla de especificaciones (orden fijo, espejo de Spec en moduleData).
const SPECS_COLS = [
  'Parámetro',
  'Red Hidráulica',
  'Saneamiento',
  'Red de Gas',
  'Ventilación',
  'Contra Incendio',
];

/** Página pública de cada módulo (hero + features + specs + normas + CTA "Nuevo proyecto" con gating de suscripción). Ej: /civilflow pinta MODULES_DATA.flow con FlowHero. */
export default function ModulePage({ moduleId }: ModulePageProps) {
  const cfg = MODULES_DATA[moduleId];
  const { user, loading: cargandoSesion } = useAuth();
  const navigate = useNavigate();
  const { bloqueando, decidido } = useSuscripciones();
  const [showCreate, setShowCreate] = useState(false);
  const [showCreateCM, setShowCreateCM] = useState(false);
  const [verificandoAcceso, setVerificandoAcceso] = useState(false);
  const [errorAcceso, setErrorAcceso] = useState(false);
  const comprobacion = useRef<AbortController | null>(null);
  const userId = user?.id;

  useEffect(() => {
    return () => comprobacion.current?.abort();
  }, [moduleId, userId]);
  // Las metas salen de la fuente ÚNICA (ROUTE_META): el prerender usa la misma tabla, así que
  // el crawler y el navegador ven lo mismo.
  // ROUTE_META cubre las 5 rutas de módulo (test routeMeta): el fallback es '' por si
  // cfg no existe (ruta desconocida), no duplica metas.
  const rutaMeta = metaDeRuta(cfg?.ruta ?? '') ?? { title: '', description: '' };
  usePageMeta(rutaMeta.title, rutaMeta.description);
  const softwareAppJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: cfg?.title ? `${cfg.title} Module` : 'Civil Cardex Module',
    description: cfg?.description || '',
    applicationCategory: 'EngineeringApplication',
    operatingSystem: 'Web',
    url: `https://www.civilcardex.com${cfg?.ruta || ''}`,
  };

  if (!cfg) return null;

  // Módulos SIN construir (ped. usuario): pantalla única «En construcción» al entrar a su
  // landing (y a cualquier ruta relativa — todas caen aquí). Sin hero ni specs fabricadas;
  // el H1 y el SoftwareApplication JSON-LD se conservan para el SEO prerenderizado.
  if (moduleId !== 'flow' && moduleId !== 'manage') {
    return (
      <ModulePageLayout
        title={cfg.title}
        mainClassName="flex flex-col"
        moduleId={moduleId}
        fitViewport
      >
        <section className="relative flex flex-col items-center justify-center text-center gap-5 flex-1 px-6">
          <div className="module-badge inline-flex items-center gap-2 px-3 py-1 border">
            <img
              src={cfg.logo}
              alt=""
              className="h-4 w-4 object-contain"
              width={16}
              height={16}
              loading="lazy"
            />
            <span className="module-accent-text font-geist-mono text-[13px] uppercase">
              {cfg.badgeLabel}
            </span>
          </div>
          <h1 className="font-hanken text-3xl md:text-5xl font-bold tracking-tight">{cfg.title}</h1>
          <p className="text-base text-on-surface-variant max-w-xl leading-relaxed">
            {cfg.description}
          </p>
          <span className="font-geist-mono inline-flex items-center gap-2 px-4 py-2 text-[12px] font-bold uppercase tracking-[0.08em] border border-outline-variant text-on-surface">
            <span className="module-accent-icon material-symbols-outlined text-base!">
              construction
            </span>
            En construcción
          </span>
          <Link
            to="/"
            className="font-geist-mono text-[12px] font-bold uppercase tracking-[0.08em] text-primary hover:underline"
          >
            ← Volver al inicio
          </Link>
        </section>
      </ModulePageLayout>
    );
  }

  const Hero = HERO_BY_LAYOUT[cfg.customLayout ?? 'flow'];
  const ctaDisabled = cargandoSesion || (!!userId && !decidido) || verificandoAcceso;

  /** Abre el diálogo de creación del módulo: sin sesión va a login guardando el destino; con el candado activo re-verifica la licencia al pulsar (`null` = error reintentable visible, `false` = sin acceso → /pricing del módulo).
   *  Solo con acceso confirmado abre el diálogo que corresponde al módulo (flow o manage). */
  async function iniciarProyecto() {
    if (ctaDisabled || comprobacion.current || (moduleId !== 'flow' && moduleId !== 'manage'))
      return;
    if (!userId) {
      navigate('/login', { state: { from: cfg.ruta } });
      return;
    }
    setErrorAcceso(false);
    if (bloqueando) {
      const consulta = new AbortController();
      comprobacion.current = consulta;
      setVerificandoAcceso(true);
      const acceso = await verificarAccesoModulo(moduleId);
      comprobacion.current = null;
      setVerificandoAcceso(false);
      if (consulta.signal.aborted) return;
      if (acceso === null) {
        setErrorAcceso(true);
        return;
      }
      if (!acceso) {
        navigate(`/pricing?modulo=${moduleId}`);
        return;
      }
    }
    if (moduleId === 'flow') setShowCreate(true);
    else setShowCreateCM(true);
  }

  return (
    <ModulePageLayout title={cfg.title} mainClassName="flex flex-col w-full" moduleId={moduleId}>
      <script type="application/ld+json">{JSON.stringify(softwareAppJsonLd)}</script>
      {/* Hero Section */}
      <Hero cfg={cfg} ctaDisabled={ctaDisabled} onCtaClick={() => void iniciarProyecto()} />
      {errorAcceso && (
        <p role="alert" className="px-6 py-3 text-center text-sm text-on-surface">
          No pudimos comprobar tu suscripción. Vuelve a pulsar Iniciar nuevo proyecto.
        </p>
      )}

      {/* Features / Details Section */}
      <section
        className={
          cfg.customLayout === 'manage'
            ? 'module-features-manage py-20 px-6 lg:px-8'
            : 'module-features-default w-full px-6 lg:px-8 py-20 border-b border-outline-variant'
        }
      >
        <div className="flex flex-col gap-2 mb-12">
          <h2 className="font-hanken text-xl font-semibold text-on-surface">
            Capacidades del sistema
          </h2>
          <p className="text-sm text-on-surface-variant">
            {moduleId === 'flow'
              ? `Civil Flow incluye criterios de diseño por país para proyectos en ${PAISES_PROYECTO_TEXTO}.`
              : `Civil Manager incluye perfiles de país para presupuestar obras en ${PAISES_PROYECTO_TEXTO}.`}
          </p>
        </div>

        <ul
          className={`list-reset ${
            cfg.customLayout === 'manage'
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-5 auto-rows-[320px]'
              : 'grid grid-cols-1 md:grid-cols-3 gap-3'
          }`}
        >
          {(cfg.features ?? []).map((f, i) => {
            const isSpan = f.span
              ? cfg.customLayout === 'manage'
                ? 'md:col-span-2'
                : 'col-span-1 md:col-span-2 lg:col-span-2'
              : '';
            return (
              <li
                key={i}
                className={`module-feature ${
                  cfg.customLayout === 'manage' ? 'module-feature-manage' : ''
                } border p-6 flex flex-col justify-between group transition-all relative overflow-hidden ${isSpan}`}
              >
                <div className="z-10 flex flex-col gap-4">
                  <div
                    className={`module-feature-icon ${
                      cfg.customLayout === 'manage'
                        ? 'w-16 h-16 flex items-center justify-center border group-hover:border-primary transition-colors'
                        : 'w-12 h-12 flex items-center justify-center border group-hover:border-primary transition-colors'
                    }`}
                  >
                    <span
                      className={`module-fill-icon ${
                        cfg.customLayout === 'manage'
                          ? 'material-symbols-outlined text-3xl!'
                          : 'material-symbols-outlined'
                      }`}
                    >
                      {f.icon}
                    </span>
                  </div>
                  <h3
                    className={`font-hanken ${
                      cfg.customLayout === 'manage'
                        ? 'text-xl font-semibold text-on-surface'
                        : 'text-lg font-semibold text-on-surface'
                    }`}
                  >
                    {f.title}
                  </h3>
                  <p
                    className={
                      cfg.customLayout === 'manage'
                        ? 'text-base text-on-surface-variant w-full'
                        : 'text-sm text-on-surface-variant w-full'
                    }
                  >
                    {f.desc}
                  </p>
                </div>

                {f.badge && (
                  <div className="z-10 mt-4 border-t border-outline-variant pt-4">
                    <span className="font-geist-mono text-[13px] flex items-center gap-2">
                      {f.badgeColor && (
                        <span className="w-1.5 h-1.5" style={{ background: f.badgeColor }} />
                      )}{' '}
                      {f.badge}
                    </span>
                  </div>
                )}

                {/* Custom feature-specific widgets */}
                {cfg.customLayout === 'manage' && f.title.includes('Costos') && (
                  <div className="module-accent-text font-geist-mono flex items-end gap-2 font-bold text-[13px]">
                    <span className="material-symbols-outlined text-sm! animate-pulse">
                      sensors
                    </span>{' '}
                    Live Data Feed Active
                  </div>
                )}
                {cfg.customLayout === 'manage' && f.title.includes('Cronogramas') && (
                  <div className="module-bars w-full h-2 mt-4 flex overflow-hidden">
                    <div className="module-bar-a w-1/3" />
                    <div className="module-bar-b w-1/2" />
                    <div className="module-bar-c w-1/6" />
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {/* Specifications table section (Only for Flow) */}
        {cfg.specs && (
          <section className="py-12 px-6 lg:px-8 max-w-6xl mx-auto">
            <h2 className="font-hanken text-xl font-semibold text-on-surface border-b border-outline-variant pb-4 mb-6">
              ESPECIFICACIONES DEL MÓDULO
            </h2>
            <div className="module-specs border border-outline-variant overflow-auto">
              <table className="w-full text-left text-sm min-w-[600px]">
                <caption className="sr-only">Especificaciones del módulo</caption>
                <thead className="module-specs-head border-b border-outline-variant">
                  <tr>
                    {SPECS_COLS.map((c) => (
                      <th
                        key={c}
                        scope="col"
                        className="font-geist-mono p-4 w-1/4 text-[11px] tracking-[0.08em] font-bold text-on-surface uppercase"
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-on-surface-variant">
                  {cfg.specs.map((s, i) => (
                    <tr
                      key={i}
                      className="border-b border-outline-variant/50 hover:bg-surface-container-highest transition-colors"
                    >
                      <td className="font-geist-mono p-4 text-[13px]">{s.param}</td>
                      <td className="p-4">{s.hid}</td>
                      <td className="p-4">{s.san}</td>
                      <td className="p-4">{s.gas}</td>
                      <td className="p-4">{s.vent ?? '—'}</td>
                      <td className="p-4">{s.rci ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </section>

      <section
        className="px-6 lg:px-8 py-10 max-w-6xl mx-auto w-full"
        aria-labelledby="module-guides-title"
      >
        <h2
          id="module-guides-title"
          className="font-hanken text-xl font-semibold text-on-surface mb-4"
        >
          {moduleId === 'flow' ? 'Guías de diseño de redes' : 'Guías de costos y presupuestos'}
        </h2>
        <ul className="flex flex-wrap gap-3 text-sm">
          {(moduleId === 'flow'
            ? [
                [docsPath('agua_fria'), 'Agua fría'],
                [docsPath('sanitarias'), 'Redes sanitarias'],
                [docsPath('lluvias'), 'Aguas lluvias'],
                [docsPath('gas'), 'Red de gas'],
                [docsPath('rci'), 'Red contra incendio'],
                [docsPath('normas_pais'), 'Normativa por país'],
              ]
            : [
                [docsPath('manager'), 'APU y presupuestos'],
                [docsPath('manager-config'), 'Configuración y criterios'],
              ]
          ).map(([path, label]) => (
            <li key={path}>
              <Link
                to={path}
                className="inline-block border border-outline-variant rounded-md px-3 py-2 text-primary hover:bg-surface-container-low"
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <ProjectCreateDialog open={showCreate} onClose={() => setShowCreate(false)} />
      <ProjectCreateDialogCM open={showCreateCM} onClose={() => setShowCreateCM(false)} />
    </ModulePageLayout>
  );
}
