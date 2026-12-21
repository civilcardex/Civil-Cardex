// Datos por piso del perfil de presiones RCI (Red Contra Incendio): columnas Q/requerida/
// disponible/holgura/estatica con su fila por piso. Extraido de RCISvgProfile (etapa 3).
import { fmtNum } from './RCISvgSchemas';
import type { TemaRci } from './RCISvgSchemas';
import type { LayoutPerfilPresion, PisoPerfilPresion } from './pressureProfileLayout';
import type { PisoOut } from '../../lib/rci/types';

export function PressureFloorData({
  c,
  layout,
  pf,
  gov,
  Pc,
  y1,
  dx0,
  Y,
}: {
  c: TemaRci;
  layout: LayoutPerfilPresion;
  pf: PisoPerfilPresion[];
  gov: PisoOut | null | undefined;
  Pc: number;
  y1: number;
  dx0: number;
  Y: (z: number) => number;
}) {
  const n1 = (v: number | null | undefined) => fmtNum(v, 1);
  const cols = layout.columnasDatos;
  return (
    <>
      {cols.map(([h], i) => (
        <text
          key={`ch${h}`}
          x={layout.centrosColumnasDatos[i]}
          y={y1 - 2}
          textAnchor="middle"
          style={{ fontSize: 11, fontWeight: 600, fill: c.ink }}
        >
          {h}
        </text>
      ))}
      {pf.map((o) => {
        const y = Y(o.zT);
        return (
          <g key={`dp${o.f.i}${o.f.nombre}`}>
            <rect
              x={dx0}
              y={y - 9}
              width={layout.anchoTablaDatos}
              height={18}
              rx={3}
              fill={o === gov ? c.okS : c.surf}
              style={{ stroke: c.line }}
            />
            {cols.map(([, , k2], i) => {
              const v = o[k2];
              const col =
                k2 === 'holg' && v !== undefined
                  ? o.okH
                    ? c.ok
                    : c.fire
                  : k2 === 'Pst' && v !== undefined && v > Pc
                    ? c.fire
                    : c.ink;
              return (
                <text
                  key={k2}
                  x={layout.centrosColumnasDatos[i]}
                  y={y + 4}
                  textAnchor="middle"
                  style={{ fontSize: 11, fill: col }}
                >
                  {k2 === 'holg' && v !== undefined && v >= 0 ? `+${n1(v)}` : n1(v)}
                </text>
              );
            })}
          </g>
        );
      })}
    </>
  );
}
