import type { CSSProperties } from 'react';

/** Botón de los modales rci (Red Contra Incendio) de dibujo (sembrar rociadores / ramales paralelos). */
export const BTN: CSSProperties = {
  border: '1px solid var(--line)',
  background: 'var(--bg3)',
  color: 'var(--txt)',
  borderRadius: 4,
  padding: '3px 10px',
  fontSize: 11,
  cursor: 'pointer',
};

/** Botón primario de los modales rci (Red Contra Incendio) de dibujo: BTN teñido del color de la red. */
export const BTN_PRIM: CSSProperties = {
  ...BTN,
  background: 'var(--rci, #f87171)',
  borderColor: 'var(--rci, #f87171)',
  color: '#fff',
  fontWeight: 700,
};

/** Botón inline de las secciones rci (Red Contra Incendio) de cálculo (gabinetes e hidráulica). Distinto de `BTN`: fondo y color propios, no fusionable sin cambiar píxeles. */
export const BTN_INL: CSSProperties = {
  border: '1px solid var(--line)',
  background: 'var(--bg4)',
  color: 'var(--txt2)',
  borderRadius: 5,
  fontSize: 11,
  padding: '4px 10px',
  cursor: 'pointer',
};
