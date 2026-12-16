/** Pastillas de la leyenda del perfil de presión: texto con su color y fondo según el tipo.
 *  Ej: «Holgura» en verde y «> 175 psi» en rojo. */
import type { TemaRci } from './RCISvgSchemas';

/** Leyenda del perfil (ver cabecera): recibe textos/colores y posiciones ya calculados por el padre. */
export function PressureLegend({
  c,
  leyendaDatos,
  posLeyenda,
}: {
  c: TemaRci;
  leyendaDatos: [string, string][];
  posLeyenda: { x: number; w: number }[];
}) {
  return (
    <>
      {leyendaDatos.map(([t, col], i) => {
        const { x: lx, w } = posLeyenda[i];
        return (
          <g key={`lg${t}`}>
            <rect
              x={lx}
              y={36}
              width={w}
              height={18}
              rx={9}
              fill={
                t === 'Holgura'
                  ? c.okS
                  : t.startsWith('>')
                    ? c.fireS
                    : t.startsWith('Reposo')
                      ? c.line
                      : c.surf
              }
              style={{ stroke: col }}
            />
            <text
              x={lx + w / 2}
              y={49}
              textAnchor="middle"
              style={{ fontSize: 10, fontWeight: 600, fill: col }}
            >
              {t}
            </text>
          </g>
        );
      })}
    </>
  );
}
