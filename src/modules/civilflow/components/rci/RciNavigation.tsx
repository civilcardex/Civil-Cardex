/** Navegación RCI (Red Contra Incendio): pestañas principales y sub-pestañas, sin contexto
 *  (tab/sub llegan por props del shell). Ej: clic en «Hidráulica» cambia la pestaña activa. */
import React, { useEffect, useRef } from 'react';
import { useMediaQuery } from '../../../../hooks/useMediaQuery.ts';

/* ---------- Navegación (pestaña + sub-pestaña activas) ---------- */

/** Ids de las pestañas principales: la Guía abre y «Rociadores» no existe (QR/K/Pmin/S/L/DMR
 *  viven POR PISO en Tipologías; el grupo global roc queda de fallback). Ej: TABS_RCI[0].id ===
 *  'guia' y 'rociadores' no está entre los ids. */
export const TABS_RCI = [
  { id: 'guia', lbl: 'Guía de diseño' },
  { id: 'entradas', lbl: 'Entradas' },
  { id: 'tipologias', lbl: 'Tipologías' },
  { id: 'hidraulica', lbl: 'Hidráulica' },
  { id: 'gabinetes', lbl: 'Gabinetes' },
  { id: 'perfil', lbl: 'Perfil de presiones' },
  { id: 'bomba', lbl: 'Bomba y tanque' },
  { id: 'verificaciones', lbl: 'Verificaciones' },
  { id: 'accesorios', lbl: 'Cantidades de obra' },
] as const;
/** Id válido de pestaña del diseño (la unión de los ids de TABS_RCI). Ej: 'hidraulica'. */
export type TabRci = (typeof TABS_RCI)[number]['id'];

/** Pestañas principales del diseño RCI (Red Contra Incendio): botones-pill en UNA fila que
 *  scrollea horizontal en pantallas angostas (ped. usuario), en vez de envolver a dos filas. Ej:
 *  clic en «Hidráulica». */
export function TabBarRci({
  tab,
  setTab,
  noCumplen,
}: {
  tab: TabRci;
  setTab: (t: TabRci) => void;
  noCumplen: number;
}) {
  /** Scroll del pill activo a la vista al cambiar (la fila scrollea en pantallas angostas). */
  const activoRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // container:'nearest' frena el scroll de ancestros (la guía de tabs); el cast es porque
    // la lib de TS aún no tipa la propiedad (los navegadores la ignoran si no la soportan).
    activoRef.current?.scrollIntoView({
      inline: 'nearest',
      block: 'nearest',
      container: 'nearest',
    } as ScrollIntoViewOptions);
  }, [tab]);
  return (
    /* El scroller exterior + el inner `width:max-content; margin:0 auto`: centrado cuando
     *  las pills caben y scrolleable cuando no (justify-content:center con overflow CLIPea
     *  el inicio — no se puede llegar a las primeras pestañas). Sin scrollbar visible:
     *  la franja de Windows se comería el alto ganado en portátil; las flechas/rueda y el
     *  auto-scroll del activo cubren el acceso a las pestañas ocultas. */
    <div
      style={{
        flexShrink: 0,
        overflowX: 'auto',
        padding: '6px 0',
        minWidth: 0,
        scrollbarWidth: 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          width: 'max-content',
          margin: '0 auto',
        }}
      >
        {TABS_RCI.map((t) => {
          // La guía abre el modal sin cambiar la pestaña activa.
          const esGuia = t.id === 'guia';
          const activa = !esGuia && tab === t.id;
          return (
            <button
              type="button"
              key={t.id}
              ref={activa ? activoRef : undefined}
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              style={{
                flexShrink: 0,
                padding: '6px 16px',
                border: `1.5px solid ${esGuia ? 'color-mix(in srgb, var(--rci) 65%, var(--line))' : activa ? 'var(--rci)' : 'var(--line)'}`,
                borderRadius: 'var(--r)',
                background: esGuia
                  ? 'color-mix(in srgb, var(--rci) 12%, var(--bg3))'
                  : activa
                    ? 'rgba(179,19,27,0.10)'
                    : 'var(--bg3)',
                color: esGuia ? 'var(--txt)' : activa ? 'var(--rci)' : 'var(--txt2)',
                cursor: 'pointer',
                fontSize: 12,
                fontFamily: 'var(--body)',
                fontWeight: activa ? 700 : 500,
                whiteSpace: 'nowrap',
              }}
            >
              {t.lbl}
              {t.id === 'verificaciones' ? (
                <span
                  style={{
                    ...CHIP_CNT,
                    background: noCumplen > 0 ? 'var(--err)' : 'var(--succ)',
                  }}
                >
                  {noCumplen}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
const CHIP_CNT: React.CSSProperties = {
  display: 'inline-block',
  minWidth: 16,
  padding: '0 5px',
  marginLeft: 6,
  borderRadius: 9,
  fontSize: 10,
  color: '#fff',
  textAlign: 'center',
};

/** Item de sub-pestaña vertical: id, título y si debe ocultarse o quedar deshabilitada. */
export interface SubItemRci {
  id: string;
  titulo: string;
  oculto?: boolean;
  /** Deshabilitada (visible pero sin acceso): su guía explica qué falta configurar. */
  disabled?: boolean;
}

/** Nav vertical de sub-pestañas + contenido al lado (patrón .entr del HTML): a la izquierda la
 *  lista (250px), a la derecha lo que se ve. Recuerda la sub abierta por pestaña quien la
 *  invoca (estado del shell). Ej: <SubTabsRci subs={SUBS_ENTRADAS} sub={sub} setSub={setSub}>…</SubTabsRci>. */
export function SubTabsRci({
  subs,
  sub,
  setSub,
  children,
  llena = false,
}: {
  subs: readonly SubItemRci[];
  sub: string | null;
  setSub: (s: string) => void;
  children: React.ReactNode;
  ancho?: number;
  /** `true` hace que el contenido ocupe el alto restante (el Perfil lo usa para encajar
   *  el gráfico en el viewport sin scroll vertical). */
  llena?: boolean;
}) {
  const visibles = subs.filter((s) => !s.oculto);
  /* Densidad por PANTALLA (H-06, ped. 2026-11-23 + 2026-11-17): compacta SOLO en ventanas
   *  bajas (portátil 14-15", ≤860 px de alto — ahí las 15 filas de Normativa caben sin
   *  scroll); en monitor se conserva la letra mayor del ped. 2026-11-17. */
  const portatil = useMediaQuery('(max-height: 860px)');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minHeight: 0, flex: 1 }}>
      {/* Sub-pestañas HORIZONTALES (ped. usuario): una fila de chips en la banda superior de
       *  la página — pegada ARRIBA (ped. 2026-11-17: «sube un poco»). */}
      <nav
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 2,
          background: 'var(--bg2)',
          display: 'flex',
          flexWrap: 'wrap',
          flexShrink: 0,
          gap: 4,
          padding: portatil ? '2px 2px 3px' : '2px 2px 4px',
          borderBottom: '1px solid var(--line)',
        }}
      >
        {visibles.map((s, i) => (
          <button
            key={s.id}
            onClick={() => setSub(s.id)}
            disabled={s.disabled}
            aria-current={sub === s.id ? 'true' : undefined}
            title={
              s.disabled ? 'Requiere diseño sísmico activo (Entradas → Normativa local)' : undefined
            }
            style={{
              display: 'flex',
              gap: portatil ? 5 : 6,
              alignItems: 'center',
              border: 0,
              background: 'none',
              padding: portatil ? '3px 8px' : '4px 10px',
              borderRadius: 5,
              cursor: s.disabled ? 'not-allowed' : 'pointer',
              opacity: s.disabled ? 0.45 : 1,
              color: sub === s.id ? 'var(--txt)' : 'var(--txt2)',
              fontWeight: sub === s.id ? 600 : 400,
              borderBottom: `2px solid ${sub === s.id ? 'var(--rci)' : 'transparent'}`,
              fontSize: portatil ? 12.5 : 14,
            }}
          >
            <span
              style={{
                fontWeight: 700,
                color: 'var(--txt3)',
                fontSize: portatil ? 10 : 11,
              }}
            >
              {i + 1}
            </span>
            <span>{s.titulo}</span>
          </button>
        ))}
      </nav>
      <div
        style={{
          minWidth: 0,
          ...(llena
            ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' as const }
            : null),
        }}
      >
        {children}
      </div>
    </div>
  );
}
