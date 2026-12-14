import type { CSSProperties } from 'react';
import { MONO_3D } from './config3d';

/** Título ámbar de los modales oscuros (alerta global y mover UC (Unidades de Consumo)). */
export const modalTitle: CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
  color: '#F5A623',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  borderBottom: '1px solid rgba(255,255,255,0.06)',
  paddingBottom: 10,
};

/** Botón secundario (Cancelar) de los modales de accesorio y de mover UC (Unidades de Consumo). */
export const secondaryButton: CSSProperties = {
  padding: '8px 18px',
  background: 'transparent',
  border: '1px solid #3a494a',
  borderRadius: 6,
  color: '#a9b8bd',
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: 12,
  fontFamily: MONO_3D,
  textTransform: 'uppercase',
};

/** Fila de opción seleccionable de los modales de accesorio y de mover UC (Unidades de Consumo). */
export const optionRow: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '10px 12px',
  borderRadius: 4,
  cursor: 'pointer',
  fontFamily: MONO_3D,
  fontSize: 12,
  textAlign: 'left',
  transition: 'all 0.15s ease',
};

/** Botón primario (Confirmar, sin fondo propio: cada modal lo pinta según su selección) de los modales de accesorio y de mover UC (Unidades de Consumo). */
export const primaryButton: CSSProperties = {
  padding: '8px 18px',
  border: 'none',
  borderRadius: 6,
  fontWeight: 700,
  fontSize: 12,
  fontFamily: MONO_3D,
  textTransform: 'uppercase',
  transition: 'all 0.15s ease',
};

/** Botón primario con acento (var(--acc)) de los modales de calibración de la workarea. Distinto de `primaryButton`: sin fondo propio en aquel, con fondo de acento en este. */
export const accentButton: CSSProperties = {
  padding: '7px 24px',
  background: 'var(--acc)',
  border: 'none',
  borderRadius: 'var(--r)',
  color: '#fff',
  fontWeight: 600,
  fontSize: 13,
  cursor: 'pointer',
};
