import { useState } from 'react';
import { EditableSection } from '../shared/EditLock.tsx';
import { UnidadesPanel } from './UnitsPanel.tsx';
import { CategoriasInsumoPanel } from './CategoriesSupplyPanel.tsx';
import { CategoriasApuPanel } from './CategoriesApuPanel.tsx';
import { TiposEquipoPanel } from './TypesEquipmentPanel.tsx';
import { OrigenesPanel } from './OriginsPanel.tsx';
import { UnidadesTransportePanel } from './UnitsTransportPanel.tsx';
import { ParametrosApuPanel } from './ParametersApuPanel.tsx';
import { PerfilPaisPanel } from './ProfileCountryPanel.tsx';
import { FactorPrestacionalPanel } from './FactorBenefitPanel.tsx';

type ConfigSub =
  | 'parametros'
  | 'factor_prestacional'
  | 'perfil_pais'
  | 'unidades'
  | 'categorias_insumo'
  | 'categorias_apu'
  | 'tipos_equipo'
  | 'origenes'
  | 'unidades_transporte';

const SUBS: { id: ConfigSub; label: string }[] = [
  { id: 'perfil_pais', label: 'Perfil de país' },
  { id: 'parametros', label: 'Parámetros APU' },
  { id: 'factor_prestacional', label: 'Factor prestacional' },
  { id: 'unidades', label: 'Unidades' },
  { id: 'categorias_insumo', label: 'Categorías insumo' },
  { id: 'categorias_apu', label: 'Categorías APU' },
  { id: 'tipos_equipo', label: 'Tipos de equipo' },
  { id: 'origenes', label: 'Orígenes' },
  { id: 'unidades_transporte', label: 'Unidades de transporte' },
];

/**
 * Tab de configuración: sidebar vertical de sub-pestañas (parámetros APU (Análisis de Precios
 * Unitarios), factor prestacional, perfil de país, unidades, categorías…) a la izquierda y
 * el panel a su derecha. EDITAR/LISTO arriba a la derecha; solo el panel se opaca en lectura.
 */
export function ConfigTab() {
  const [sub, setSub] = useState<ConfigSub>('perfil_pais');

  return (
    <EditableSection dim={false}>
      <div className="cm-split-top">
        <nav aria-label="Configuración" className="cm-side-nav">
          {SUBS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`cm-btn cm-subnav-btn ${sub === s.id ? 'cm-btn-primary' : ''}`}
              onClick={() => setSub(s.id)}
              aria-current={sub === s.id ? 'true' : undefined}
            >
              {s.label}
            </button>
          ))}
        </nav>
        <div className="cm-flex-1-min">
          {sub === 'parametros' && <ParametrosApuPanel />}
          {sub === 'factor_prestacional' && <FactorPrestacionalPanel />}
          {sub === 'perfil_pais' && <PerfilPaisPanel />}
          {sub === 'unidades' && <UnidadesPanel />}
          {sub === 'categorias_insumo' && <CategoriasInsumoPanel />}
          {sub === 'categorias_apu' && <CategoriasApuPanel />}
          {sub === 'tipos_equipo' && <TiposEquipoPanel />}
          {sub === 'origenes' && <OrigenesPanel />}
          {sub === 'unidades_transporte' && <UnidadesTransportePanel />}
        </div>
      </div>
    </EditableSection>
  );
}
