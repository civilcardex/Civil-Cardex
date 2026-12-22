/** Detalle de incidencias de una red al pulsar su chip en el resumen de Informes: estado,
 *  valor, norma aplicable, recomendación y salto al dato correspondiente. Para RCI se listan
 *  las verificaciones COMPLETAS (incluye pendientes); para otras redes, los fallos conocidos.
 *  Ej: «Velocidad en succión» con su norma y botón «Ir al dato». */
import { ModalOverlay } from '../../../../components/shared/ModalShell.tsx';
import type { Verificacion } from '../../lib/rci/types.ts';
import { colorEstado, type RedIncidencias } from './InformeResumen.tsx';

const BTN: React.CSSProperties = {
  fontSize: 12,
  padding: '4px 10px',
  cursor: 'pointer',
  border: '1px solid var(--line)',
  borderRadius: 5,
  background: 'var(--bg2)',
  color: 'var(--txt)',
};
/** Botón de navegación de los modales de incidencias: contorno de acento y texto BLANCO en
 *  negrita (estilo único del «Ir al dato»). */
const BTN_NAV: React.CSSProperties = {
  marginTop: 14,
  fontSize: 13.5,
  fontWeight: 700,
  padding: '8px 18px',
  cursor: 'pointer',
  border: '1px solid var(--acc)',
  borderRadius: 6,
  background: 'transparent',
  color: '#fff',
};
/** Variante compacta del mismo estilo para el «Ir al dato» de cada incidencia. */
const BTN_DATO: React.CSSProperties = {
  ...BTN_NAV,
  marginTop: 8,
  fontSize: 12.5,
  padding: '5px 12px',
};

export function IncidenciasModal({
  detalle,
  incidenciasRci,
  cita,
  onIr,
  onClose,
}: {
  detalle: RedIncidencias;
  /** Verificaciones RCI completas (solo cuando la red es Contra incendio). */
  incidenciasRci?: Verificacion[];
  /** Marco legal del país (RCI): se muestra junto a cada norma. */
  cita?: string;
  /** Navega al dato/ajuste; sin `go`, a la sección de la red. */
  onIr: (go?: string[]) => void;
  onClose: () => void;
}) {
  const esRci = incidenciasRci !== undefined;
  const n = esRci ? incidenciasRci!.length : detalle.fallos.length;
  return (
    <ModalOverlay onClose={onClose}>
      <div
        style={{
          width: 'min(980px, calc(100dvw - 32px))',
          maxHeight: 'calc(100dvh - 64px)',
          overflowY: 'auto',
          background: 'var(--bg2)',
          border: '1px solid var(--line)',
          borderRadius: 8,
          padding: 18,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <h3 style={{ margin: 0, fontSize: 15 }}>Verificaciones · {detalle.red}</h3>
          <span style={{ fontSize: 11, color: 'var(--txt3)' }}>
            {cita ? `${cita} · ` : ''}
            {n} incidencia(s)
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle de incidencias"
            style={{ ...BTN, marginLeft: 'auto' }}
          >
            ✕
          </button>
        </div>
        {esRci ? (
          incidenciasRci!.map((v, i) => (
            <article
              key={`${v.lab}-${i}`}
              style={{
                border: '1px solid var(--line)',
                borderLeft: `3px solid ${colorEstado(v.st)}`,
                borderRadius: 6,
                padding: '8px 10px',
                marginBottom: 8,
              }}
            >
              <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <b style={{ fontSize: 13 }}>{v.lab}</b>
                <span style={{ fontSize: 11, color: colorEstado(v.st), fontWeight: 700 }}>
                  {v.st}
                </span>
              </div>
              {v.val ? (
                <div style={{ fontSize: 12.5, color: 'var(--txt2)' }}>Valor: {v.val}</div>
              ) : null}
              {v.nor ? (
                <div style={{ fontSize: 11.5, color: 'var(--txt3)' }}>Norma: {v.nor}</div>
              ) : null}
              {v.guide ? (
                <div style={{ fontSize: 12, color: 'var(--txt2)' }}>Recomendación: {v.guide}</div>
              ) : null}
              {v.go ? (
                <button
                  type="button"
                  onClick={() => {
                    onIr(v.go);
                    onClose();
                  }}
                  style={BTN_DATO}
                >
                  Ir al dato →
                </button>
              ) : null}
            </article>
          ))
        ) : (
          <>
            {detalle.fallos.length ? (
              detalle.fallos.map((f, i) => (
                <article
                  key={i}
                  style={{
                    border: '1px solid var(--line)',
                    borderLeft: '3px solid var(--warn)',
                    borderRadius: 6,
                    padding: '8px 10px',
                    marginBottom: 8,
                  }}
                >
                  <div
                    style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}
                  >
                    <b style={{ fontSize: 13 }}>{f}</b>
                    <span style={{ fontSize: 11, color: 'var(--warn)', fontWeight: 700 }}>
                      REVISAR
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--txt2)' }}>
                    Esta red aún no detalla norma y recomendación por incidencia; abre su sección
                    para corregirla.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onIr();
                      onClose();
                    }}
                    style={BTN_DATO}
                  >
                    Ir al dato →
                  </button>
                </article>
              ))
            ) : (
              <article
                style={{
                  border: '1px solid var(--line)',
                  borderLeft: '3px solid var(--warn)',
                  borderRadius: 6,
                  padding: '8px 10px',
                  marginBottom: 8,
                }}
              >
                <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}>
                  <b style={{ fontSize: 13 }}>Red pendiente de cálculo</b>
                  <span style={{ fontSize: 11, color: 'var(--warn)', fontWeight: 700 }}>
                    PENDIENTE
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--txt2)' }}>
                  Complete el diseño de la red para que el Informe pueda verificarla.
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onIr();
                    onClose();
                  }}
                  style={BTN_DATO}
                >
                  Ir al dato →
                </button>
              </article>
            )}
          </>
        )}
      </div>
    </ModalOverlay>
  );
}
