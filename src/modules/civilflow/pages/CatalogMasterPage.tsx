import { useEffect, useState, lazy, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { GAS } from '../constants/engineeringDataGas.ts';
import { OPEN_TAB_KEY } from '../constants/storage-keys.ts';
import { SANITARIAS, RCI, AGUA_FRIA, AGUA_CALIENTE, VENTILACION } from './catalog/catalogData.ts';
import SectionCard from './catalog/SectionCard.tsx';
import {
  PipeTable,
  GasTable,
  ContadoresTable,
  MaterialesPorRedTable,
  CoefFriccionTable,
  EscorrentiaCubiertaTable,
  ManningCanalesLlTable,
} from './catalog/CatalogTables.tsx';
const RejillasCatalogTable = lazy(() => import('./catalog/RejillasCatalogTable.tsx'));
import { rutaFlow } from '../../../lib/workspaceRoutes.ts';
import { usePageMeta } from '../../../hooks/usePageMeta.ts';
import { useTour } from '../../../components/tour/useTour.tsx';
import { useIsMobile } from '../../../hooks/useMediaQuery.ts';
const CatalogMasterPage_S1: React.CSSProperties = {
  position: 'absolute',
  left: 0,
  padding: '5px 11px',
  background: 'var(--bg3)',
  border: '1px solid var(--line)',
  borderRadius: 3,
  color: 'var(--txt2)',
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: 12,
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  flexShrink: 0,
};

const pageBtn = {
  padding: '5px 12px',
  border: '1px solid var(--line)',
  borderRadius: 3,
  fontFamily: 'var(--mono)',
  fontSize: 12,
  cursor: 'pointer',
  background: 'var(--bg3)',
  color: 'var(--txt2)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: 'all .15s',
  minWidth: 30,
};

/** Página "Catálogo Maestro" (pestaña Parámetros de diseño): tablas dimensionales de tubería por red (san, vent, af, ac, rci, gas) y de rejillas. Ej: consultas el diámetro interior del PVC de 3/4" antes de dimensionar. */
export default function CatalogMasterPage() {
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [subpage, setSubpage] = useState(1);
  useEffect(() => {
    if (subpage === 1 && hash === '#coef-friccion-rci') {
      document.getElementById('coef-friccion-rci')?.scrollIntoView();
    }
  }, [hash, subpage]);
  usePageMeta(
    'Catálogo Maestro',
    'Catálogo de materiales, tuberías y equipos para diseño hidrosanitario. PVC, CPVC, cobre, acero y más según NTC 1500.',
  );

  const tour = useTour('cf:catmaestro');
  return (
    <div
      style={{
        height: '100%',
        background: 'var(--bg)',
        color: 'var(--txt)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <script type="application/ld+json">
        {JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: 'Catálogo maestro — CivilFlow',
          description:
            'Catálogo de materiales, tuberías, accesorios y equipos para diseño hidrosanitario.',
          numberOfItems: [
            ...SANITARIAS,
            ...VENTILACION,
            ...AGUA_FRIA,
            ...AGUA_CALIENTE,
            ...RCI,
            ...GAS,
          ].reduce((acc, g) => acc + g.rows.length, 0),
        })}
      </script>
      <div
        style={{
          padding: '14px 16px 0',
          display: 'flex',
          flexDirection: 'column',
          gap: 0,
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            flexShrink: 0,
            position: 'relative',
            marginBottom: 12,
          }}
        >
          <button
            type="button"
            className="td-mono"
            onClick={() => {
              sessionStorage.setItem(OPEN_TAB_KEY, 'datos');
              navigate(rutaFlow(undefined, 'datos'));
            }}
            style={CatalogMasterPage_S1}
          >
            ← VOLVER
          </button>
          {tour}
          <h1
            className="td-mono"
            style={{
              fontSize: 16,
              fontWeight: 700,
              color: 'var(--txt)',
              margin: 0,
              letterSpacing: 0.5,
              textTransform: 'uppercase',
            }}
          >
            Catálogo Maestro
          </h1>
        </div>

        <div
          data-tour="catmaestro-contenido"
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'auto',
            padding: '6px 0',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          {subpage === 1 && (
            <>
              <CoefFriccionTable />
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: isMobile ? '1fr' : '1fr 0.45fr',
                  gap: 12,
                  flexShrink: 0,
                }}
              >
                <SectionCard title="Materiales por red" subtitle="Por sistema" compact>
                  <MaterialesPorRedTable />
                </SectionCard>
                <SectionCard title="Contadores" subtitle="Qn(LPS)" compact>
                  <ContadoresTable />
                </SectionCard>
              </div>
            </>
          )}

          {/* Aguas lluvias: escorrentía y Manning de canales de cubierta (orig. usuario:
          página propia, una fila con dos columnas al 50%). */}
          {subpage === 5 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr',
                gap: 12,
                alignContent: 'start',
              }}
            >
              <SectionCard
                title="Escorrentía por material de cubierta"
                subtitle="Aguas lluvias"
                compact
              >
                <EscorrentiaCubiertaTable />
              </SectionCard>
              <SectionCard
                title="Manning por material — canal cubierta"
                subtitle="Aguas lluvias"
                compact
              >
                <ManningCanalesLlTable />
              </SectionCard>
            </div>
          )}

          {subpage === 2 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)',
                gap: 12,
                alignContent: 'start',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <SectionCard title="Sanitarias" subtitle="PVC-S · NTC 1500" compact>
                  <PipeTable groups={SANITARIAS} compact />
                </SectionCard>
                <SectionCard title="Ventilación" subtitle="PVC-V" compact>
                  <PipeTable groups={VENTILACION} compact />
                </SectionCard>
              </div>
              <SectionCard title="Agua fría" subtitle="PVC-Pr · NTC 1500" compact>
                <PipeTable groups={AGUA_FRIA} compact />
              </SectionCard>
              <SectionCard title="Agua caliente" subtitle="CPVC · NTC 1500" compact>
                <PipeTable groups={AGUA_CALIENTE} compact />
              </SectionCard>
            </div>
          )}

          {subpage === 3 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)',
                gap: 12,
                alignContent: 'start',
              }}
            >
              <SectionCard title="Gas — Acero" subtitle="Galvanizado · Carbón" compact>
                <GasTable groups={GAS.slice(0, 2)} compact />
              </SectionCard>
              <SectionCard title="Gas — Cobre" subtitle="Rígido · Flexible" compact>
                <GasTable groups={GAS.slice(2, 4)} compact />
              </SectionCard>
              <SectionCard title="Gas — PE" subtitle="PE al PE · Polietileno" compact>
                <GasTable groups={GAS.slice(4)} compact />
              </SectionCard>
            </div>
          )}

          {subpage === 6 && (
            <Suspense fallback={null}>
              <RejillasCatalogTable />
            </Suspense>
          )}
          {subpage === 4 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)',
                gap: 12,
                alignContent: 'start',
              }}
            >
              <SectionCard title="Contra incendio — SCH 10" subtitle="Acero al carbono" compact>
                <PipeTable groups={[RCI[0]]} compact />
              </SectionCard>
              <SectionCard title="Contra incendio — SCH 40" subtitle="Acero al carbono" compact>
                <PipeTable groups={[RCI[1]]} compact />
              </SectionCard>
              <SectionCard
                title="Contra incendio — PVC / Galv."
                subtitle="C900 RDE · Galvanizado"
                compact
              >
                <PipeTable groups={RCI.slice(2)} compact />
              </SectionCard>
            </div>
          )}
        </div>

        <nav
          aria-label="Paginación de catálogo"
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 4,
            flexShrink: 0,
            padding: '8px 0 12px',
            borderTop: '1px solid var(--line)',
          }}
        >
          <button
            type="button"
            aria-label="Página anterior"
            onClick={() => setSubpage(Math.max(1, subpage - 1))}
            style={{
              ...pageBtn,
              opacity: subpage === 1 ? 0.3 : 1,
              cursor: subpage === 1 ? 'default' : 'pointer',
            }}
          >
            ←
          </button>
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button
              type="button"
              key={n}
              onClick={() => setSubpage(n)}
              style={{
                ...pageBtn,
                background: subpage === n ? 'rgba(0,220,229,0.15)' : 'var(--bg3)',
                border: `1px solid ${subpage === n ? 'rgba(0,220,229,0.55)' : 'var(--line)'}`,
                color: subpage === n ? '#00dce5' : 'var(--txt2)',
                fontWeight: subpage === n ? 700 : 500,
              }}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            aria-label="Página siguiente"
            onClick={() => setSubpage(Math.min(6, subpage + 1))}
            style={{
              ...pageBtn,
              opacity: subpage === 6 ? 0.3 : 1,
              cursor: subpage === 6 ? 'default' : 'pointer',
            }}
          >
            →
          </button>
        </nav>
      </div>
    </div>
  );
}
