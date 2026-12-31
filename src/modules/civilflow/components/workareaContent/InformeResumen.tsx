/** Resumen del proyecto en Informes: datos generales compactos y verificaciones por red.
 *  Solo se listan redes con incidencias; cada chip abre su detalle. Ej: RCI con 6 fallos
 *  muestra «CONTRA INCENDIO · 6» en rojo y un chip ámbar para una red pendiente. */
export interface RedIncidencias {
  red: string;
  estado: string;
  fallos: string[];
}

/** Filas generales del resumen (se excluyen las de red y los chips de normativa/niveles). */
const GENERAL = new Set(['PROYECTO', 'DIRECCIÓN', 'USO', 'REDES/EQUIPOS', 'NIVELES', 'NORMATIVA']);

/** Claves de GENERAL que no se muestran como chip (normativa va en cada incidencia; niveles, a pedido). */
const OCULTAS = new Set(['NORMATIVA', 'NIVELES']);

/** Color del estado por el texto del chip (✗ rojo, ◌/revisar ámbar, ✓ verde). */
export const colorEstado = (estado: string): string =>
  estado.includes('✗')
    ? 'var(--err)'
    : estado.includes('✓')
      ? 'var(--ok)'
      : estado.includes('◌') || /pendiente|revisar/i.test(estado)
        ? 'var(--warn)'
        : 'var(--txt2)';

/** Separa las filas generales de las de red con incidencias (las OK no se muestran). */
export function dividirItems(items: [string, string, string[]?][]): {
  generales: [string, string][];
  redes: RedIncidencias[];
} {
  const generales: [string, string][] = [];
  const redes: RedIncidencias[] = [];
  for (const [k, v, fallos] of items) {
    if (GENERAL.has(k)) {
      if (!OCULTAS.has(k)) generales.push([k, v]);
      continue;
    }
    const conIncidencia = (fallos && fallos.length > 0) || !v.includes('✓');
    if (conIncidencia) redes.push({ red: k, estado: v, fallos: fallos ?? [] });
  }
  return { generales, redes };
}

export function InformeResumen({
  items,
  onVer,
}: {
  items: [string, string, string[]?][];
  onVer: (r: RedIncidencias) => void;
}) {
  const { generales, redes } = dividirItems(items);
  const nFallos = redes.reduce((s, r) => s + r.fallos.length, 0);
  return (
    <section className="card">
      <div className="card-h">
        <h2 className="card-t">
          <img
            src="/Informes.webp"
            alt=""
            width={22}
            height={22}
            style={{ width: 22, height: 22, verticalAlign: 'middle', marginRight: 4 }}
            loading="lazy"
          />
          Resumen del proyecto
        </h2>
      </div>
      <div className="card-b" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr',
            gap: 6,
          }}
        >
          {generales.map(([k, v]) => (
            <span
              key={k}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                maxWidth: '100%',
                padding: '3px 10px',
                borderRadius: 6,
                background: 'var(--bg)',
                border: '1px solid var(--line)',
                fontSize: 12.5,
              }}
            >
              <span
                style={{
                  fontSize: 10.5,
                  color: 'var(--txt3)',
                  textTransform: 'uppercase',
                  fontWeight: 700,
                  letterSpacing: 0.3,
                  flexShrink: 0,
                }}
              >
                {k}
              </span>
              <span style={{ color: 'var(--txt)', overflowWrap: 'anywhere' }}>{v}</span>
            </span>
          ))}
        </div>
        <div>
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--txt2)',
              marginBottom: 6,
            }}
          >
            Verificaciones
          </div>
          {redes.length ? (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {redes.map((r) => (
                  <button
                    key={r.red}
                    type="button"
                    onClick={() => onVer(r)}
                    aria-label={`Ver el detalle de ${r.red}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '2px 10px',
                      borderRadius: 6,
                      border: `1px solid ${colorEstado(r.estado)}`,
                      background: 'transparent',
                      color: 'var(--txt)',
                      cursor: 'pointer',
                      fontSize: 12,
                      fontWeight: 600,
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: 4,
                        background: colorEstado(r.estado),
                      }}
                    />
                    {r.red}
                    <span style={{ color: 'var(--txt3)', fontWeight: 400 }}>
                      · {r.fallos.length || 'pend.'}
                    </span>
                  </button>
                ))}
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--txt2)' }}>
                {nFallos} incidencia(s) registrada(s) en {redes.length} red(es) · pulsa un chip para
                el detalle y su norma.
              </p>
            </>
          ) : (
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ok)' }}>
              ✓ Todas las verificaciones superadas
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
