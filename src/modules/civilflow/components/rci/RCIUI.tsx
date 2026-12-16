/** Átomos de UI del diseño RCI (Red Contra Incendio): sección-card con ancla para «Ir al dato»,
 *  campo con candado de gris y tabla de resultados etiqueta/valor, más el shell de navegación. Ej:
 *  los campos del dibujo se pintan con 🔒 y fondo gris (no editables), los amarillos con input. */
import React, { createContext, useContext } from 'react';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import type { RciResult, RciState, Tips } from '../../lib/rci/types.ts';
import type { TabRci } from './RciNavigation.tsx';

/** Núcleo RCI que queda aquí: tipo RciCtx y contexto de navegación (proveedor único).
 *  Pestañas/sub-pestañas en RciNavigation.tsx y piezas de tabla en RciTableControls.tsx;
 *  se reexporta todo con los mismos nombres para no tocar consumidores. */
export { SubTabsRci, TabBarRci, TABS_RCI } from './RciNavigation.tsx';
export type { SubItemRci, TabRci } from './RciNavigation.tsx';
export {
  COLOR_ESTADO,
  ChipEstado,
  EditTablaBtn,
  KvTabla,
  TagRci,
  useEditarTabla,
} from './RciTableControls.tsx';

/** Contexto que cada sección de RciDesign recibe: estado vivo, resultado del compute y el
 *  editor de amarillos (merge → recompute → debounced save los hace RciDesign). */
export interface RciCtx {
  estado: RciState;
  /** Resultado de compute(estado, clasificar(estado)) — la verdad de los resultados. */
  R: RciResult;
  tips: Tips;
  /** Modo edición global (botón EDITAR de la barra superior). */
  edit: boolean;
  /** Aplica un cambio amarillo al estado (inmutable). */
  editar: (fn: (e: RciState) => RciState) => void;
  /** Cambia la tipología activa Y el piso del visor al representativo de esa tipología, para
   *  que los dos desplegables («Piso activo» y «T2 · Piso 2») siempre coincidan. */
  seleccionarTipologia?: (id: string) => void;
  /** Rectángulo de fuego DEFINIDO en el dibujo del piso activo (área marcada esRectFuego):
   *  polígono y rociadores en metros. Presente solo si el usuario lo marcó y hay piso activo —
   *  la pestaña Rociadores prefiere esta info a la teórica. */
  rectFuego?: {
    ptsM: number[][];
    areaM2: number;
    /** Posiciones (m) de todos los rociadores sembrados/dibujados de los ramales rci. */
    rocPts: number[][];
    /** Ids de ramales rci con al menos un rociador dentro del rectángulo. */
    ramalesDentro: string[];
    /** Polilíneas (m) de los ramales rci del piso — para pintarlos en el esquema del dibujo. */
    ramPtsM: number[][][];
  };
}

/** Contexto de navegación: pestaña/sub activas + el saltador que montan RciDesign y la guía.
 *  `irA` conmuta pestaña+sub y luego hace scroll+foco al campo (data-campo). */
export interface NavRci {
  tab: TabRci;
  sub: string | null;
  irA: (tab: TabRci, sub?: string, campo?: string) => void;
}
const NavCtx = createContext<NavRci>({ tab: 'entradas', sub: null, irA: () => {} });

/** Proveedor interno de RciDesign (los consumidores usan useNavRci). */
export function NavRciProvider({ nav, children }: { nav: NavRci; children: React.ReactNode }) {
  return <NavCtx.Provider value={nav}>{children}</NavCtx.Provider>;
}

/** Nav activa de la vista RCI. Ej: const { irA } = useNavRci(); irA('entradas','normativa','local.reqSismo'). */
export function useNavRci(): NavRci {
  return useContext(NavCtx);
}

/** Strip "A garantizar en la derivación del piso": Q/P que exige la red al montante. */
export function StripRci({ q, p }: { q: number | null; p: number | null }) {
  if (q === null || p === null) return null;
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'auto 1fr',
        gap: '2px 16px',
        alignItems: 'baseline',
        marginTop: 8,
        padding: '7px 16px',
        border: '1px solid var(--rci)',
        borderLeft: '5px solid var(--rci)',
        borderRadius: '0 8px 8px 0',
        background: 'var(--bg3)',
      }}
    >
      <span style={{ fontSize: 12, color: 'var(--txt2)', fontWeight: 600 }}>
        A garantizar en la derivación del piso
      </span>
      <span
        style={{
          fontSize: 20,
          fontWeight: 700,
          color: 'var(--txt)',
          justifySelf: 'end',
          whiteSpace: 'nowrap',
        }}
      >
        {q.toFixed(1)}{' '}
        <span style={{ fontWeight: 400, color: 'var(--txt2)', fontSize: 14 }}>gpm</span> @{' '}
        {p.toFixed(1)}{' '}
        <span style={{ fontWeight: 400, color: 'var(--txt2)', fontSize: 14 }}>psi</span>
      </span>
    </div>
  );
}

/** Sección-card del diseño RCI con ancla `rci-<id>`: el destino de los botones «Ir al dato» de
 *  las verificaciones. `icono` (ruta pública, ej. '/iconos/siamesa.webp') queda a la IZQUIERDA
 *  del título, dentro del h3. Ej: <SecRci id="bomba" titulo="Bomba y tanque">. */
export function SecRci({
  id,
  titulo,
  nota,
  extra,
  icono,
  ayuda,
  llena = false,
  children,
}: {
  id: string;
  titulo: string;
  nota?: React.ReactNode;
  extra?: React.ReactNode;
  /** Ruta pública del icono decorativo (22×22, a la izquierda del título). */
  icono?: string;
  /** Ayuda del bloque: el título la muestra en globo popover (InfoPopover). */
  ayuda?: string;
  /** `true`: la card llena el alto disponible (cuerpo flex) para encajar sin scroll. */
  llena?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className="card"
      id={`rci-${id}`}
      style={{
        scrollMarginTop: 64,
        ...(llena
          ? { display: 'flex', flexDirection: 'column' as const, minHeight: 0, flex: 1 }
          : null),
      }}
    >
      <div
        className="card-h"
        style={{ justifyContent: 'space-between', ...(llena ? { flexShrink: 0 } : null) }}
      >
        <h3
          className="card-t"
          style={{ color: 'var(--txt2)', display: 'flex', alignItems: 'center', gap: 7 }}
        >
          {icono ? (
            <img
              src={icono}
              alt=""
              loading="lazy"
              style={{ width: 22, height: 22, objectFit: 'contain' }}
            />
          ) : null}
          {ayuda ? <InfoPopover texto={ayuda}>{titulo}</InfoPopover> : titulo}
        </h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
          {nota ? <span className="card-s">{nota}</span> : null}
          {extra}
        </div>
      </div>
      <div
        style={{
          padding: 8,
          ...(llena
            ? {
                flex: 1,
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column' as const,
                overflow: 'hidden',
              }
            : null),
        }}
      >
        {children}
      </div>
    </section>
  );
}

/** Aviso de la extracción (piso sin montante conectado, ramal flotante…) o de huérfanos del
 *  merge: texto ámbar, nunca bloquea. Vive en la FILA de chips (Guía/pisos) como chip ámbar.
 *  Ej: <AvisosRci avisos={['P2: Tiene trazos rci pero ningún montante conectado…']} />. */
export function AvisosRci({ avisos }: { avisos: string[] }) {
  if (!avisos.length) return null;
  return (
    <ul
      style={{
        margin: 0,
        padding: 0,
        listStyle: 'none',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 6,
      }}
    >
      {avisos.map((a, i) => (
        <li
          key={i}
          title={a}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '3px 10px',
            border: '1px solid rgba(224,164,0,0.55)',
            borderRadius: 'var(--r, 6px)',
            background: 'rgba(224,164,0,0.12)',
            fontSize: 12,
            color: 'var(--txt)',
          }}
        >
          <span style={{ color: '#E0A400', fontWeight: 700 }}>⚠</span>
          {a}
        </li>
      ))}
    </ul>
  );
}
