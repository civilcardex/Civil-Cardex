/** Fondo decorativo del hero de flow: rejilla y dibujo SVG de ramales (tuberías) y bajantes (verticales).
 *  Solo pinta; no rota tarjetas ni escucha tamaños. Ej: el degradado ramalAF tiñe el ramal de agua fría. */

export function FlowHeroBackground() {
  return (
    <>
      <div className="flow-hero-grid absolute inset-0 pointer-events-none" />

      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        viewBox="0 0 1440 560"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id="ramalAF" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#4D8FF7" stopOpacity="0" />
            <stop offset="50%" stopColor="#4D8FF7" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#4D8FF7" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="ramalAC" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#F04545" stopOpacity="0" />
            <stop offset="50%" stopColor="#F04545" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#F04545" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="ramalSAN" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#F5A623" stopOpacity="0" />
            <stop offset="50%" stopColor="#F5A623" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#F5A623" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="bajanteSAN" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F5A623" stopOpacity="0" />
            <stop offset="50%" stopColor="#F5A623" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#F5A623" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="bajanteLL" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0" />
            <stop offset="50%" stopColor="#8B5CF6" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="montanteGAS" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#A855F7" stopOpacity="0" />
            <stop offset="50%" stopColor="#A855F7" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#A855F7" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="lineaGuia" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f0f4f8" stopOpacity="0" />
            <stop offset="50%" stopColor="#f0f4f8" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#f0f4f8" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="hotspot1" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#00dce5" stopOpacity="0.35" />
            <stop offset="60%" stopColor="#00dce5" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#00dce5" stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="280" cy="180" r="240" fill="url(#hotspot1)" />

        <polyline
          points="60,300 220,300 260,340 360,340 400,300 560,300"
          fill="none"
          stroke="url(#ramalAF)"
          strokeWidth="2"
        />
        <circle
          cx="220"
          cy="300"
          r="8"
          fill="none"
          stroke="#4D8FF7"
          strokeOpacity="0.7"
          strokeWidth="2"
        />
        <circle cx="220" cy="300" r="2.5" fill="#4D8FF7" fillOpacity="0.85" />
        <circle
          cx="400"
          cy="300"
          r="6"
          fill="none"
          stroke="#4D8FF7"
          strokeOpacity="0.6"
          strokeWidth="1.5"
        />

        <polyline
          points="780,260 920,260 960,300 1080,300 1120,260 1320,260"
          fill="none"
          stroke="url(#ramalAC)"
          strokeWidth="2"
        />
        <circle
          cx="920"
          cy="260"
          r="7"
          fill="none"
          stroke="#F04545"
          strokeOpacity="0.7"
          strokeWidth="1.5"
        />
        <rect
          x="1076"
          y="296"
          width="8"
          height="8"
          fill="none"
          stroke="#F04545"
          strokeOpacity="0.65"
          strokeWidth="1.5"
        />

        <polyline
          points="100,460 240,460 280,500 380,500 420,460 600,460"
          fill="none"
          stroke="url(#ramalSAN)"
          strokeWidth="2"
        />
        <rect
          x="236"
          y="456"
          width="8"
          height="8"
          fill="none"
          stroke="#F5A623"
          strokeOpacity="0.7"
          strokeWidth="2"
        />

        <polyline
          points="640,420 700,420 740,460 820,460 860,420 940,420"
          fill="none"
          stroke="url(#ramalSAN)"
          strokeWidth="2"
        />
        <rect
          x="696"
          y="416"
          width="8"
          height="8"
          fill="none"
          stroke="#F5A623"
          strokeOpacity="0.65"
          strokeWidth="1.5"
        />

        <line x1="500" y1="60" x2="500" y2="500" stroke="url(#bajanteSAN)" strokeWidth="3" />
        <circle
          cx="500"
          cy="60"
          r="6"
          fill="none"
          stroke="#F5A623"
          strokeOpacity="0.7"
          strokeWidth="2"
        />
        <circle
          cx="500"
          cy="500"
          r="6"
          fill="none"
          stroke="#F5A623"
          strokeOpacity="0.7"
          strokeWidth="2"
        />

        <line x1="1100" y1="80" x2="1100" y2="480" stroke="url(#bajanteLL)" strokeWidth="3" />
        <circle
          cx="1100"
          cy="80"
          r="6"
          fill="none"
          stroke="#8B5CF6"
          strokeOpacity="0.7"
          strokeWidth="2"
        />
        <circle
          cx="1100"
          cy="480"
          r="6"
          fill="none"
          stroke="#8B5CF6"
          strokeOpacity="0.7"
          strokeWidth="2"
        />

        <line x1="700" y1="60" x2="700" y2="420" stroke="url(#bajanteSAN)" strokeWidth="3" />
        <circle
          cx="700"
          cy="420"
          r="6"
          fill="none"
          stroke="#F5A623"
          strokeOpacity="0.7"
          strokeWidth="2"
        />

        <line x1="1240" y1="120" x2="1240" y2="460" stroke="url(#montanteGAS)" strokeWidth="3" />
        <circle
          cx="1240"
          cy="120"
          r="9"
          fill="none"
          stroke="#A855F7"
          strokeOpacity="0.8"
          strokeWidth="2"
        />
        <circle cx="1240" cy="120" r="3" fill="#A855F7" fillOpacity="0.9" />
        <circle
          cx="1240"
          cy="290"
          r="6"
          fill="none"
          stroke="#A855F7"
          strokeOpacity="0.6"
          strokeWidth="1.5"
        />

        <line x1="1300" y1="180" x2="1380" y2="180" stroke="url(#montanteGAS)" strokeWidth="3" />
        <circle
          cx="1300"
          cy="180"
          r="6"
          fill="none"
          stroke="#A855F7"
          strokeOpacity="0.6"
          strokeWidth="1.5"
        />

        <line x1="500" y1="460" x2="380" y2="460" stroke="url(#ramalSAN)" strokeWidth="2" />
        <line x1="700" y1="420" x2="740" y2="420" stroke="url(#ramalSAN)" strokeWidth="2" />
        <line
          x1="1100"
          y1="300"
          x2="1240"
          y2="300"
          stroke="url(#montanteGAS)"
          strokeWidth="1.5"
          strokeOpacity="0.4"
        />

        <line
          x1="60"
          y1="180"
          x2="1380"
          y2="180"
          stroke="url(#lineaGuia)"
          strokeWidth="1"
          strokeDasharray="6 8"
        />
        <line
          x1="60"
          y1="400"
          x2="1380"
          y2="400"
          stroke="url(#lineaGuia)"
          strokeWidth="1"
          strokeDasharray="6 8"
        />
        <line
          x1="60"
          y1="540"
          x2="1380"
          y2="540"
          stroke="url(#lineaGuia)"
          strokeWidth="1"
          strokeDasharray="6 8"
        />

        <g transform="translate(360,170)" opacity="0.55">
          <line x1="0" y1="0" x2="0" y2="14" stroke="#f0f4f8" strokeOpacity="0.35" />
          <text
            x="6"
            y="11"
            fill="#f0f4f8"
            fontFamily="Geist, monospace"
            fontSize="9"
            fontWeight="700"
          >
            +1.20
          </text>
        </g>
        <g transform="translate(1180,390)" opacity="0.55">
          <line x1="0" y1="0" x2="0" y2="14" stroke="#f0f4f8" strokeOpacity="0.35" />
          <text
            x="6"
            y="11"
            fill="#f0f4f8"
            fontFamily="Geist, monospace"
            fontSize="9"
            fontWeight="700"
          >
            NPT +0.00
          </text>
        </g>
        <g transform="translate(740,400)" opacity="0.5">
          <line x1="0" y1="0" x2="0" y2="14" stroke="#f0f4f8" strokeOpacity="0.35" />
          <text
            x="6"
            y="11"
            fill="#f0f4f8"
            fontFamily="Geist, monospace"
            fontSize="9"
            fontWeight="700"
          >
            -0.60
          </text>
        </g>

        <rect
          x="120"
          y="430"
          width="100"
          height="60"
          fill="#F5A623"
          fillOpacity="0.06"
          stroke="#F5A623"
          strokeOpacity="0.25"
          strokeWidth="1"
        />
        <rect
          x="900"
          y="240"
          width="100"
          height="60"
          fill="#F04545"
          fillOpacity="0.06"
          stroke="#F04545"
          strokeOpacity="0.25"
          strokeWidth="1"
        />
        <rect
          x="660"
          y="380"
          width="80"
          height="50"
          fill="#4D8FF7"
          fillOpacity="0.06"
          stroke="#4D8FF7"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
      </svg>
    </>
  );
}
