import type { PlanItem } from '../context/PlansContext.tsx';
import { ViewerPage_S4, ViewerPage_S5, ViewerPage_S6 } from './viewerStyles.ts';

/** Presenta los planos disponibles para cambiar de piso en el menú desplegable del visor. Ej: el plano elegido puede estar listo mientras aún se descarga el siguiente. */
export function ViewerPlanList({
  plans,
  activeIndex,
  onSelect,
  onAddPlan,
  puedeEditar,
  onIrPlanos,
}: {
  plans: PlanItem[];
  activeIndex: number;
  onSelect: (i: number) => void;
  onAddPlan: () => void;
  puedeEditar: boolean;
  onIrPlanos: () => void;
}) {
  return (
    <div role="listbox" aria-label="Seleccionar plano" style={ViewerPage_S4}>
      {plans.length === 0 && (
        <div
          style={{
            padding: '12px 16px',
            color: '#8AB4D6',
            fontFamily: 'Geist, monospace',
            fontSize: 12,
            textAlign: 'center',
          }}
        >
          No hay planos cargados
        </div>
      )}
      {plans.map((p, i) => (
        <div
          key={p.id}
          className="viewer-plan-control"
          role="option"
          aria-selected={i === activeIndex}
          tabIndex={0}
          onClick={() => onSelect(i)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelect(i);
            }
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 12px',
            cursor: 'pointer',
            background: i === activeIndex ? 'rgba(0,220,229,0.06)' : 'transparent',
            borderLeft: i === activeIndex ? '3px solid #00dce5' : '3px solid transparent',
            transition: 'background-color 0.12s, border-color 0.12s',
          }}
          onMouseEnter={(e) => {
            if (i !== activeIndex) e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
          }}
          onMouseLeave={(e) => {
            if (i !== activeIndex) e.currentTarget.style.background = 'transparent';
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: '#00dce5' }}>📄</span>
            <span
              style={{
                fontFamily: 'Geist, monospace',
                fontSize: 12,
                color: '#e2e2e8',
                maxWidth: 180,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {p.name}
            </span>
          </div>
          {i === activeIndex && (
            <span style={{ fontFamily: 'Geist, monospace', fontSize: 12, color: '#00dce5' }}>
              ●
            </span>
          )}
        </div>
      ))}
      <div
        style={{
          borderTop: '1px solid #3a494a',
          padding: '6px 12px',
          display: 'flex',
          gap: 8,
        }}
      >
        <button
          type="button"
          onClick={onAddPlan}
          disabled={!puedeEditar}
          title={puedeEditar ? undefined : 'Solo lectura: tu cuenta no tiene permiso de edición.'}
          style={ViewerPage_S5}
        >
          + Agregar
        </button>
        <button type="button" onClick={onIrPlanos} style={ViewerPage_S6}>
          📐 Planos
        </button>
      </div>
    </div>
  );
}
