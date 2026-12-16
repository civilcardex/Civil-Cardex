/** Ejes y montante del perfil de presión: zona de exceso, divisiones, líneas de referencia
 *  (presión nominal y 100 psi) y esquema vertical del montante con la bomba en el eje. */
import type { CSSProperties } from 'react';
import type { TemaRci } from './RCISvgSchemas';
import type { LayoutPerfilPresion } from './pressureProfileLayout';

/** Ejes del perfil (ver cabecera): recibe el layout ya calculado por el padre y solo pinta. */
export function PressureAxes({
  c,
  layout,
  sp,
}: {
  c: TemaRci;
  layout: LayoutPerfilPresion;
  sp: boolean;
}) {
  const { Pc, mx, y1, y0, Y, ticks, ticksX, xPc, x100, zonaExceso, zh, yZTop, yCero } = layout;
  const T = (x: number, y: number, t: string, st: CSSProperties = {}) => (
    <text x={x} y={y} style={{ fontSize: 11, fill: c.muted, ...st }}>
      {t}
    </text>
  );
  return (
    <>
      {/* zonas y ejes */}
      <rect
        x={zonaExceso.x}
        y={zonaExceso.y}
        width={zonaExceso.width}
        height={zonaExceso.height}
        fill={c.fireS}
      />
      {ticksX.map((x, i) => (
        <g key={`tk${i}`}>
          <line x1={x} y1={y1} x2={x} y2={y0} style={{ stroke: c.line }} />
          {T(x, y0 + 14, String(Math.round(ticks[i])), { textAnchor: 'middle' })}
        </g>
      ))}
      <line x1={xPc} y1={y1} x2={xPc} y2={y0} style={{ stroke: c.fire, strokeWidth: 1.5 }} />
      {T(xPc + 4, y0 - 6, `${Pc} psi componentes`, { fill: c.fire, fontWeight: 600 })}
      {sp ? (
        <>
          <line
            x1={x100}
            y1={y1}
            x2={x100}
            y2={y0}
            style={{ stroke: c.warn, strokeDasharray: '5 4' }}
          />
          {T(x100 - 4, y0 - 6, '100 psi: válvula reguladora 1½"', {
            textAnchor: 'end',
            fill: c.warn,
          })}
        </>
      ) : null}
      {/* montante (esquema vertical) */}
      <line x1={mx} y1={yZTop} x2={mx} y2={yCero} style={{ stroke: c.steel, strokeWidth: 4 }} />
      {zh !== null ? (
        <line
          x1={mx}
          y1={Y(zh)}
          x2={mx}
          y2={yCero}
          style={{ stroke: c.fire, strokeWidth: 6, strokeOpacity: 0.55 }}
        />
      ) : null}
      <circle cx={mx} cy={yCero} r={10} fill={c.surf} style={{ stroke: c.ink, strokeWidth: 1.5 }} />
      <path d={`M${mx - 4} ${yCero - 5}L${mx + 5} ${yCero}L${mx - 4} ${yCero + 5}Z`} fill={c.ink} />
      /* «Bomba (eje)» a la IZQUIERDA del eje: antes estaba debajo (yCero+24) y se * encimaba con la
      válvula VCP y el rótulo de la derivación del piso más bajo. */
      {T(3, yCero + 24, 'Bomba (eje)', {
        textAnchor: 'start',
        fontSize: 10,
        fontWeight: 600,
        fill: c.ink,
      })}
    </>
  );
}
