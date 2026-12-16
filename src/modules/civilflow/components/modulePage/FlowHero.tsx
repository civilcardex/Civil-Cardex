/** Hero (portada) de la landing del módulo flow: título, beneficios y CTA de entrada.
 *  Se prerenderiza en el build — el texto vive en DOM desde el primer render (SEO). */
import { Link } from 'react-router';
import { useEffect, useRef, useState } from 'react';
import { NEW_PROJECT_CTA_TEXT, type ModuleHeroProps } from '../../../../pages/moduleData.ts';
import { FlowHeroBackground } from './FlowHeroBackground.tsx';

interface NetCard {
  name: string;
  color: string;
  icon: string;
  features: string[];
}

const NETWORKS: NetCard[] = [
  {
    name: 'Agua fría',
    color: '#4D8FF7',
    icon: 'water_drop',
    features: [
      'Unidades de consumo (Hunter / fixture units)',
      'Cálculo Hazen-Williams por tramo',
      'Caudal de diseño por aparato y nivel',
      'Listado de aparatos exportable',
    ],
  },
  {
    name: 'Agua caliente',
    color: '#F04545',
    icon: 'local_fire_department',
    features: [
      'Selección de calentador ',
      'Pérdidas térmicas en tubería',
      'Caudal de diseño por aparato',
      'Verificación IPC/UPC',
    ],
  },
  {
    name: 'Sanitaria',
    color: '#F5A623',
    icon: 'plumbing',
    features: [
      'Unidades de descarga Hunter (PD)',
      'Caudal por simultaneidad (factor K)',
      'Cálculo Manning (RAS / ASCE)',
      'Memoria de cálculo exportable',
    ],
  },
  {
    name: 'Ventilación',
    color: '#38BDF8',
    icon: 'air',
    features: [
      'Ramal y columna de ventilación',
      'Verificación IPC/UPC (vent)',
      'Diámetro y altura de ventilación',
      'Cálculo integrado con la red sanitaria',
    ],
  },
  {
    name: 'Aguas lluvias',
    color: '#8B5CF6',
    icon: 'rainy',
    features: [
      'Método racional (C · I · A) ASCE',
      'Curva de intensidad por municipio',
      'Diseño de bajante y canal',
      'Listado de áreas de drenaje',
    ],
  },
  {
    name: 'Gas',
    color: '#A855F7',
    icon: 'local_gas_station',
    features: [
      'Cálculo Renouard (NFPA 54 / ANSI Z223.1)',
      'Factor de simultaneidad',
      'Selección de diámetro y material',
      'Indicador verde/rojo de ΔP',
    ],
  },
  {
    name: 'Contra incendio',
    color: '#F87171',
    icon: 'fire_extinguisher',
    features: [
      'Referencia NFPA 13 (rociadores)',
      'NFPA 14 (standpipes y mangueras)',
      'Listado de verificación normativa',
      'Memoria de cálculo exportable',
    ],
  },
];

const ROTATE_MS = 3400;

export default function FlowHero({ cfg, onCtaClick, ctaDisabled }: ModuleHeroProps) {
  const heroRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = heroRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setVisible(true);
          obs.unobserve(el);
        }
      },
      { threshold: 0.2 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <section
      ref={heroRef}
      className="flow-hero relative w-full overflow-hidden border-b border-outline-variant flex flex-col items-center justify-center text-center"
    >
      <FlowHeroBackground />

      <div className="relative z-10 px-6 lg:px-8 py-20 max-w-5xl mx-auto flex flex-col items-center gap-6">
        <div className="flex items-center justify-center gap-5">
          <img
            src={cfg.logo}
            alt={cfg.title}
            className="flow-hero-logo h-20 md:h-24 lg:h-28 w-auto object-contain"
            loading="lazy"
          />
          <h1 className="font-hanken text-3xl md:text-5xl lg:text-6xl leading-tight font-bold tracking-tight">
            <span className="ccx-silver">Civil</span> <span className="flow-accent">Flow</span>
          </h1>
        </div>

        <p className="flow-hero-desc text-base md:text-lg max-w-2xl leading-relaxed">
          {cfg.description}
        </p>

        <div className="flow-net-panel flex flex-wrap justify-center gap-5 w-full mt-2 p-6 rounded-2xl">
          {NETWORKS.map((n, i) => (
            <NetworkCard key={n.name} net={n} index={i} start={visible} delayMs={i * 1700} />
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-4 mt-6">
          <button
            type="button"
            disabled={ctaDisabled}
            onClick={onCtaClick}
            className="flow-cta inline-flex items-center gap-2 px-8 py-4 text-[11px] font-bold uppercase tracking-[0.08em] transition-all disabled:cursor-wait"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-sm!">
              rocket_launch
            </span>
            {NEW_PROJECT_CTA_TEXT}
          </button>
          <Link
            to="/docs"
            className="flow-docs-link inline-flex items-center gap-2 border border-outline-variant text-on-surface px-8 py-4 uppercase text-[11px] tracking-[0.08em] font-bold hover:border-primary transition-colors"
          >
            <span className="material-symbols-outlined text-sm!">menu_book</span>
            Documentación
          </Link>
        </div>
      </div>
    </section>
  );
}

function NetworkCard({
  net,
  index,
  start,
  delayMs,
}: {
  net: NetCard;
  index: number;
  start: boolean;
  delayMs: number;
}) {
  const [idx, setIdx] = useState(0);
  const total = net.features.length;

  useEffect(() => {
    if (!start) return;
    let interval: number | undefined;
    const timeout = window.setTimeout(() => {
      interval = window.setInterval(() => setIdx((i) => (i + 1) % total), ROTATE_MS);
    }, delayMs);
    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(interval);
    };
  }, [start, total, delayMs]);

  return (
    <div
      data-net={index}
      className="net-card w-full sm:w-[calc(50%-10px)] lg:w-[calc(25%-15px)] relative border px-6 py-4 flex flex-col items-start gap-2 text-left overflow-hidden h-full"
    >
      <div className="net-card-glow absolute inset-0 pointer-events-none" />
      <div className="flex flex-col gap-1.5 relative z-10 w-full">
        <div className="flex items-center gap-3">
          <div className="net-icon w-10 h-10 rounded-full flex items-center justify-center">
            <span className="net-icon-symbol material-symbols-outlined">{net.icon}</span>
          </div>
          <div className="flex flex-col">
            <span className="net-kicker text-[10px] tracking-[0.12em] uppercase font-bold leading-none">
              RED
            </span>
            <span className="net-name text-base font-bold leading-tight inline-block">
              {net.name}
            </span>
          </div>
        </div>
      </div>

      <div className="relative z-10 w-full min-h-[64px]">
        {net.features.map((f, i) => (
          <div
            key={f}
            className={`net-feature absolute inset-0 transition-all duration-500${i === idx ? ' net-feature-active' : ''}`}
          >
            <span className="net-feature-text text-[13px] leading-snug">{f}</span>
          </div>
        ))}
      </div>

      <div className="relative z-10 flex gap-1.5 mt-auto w-full">
        {net.features.map((_, i) => (
          <span
            key={i}
            className={`net-dot h-1 flex-1 transition-all duration-500${i === idx ? ' net-dot-active' : ''}`}
          />
        ))}
      </div>
    </div>
  );
}
