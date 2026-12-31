/** Barra lateral del área de trabajo: las pestañas (NAV_TABS) que navegan por la ruta flow.
 *  Ej: clic en «Tablas» -> cambia el splat de la URL sin recargar el proyecto. */
import { useNavigate } from 'react-router';
import { NAV_TABS } from '../constants';
import { getActiveProyectoId } from '../services/storageService.ts';
import { rutaVisor } from '../../../lib/workspaceRoutes.ts';
import { prefetchRedesInicial } from './workareaContent/networksTab.tsx';

interface WorkAreaSidebarProps {
  tab: string;
  setTab: (tab: string) => void;
}

function WorkAreaSidebar({ tab, setTab }: WorkAreaSidebarProps) {
  const navigate = useNavigate();
  return (
    <nav className="nav">
      <ul style={{ display: 'contents', listStyle: 'none', margin: 0, padding: 0 }}>
        {NAV_TABS.map((t) => (
          <li key={t.id} style={{ display: 'contents' }}>
            <button
              type="button"
              className={`ntab ${t.id === 'visor' ? '' : tab === t.id ? 'on' : ''}`}
              onClick={() => {
                if (t.id === 'visor') {
                  const pid = getActiveProyectoId();
                  navigate(rutaVisor(pid ?? undefined));
                } else setTab(t.id);
              }}
              onMouseEnter={() => {
                if (t.id === 'datos') import('./DesignParameters.tsx').catch(() => {});
                else if (t.id === 'crit') import('./Regulations/Regulations.tsx').catch(() => {});
                else if (t.id === 'iso') import('./workarea/IsometryTab.tsx').catch(() => {});
                else if (t.id === 'redes')
                  prefetchRedesInicial(); // networksTab ya es estático: el prefetch real son los lazy() internos
                // El visor es ruta lazy fuera del árbol: sin precarga, el primer clic cambiaba
                // la URL y la pantalla anterior quedaba visible hasta descargar el chunk.
                else if (t.id === 'visor') import('../pages/ViewerPage.tsx').catch(() => {});
              }}
              onFocus={() => {
                if (t.id === 'redes') prefetchRedesInicial();
                else if (t.id === 'visor') import('../pages/ViewerPage.tsx').catch(() => {});
              }}
              style={t.id === 'redes' ? { flex: '0 0 auto', padding: '12px 28px' } : {}}
            >
              <span className="ntab-ico">
                {t.icoImg ? (
                  <img
                    src={t.icoImg}
                    alt=""
                    width={24}
                    height={24}
                    style={{ width: 24, height: 24, objectFit: 'contain' }}
                    loading="lazy"
                  />
                ) : (
                  <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1 }}>
                    {t.ico}
                  </span>
                )}
              </span>
              {t.l}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export { WorkAreaSidebar };
