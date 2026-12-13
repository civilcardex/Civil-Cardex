/** Muestra qué ramales están unidos a cada bajante. Ej: al ordenar las filas, los enlaces siguen junto a la bajante
 * correspondiente. */
export function DownpipeRamalLinks({ ramales }: { ramales: string[] }) {
  const unicos = Array.from(new Set(ramales));
  return (
    <td
      className="c"
      style={{
        fontSize: 11,
        color: 'var(--txt2)',
        fontFamily: 'var(--mono)',
        padding: '1px 1px',
      }}
    >
      {/* Mismo estilo de chips que "Ramales asociados" de diseño de redes:
            borde y texto con el color de la red san. */}
      {unicos.length === 0 ? (
        <span style={{ fontSize: 11, color: 'var(--txt3)' }}>—</span>
      ) : (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 2,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          {unicos.map((rid) => (
            <span
              key={rid}
              style={{
                fontSize: 10,
                padding: '3px 6px',
                border: '1px solid var(--san)',
                borderRadius: 3,
                color: 'var(--san)',
                fontFamily: 'var(--mono)',
                lineHeight: 1.3,
              }}
            >
              {rid}
            </span>
          ))}
        </div>
      )}
    </td>
  );
}
