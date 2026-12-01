/** Consulta normativa por país: NTC (Norma Técnica Colombiana), RAS (Reglamento de Agua y
 *  Saneamiento), NSR (Norma Sismo Resistente), NFPA 13 y tablas de referencia, filtradas por el
 *  país del proyecto. Ej: proyecto en Colombia -> acordeón RAS/NTC; en Perú -> marco local RNE
 *  (Reglamento Nacional de Edificaciones) + NFPA 13. «Criterios de diseño» es solo lectura: los
 *  valores salen del perfil del país, igual que los chequeos. */
import { useState, type ReactNode, type Key } from 'react';
import { useProject } from '../../context/ProjectContext.tsx';
import { FILTROS_NORM } from '../../constants';
import { perfilDe } from '../../constants/countryStandards.ts';
import { perfilRciDe } from '../../constants/rciCountryStandards.ts';
import { TabBtn, FilterBtn } from './shared.tsx';
import {
  SECCIONES,
  filtrarSecciones,
  seccionesPorPais,
  type SeccionNormativa,
} from './regulationsData.ts';
import { CountryCriteria } from './CountryCriteria.tsx';
import { CountrySectionContent } from './CountrySectionContent.tsx';
import { NTC1500 } from './sections/NTC1500';
import { RAS2000 } from './sections/RAS2000';
import { NTC3728 } from './sections/NTC3728';
import { NSR10 } from './sections/NSR10';
import { NFPA13 } from './sections/NFPA13';
import { NTC3096 } from './sections/NTC3096';
import { TablasRef } from './sections/TablesRef.tsx';

export default function Normativa() {
  const [filtro, setFiltro] = useState('todos');
  const [abiertas, setAbiertas] = useState<Record<string, boolean>>({});
  const [vista, setVista] = useState('referencias');
  const { proy } = useProject();
  const [critFil, setCritFil] = useState('todos');

  /* País del proyecto = única verdad. perfilDe cae a Colombia si el país no se reconoce. */
  const perfil = perfilDe(proy.pais);
  const rci = perfilRciDe(proy.pais);

  /* En Colombia se mantienen las normas nacionales detalladas; en los otros cinco países
     las PESTAÑAS se sustituyen por las suyas (RNE, NEC, OGUC/NCh, IRAM, NB). */
  const secciones: SeccionNormativa[] =
    perfil.id === 'CO'
      ? SECCIONES.map((s) => ({ ...s, paises: s.paises as readonly string[] }))
      : seccionesPorPais(perfil, rci);
  const secFiltradas = filtrarSecciones(secciones, perfil.id, filtro);

  const toggleSeccion = (id: string) => {
    setAbiertas((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const tabsRow = (
    <div role="tablist" className="norm-filters">
      <TabBtn
        id="tab-referencias"
        active={vista === 'referencias'}
        onClick={() => setVista('referencias')}
      >
        Referencias normativas
      </TabBtn>
      <TabBtn
        id="tab-criterios"
        active={vista === 'criterios'}
        onClick={() => setVista('criterios')}
      >
        Criterios de diseño
      </TabBtn>
    </div>
  );

  if (vista === 'criterios') {
    return (
      <div
        className="fu norm-tab norm-col norm-tab-sin-scroll"
        data-tour="cf-tab-crit"
        role="tabpanel"
        aria-labelledby="tab-criterios"
      >
        {tabsRow}
        <section className="card shrink-0">
          <div className="norm-pad-12-16 ch">
            <h2 className="norm-fs-14 ct-t">Criterios de diseño — {perfil.nombre}</h2>
            <span className="norm-fs-12 ct-s">
              Generado desde el perfil del país · solo lectura, sin rangos editables
            </span>
          </div>
          <div className="norm-pad-10 cb">
            <div className="norm-filters">
              {FILTROS_NORM.map((f) => (
                <FilterBtn key={f.k} active={critFil === f.k} onClick={() => setCritFil(f.k)}>
                  {f.l}
                </FilterBtn>
              ))}
            </div>
          </div>
        </section>
        <div className="norm-scroll-col">
          <CountryCriteria perfil={perfil} rci={rci} filtro={critFil} />
        </div>
      </div>
    );
  }

  return (
    <div className="norm-col-0 fu norm-tab" role="tabpanel" aria-labelledby="tab-referencias">
      {tabsRow}
      <div className="norm-filter-bar">
        {FILTROS_NORM.map((f) => (
          <FilterBtn key={f.k} active={filtro === f.k} onClick={() => setFiltro(f.k)}>
            {f.l}
          </FilterBtn>
        ))}
      </div>

      {secFiltradas.length === 0 && (
        <div className="ib info">
          <span>ℹ</span>
          <span>Seleccione una red para ver su normativa aplicable.</span>
        </div>
      )}

      {secFiltradas.map((sec) => (
        <NormaCard
          key={sec.id}
          id={sec.id}
          titulo={sec.titulo}
          subt={sec.subt}
          url={sec.url}
          isOpen={!!abiertas[sec.id]}
          onToggle={toggleSeccion}
        >
          <ContenidoSeccion id={sec.id} perfil={perfil} rci={rci} />
        </NormaCard>
      ))}
    </div>
  );
}

function ContenidoSeccion({
  id,
  perfil,
  rci,
}: {
  id: string;
  perfil: ReturnType<typeof perfilDe>;
  rci: ReturnType<typeof perfilRciDe>;
}) {
  if (id.startsWith('pais-')) return <CountrySectionContent id={id} perfil={perfil} rci={rci} />;
  switch (id) {
    case 'ntc1500':
      return <NTC1500 />;
    case 'ras2000':
      return <RAS2000 />;
    case 'ntc3728':
      return <NTC3728 />;
    case 'nsr10':
      return <NSR10 />;
    case 'nfpa13':
      return <NFPA13 />;
    case 'ntc3096':
      return <NTC3096 />;
    case 'tables':
      return <TablasRef />;
    default:
      return null;
  }
}

interface NormaCardProps {
  key?: Key;
  id: string;
  titulo: string;
  subt: string;
  /** Enlace público de la norma: se pinta en el subtítulo de la pestaña. */
  url?: string;
  isOpen: boolean;
  onToggle: (id: string) => void;
  children: ReactNode;
}

function NormaCard({ id, titulo, subt, url, isOpen, onToggle, children }: NormaCardProps) {
  return (
    <div className={`card${isOpen ? ' sec-open' : ''} norm-top-border`}>
      <div className="card-h">
        {/* El botón abre/cierra; el enlace es HERMANO (anidar <a> dentro de <button> es HTML
            inválido y el navegador puede no abrirlo). */}
        <button
          type="button"
          className="norm-clickable norm-card-toggle"
          onClick={() => onToggle(id)}
          aria-expanded={isOpen}
          aria-controls={`reg-card-content-${id}`}
        >
          <div>
            <h2 className="card-t norm-fs-15">{titulo}</h2>
            <span className="td-mono norm-block-12">{subt}</span>
          </div>
        </button>
        <div className="norm-card-actions">
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="norm-norma-link"
              title={`Abrir ${titulo} en el sitio oficial`}
            >
              Ver norma pública <span aria-hidden="true">↗</span>
            </a>
          ) : null}
          <button
            type="button"
            className="norm-fs-14 norm-card-chevron"
            onClick={() => onToggle(id)}
            aria-expanded={isOpen}
            aria-controls={`reg-card-content-${id}`}
            aria-label={isOpen ? `Cerrar ${titulo}` : `Abrir ${titulo}`}
          >
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path
                d="m4 6 4 4 4-4"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>
      {isOpen && (
        <div className="card-body-wrap" id={`reg-card-content-${id}`}>
          {children}
        </div>
      )}
    </div>
  );
}
