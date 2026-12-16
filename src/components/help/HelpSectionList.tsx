import React from 'react';
import { iconoDeGrupo, type GuiaGrupo, type GuiaItem } from './helpGuideTypes.tsx';
import { normalizar } from './helpSections.ts';

const KBD_STYLE: React.CSSProperties = {
  fontFamily: 'Geist, monospace',
  fontSize: 12,
  fontWeight: 700,
  background: 'var(--bg3)',
  border: '1px solid var(--line)',
  borderBottomWidth: 2,
  borderRadius: 4,
  padding: '0 5px',
  margin: '0 1px',
  whiteSpace: 'nowrap',
};

/** Envuelve atajos (`(S)`, `(Enter)`, `Ctrl+Z`) en chips <kbd> — el texto guía trae varios. */
function conKbd(texto: string): React.JSX.Element {
  const partes = texto.split(/(\((?:Enter|Escape|Supr|Delete|Tab|[A-Za-z])\)|Ctrl\+[A-Za-z])/g);
  if (partes.length === 1) return <>{texto}</>;
  return (
    <>
      {partes.map((p, i) =>
        /^(\((?:Enter|Escape|Supr|Delete|Tab|[A-Za-z])\)|Ctrl\+[A-Za-z])$/.test(p) ? (
          <kbd key={i} style={KBD_STYLE}>
            {p}
          </kbd>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** Fila nombre → descripción de un ítem de guía (compartida por acordeón y lista plana). En móvil (<520px) el nombre va sobre la desc. */
function FilaItem({ it, estrecho }: { it: GuiaItem; estrecho: boolean }): React.JSX.Element {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: estrecho ? '1fr' : 'minmax(130px, 40%) 1fr',
        gap: estrecho ? 2 : 10,
        alignItems: 'start',
        padding: '5px 6px',
        borderRadius: 6,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = 'rgba(255,255,255,.025)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent';
      }}
    >
      <span
        style={{
          fontSize: 13,
          fontWeight: 700,
          color: 'var(--txt)',
          fontFamily: 'var(--mono, monospace)',
          lineHeight: 1.4,
        }}
      >
        {conKbd(it.nombre)}
      </span>
      <span style={{ fontSize: 13, color: 'var(--txt2)', lineHeight: 1.55 }}>
        {conKbd(it.desc)}
        {it.atajos && it.atajos.length > 0 ? (
          <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
            {it.atajos.map((a) => (
              <kbd key={a} style={KBD_STYLE}>
                {a}
              </kbd>
            ))}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/** Props de la lista: el panel pasa los grupos ya visibles (filtrados por búsqueda), el estado de apertura y el toggle. */
interface HelpSectionListProps {
  /** Grupos visibles en orden, con su índice en la guía y los ítems que pasan el filtro. */
  visibles: Array<{ g: GuiaGrupo; idx: number; items: GuiaItem[] }>;
  /** Con búsqueda activa todo grupo visible sale expandido. */
  buscando: boolean;
  /** Estado de apertura por clave `guia:<título>` (lo guarda el panel). */
  open: Record<string, boolean>;
  /** Ventana <520px: la fila nombre/descripción se apila en una columna. */
  estrecho: boolean;
  /** Alterna un acordeón por su clave `guia:<título>`. */
  onToggle: (key: string) => void;
}

/** Lista de secciones de la guía: acordeones por grupo con título, o lista plana sin acordeón cuando el grupo no lo trae. */
export function HelpSectionList({
  visibles,
  buscando,
  open,
  estrecho,
  onToggle,
}: HelpSectionListProps): React.JSX.Element {
  return (
    <>
      {visibles.map(({ g, idx, items }) => {
        const key = `guia:${g.titulo}`;
        const isOpen = buscando || (open[key] ?? false);
        const panelId = `ayuda-${idx}-${
          normalizar(g.titulo)
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '') || 'grupo'
        }`;
        // Grupo SIN título → lista plana sin acordeón (isometría: sin «Redes/Aparatos/…»).
        if (!g.titulo) {
          return (
            <div
              key={`${key}:${idx}`}
              style={{
                border: '1px solid var(--line)',
                borderRadius: 'var(--r2, 8px)',
                background: 'var(--bg2)',
                padding: '6px 10px',
                marginBottom: 8,
                display: 'grid',
                gap: 4,
              }}
            >
              {items.map((it) => (
                <FilaItem key={it.nombre} it={it} estrecho={estrecho} />
              ))}
            </div>
          );
        }
        return (
          <div
            key={`${key}:${idx}`}
            style={{
              border: '1px solid var(--line)',
              borderLeft: `3px solid ${isOpen ? 'var(--acc2)' : 'var(--line)'}`,
              borderRadius: 'var(--r2, 8px)',
              background: 'var(--bg2)',
              overflow: 'hidden',
              marginBottom: 8,
              transition: 'border-color .15s',
            }}
          >
            <button
              type="button"
              onClick={() => onToggle(key)}
              aria-expanded={isOpen}
              aria-controls={panelId}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 14px',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span
                aria-hidden="true"
                className="material-symbols-outlined"
                style={{
                  fontSize: 18,
                  color: 'var(--acc2)',
                  transform: isOpen ? 'rotate(90deg)' : 'none',
                  transition: 'transform .15s',
                }}
              >
                chevron_right
              </span>
              <span
                aria-hidden="true"
                className="material-symbols-outlined"
                style={{ fontSize: 20, color: isOpen ? 'var(--acc2)' : 'var(--txt3)' }}
              >
                {iconoDeGrupo(g.titulo)}
              </span>
              <span
                style={{
                  flex: 1,
                  fontSize: 14,
                  fontWeight: 700,
                  color: 'var(--txt)',
                  fontFamily: 'var(--body, sans-serif)',
                }}
              >
                {g.titulo}
              </span>
            </button>
            {isOpen && (
              <div
                id={panelId}
                role="region"
                aria-label={g.titulo}
                style={{
                  padding: '4px 14px 12px',
                  borderTop: '1px solid var(--line)',
                  display: 'grid',
                  gap: 4,
                }}
              >
                {items.map((it) => (
                  <FilaItem key={it.nombre} it={it} estrecho={estrecho} />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
