/** Curvas del perfil de presión: líneas por piso, reposo de la bomba auxiliar, holgura entre
 *  requerida y disponible, curvas estática/disponible/requerida y ajuste de la válvula reductora. */
import type { TemaRci } from './RCISvgSchemas';
import type { LayoutPerfilPresion, PisoPerfilPresion } from './pressureProfileLayout';

/** Curvas del perfil (ver cabecera): recibe layout, pisos y puntos ya calculados por el padre.
 *  Sin red válida (`hayRed` en falso) no se pintan requerida/disponible ni el reposo, pero la
 *  estática (Pst finita y positiva) sí se dibuja: es lo único visible sin red calculada. */
export function PressureCurves({
  c,
  layout,
  pf,
  hayRed,
  jockeyPts,
}: {
  c: TemaRci;
  layout: LayoutPerfilPresion;
  pf: PisoPerfilPresion[];
  hayRed: boolean;
  jockeyPts: { a: string[]; b: string[] } | null;
}) {
  const { Pc, x0, x1, X, Y } = layout;
  const linea = (campo: 'Pst' | 'disp' | 'Preq', col: string, dash?: boolean) => {
    const pts = pf
      .filter(
        (o) => Number.isFinite(o[campo] ?? NaN) && (campo !== 'Pst' || (o[campo] as number) > 0),
      )
      .map((o) => ({ z: o.zT, v: o[campo] as number }));
    if (!pts.length) return null;
    return (
      <g key={`ln${campo}`}>
        <polyline
          fill="none"
          style={{ stroke: col, strokeWidth: 2.5, ...(dash ? { strokeDasharray: '6 4' } : {}) }}
          points={pts.map((p) => `${X(p.v)},${Y(p.z)}`).join(' ')}
        />
        {pts.map((p, i) => (
          <circle key={i} cx={X(p.v)} cy={Y(p.z)} r={4} fill={col} />
        ))}
      </g>
    );
  };
  return (
    <>
      {pf.map((o) => (
        <line
          key={`cg${o.f.i}${o.f.nombre}`}
          x1={x0}
          y1={Y(o.zT)}
          x2={x1}
          y2={Y(o.zT)}
          style={{ stroke: c.line, strokeDasharray: '2 3' }}
        />
      ))}
      {hayRed && jockeyPts ? (
        <polygon
          points={jockeyPts.a.concat(jockeyPts.b).join(' ')}
          fill={c.line}
          fillOpacity={0.75}
          style={{ stroke: c.muted, strokeDasharray: '2 3' }}
        />
      ) : null}
      {pf
        .filter((o) => o.res && Number.isFinite(o.disp) && Number.isFinite(o.Preq ?? 0))
        .map((o) => {
          const y = Y(o.zT);
          const xa = X(o.Preq ?? 0),
            xb = X(o.disp ?? 0);
          return (
            <rect
              key={`hg${o.f.i}${o.f.nombre}`}
              x={Math.min(xa, xb)}
              y={y - 5}
              width={Math.abs(xb - xa)}
              height={10}
              rx={3}
              fill={o.okH ? c.okS : c.fireS}
              style={{ stroke: o.okH ? c.ok : c.fire }}
            />
          );
        })}
      {linea('Pst', c.warn, true)}
      {hayRed ? linea('disp', c.steel) : null}
      {hayRed ? linea('Preq', c.fire) : null}
      {pf
        .filter((o) => o.vrp)
        .map((o) => {
          const y = Y(o.zT) + 14;
          const xa = X(o.Pst ?? 0);
          const xb = o.vrpSet ? X(o.vrpSet) : X(Pc) - 40;
          /* Rótulo del VRP dentro del gráfico: arriba de la línea (nunca encima) y
           * buscando el lado con espacio: a la izquierda de la flecha si cabe sin
           * invadir la tabla de datos; si no, a la derecha. */
          const txt = o.vrpSet ? `VRP: piso a ≈ ${o.vrpSet} psi` : 'VRP (ajuste: falta la red)';
          const tw = txt.length * 5.5;
          let tAnchor: 'start' | 'end' = 'end';
          let tx = xb - 2;
          if (tx - tw < x0 + 4) {
            tAnchor = 'start';
            tx = xb + 12;
          }
          if (tAnchor === 'start' && tx + tw > x1 - 4) {
            tAnchor = 'end';
            tx = x1 - 4;
          }
          return (
            <g key={`vrp${o.f.i}${o.f.nombre}`}>
              <line
                x1={xa}
                y1={y}
                x2={xb + 6}
                y2={y}
                style={{ stroke: c.fire, strokeWidth: 1.5 }}
              />
              <path
                d={`M${xb + 8} ${y - 4}L${xb} ${y}L${xb + 8} ${y + 4}`}
                fill="none"
                style={{ stroke: c.fire, strokeWidth: 1.5 }}
              />
              {/* Halo del color del fondo (paint-order: stroke): la propia línea roja
               * pasaba por dentro de las letras del rótulo. */}
              <text
                x={tx}
                y={y - 7}
                textAnchor={tAnchor}
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  fill: c.fire,
                  paintOrder: 'stroke',
                  stroke: c.surf,
                  strokeWidth: 3.5,
                  strokeLinejoin: 'round',
                }}
              >
                {txt}
              </text>
            </g>
          );
        })}
    </>
  );
}
