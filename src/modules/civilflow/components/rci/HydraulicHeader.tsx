/** Encabezado de la hidráulica del piso: barra de controles (.hbar) y presentación de las
 *  sub-pestañas Ramales/Tramos/Nudos/Detalle. Sin estado propio: los modos de edición y el
 *  guardado del dibujo quedan en RCIHydraulics.tsx. Ej: <Hbar nota={…}>3 controles</Hbar>. */
import { Children, Fragment, type CSSProperties, type ReactNode } from 'react';
import { IN_CELDA } from './RCIEditableCell.tsx';
import { SubTabsRci, type SubItemRci } from './RCIUI.tsx';

/** Barra horizontal de controles de la red (el .hbar del HTML): campos + nota al pie. */
export const HB: CSSProperties = { display: 'grid', gap: 2, fontSize: 13, color: 'var(--txt2)' };
/** Control activo de la hbar: caja tipo sanitario con el tamaño de la vista (13). */
export const HBIN: CSSProperties = { ...IN_CELDA, fontSize: 14, width: 150 };
/** Control activo de las celdas: caja tipo sanitario con el tamaño de la vista (13); el width
 *  propio va por celda — fijo o con anchoValor (el del valor) para que EDITAR no ensanche. */
/** Barra .hbar del HTML (ped. usuario 2026-11-20): controles EMPAQUETADOS A LA IZQUIERDA,
 *  separados por una LÍNEA DIVISORIA vertical entre cada uno, y la nota también a la
 *  izquierda tras una divisoria más. Ej: <Hbar nota={…}>3 controles</Hbar>. */
export function Hbar({ children, nota }: { children: ReactNode; nota: ReactNode }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'end',
        gap: 16,
        padding: '6px 10px',
        background: 'var(--bg3)',
        borderRadius: 6,
        marginBottom: 6,
      }}
    >
      {Children.toArray(children).map((c, i) => (
        <Fragment key={i}>
          {i > 0 ? (
            <div style={{ width: 1, alignSelf: 'stretch', background: 'var(--line)' }} />
          ) : null}
          {c}
        </Fragment>
      ))}
      {/* La nota TAMBIÉN a la izquierda (ped. usuario 2026-11-20), tras una divisoria más. */}
      <div
        style={{
          width: 1,
          alignSelf: 'stretch',
          background: 'var(--line)',
        }}
      />
      <div style={{ fontSize: 12, color: 'var(--txt3)', lineHeight: 1.45 }}>{nota}</div>
    </div>
  );
}

/** Sub-pestañas de Hidráulica (ped. usuario): las 4 con contenido — Ramales, Tramos, Nudos,
 *  Detalle rociador a rociador — en el orden del HTML. */
export const SUBS_HID: SubItemRci[] = [
  { id: 'ramales', titulo: 'Ramales' },
  { id: 'tramos', titulo: 'Tramos' },
  { id: 'nudos', titulo: 'Nudos' },
  { id: 'detalle', titulo: 'Detalle rociador a rociador' },
];

/** Presentación de las sub-pestañas de Hidráulica: monta SubTabsRci con SUBS_HID y ancho 190.
 *  La sub activa y su cambio llegan por props (la nav vive en RCIHydraulics). */
export function HydraulicSubTabs({
  sub,
  onSub,
  children,
}: {
  sub: string;
  onSub: (id: string) => void;
  children: ReactNode;
}) {
  return (
    <SubTabsRci subs={SUBS_HID} sub={sub} setSub={onSub} ancho={190}>
      {children}
    </SubTabsRci>
  );
}
