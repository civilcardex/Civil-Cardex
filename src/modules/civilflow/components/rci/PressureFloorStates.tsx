// Estado por piso del perfil de presiones RCI (Red Contra Incendio): etiquetas de
// holgura/VRP/reguladora/red bajo cada derivacion. Extraido de RCISvgProfile (etapa 3).
import type { TemaRci } from './RCISvgSchemas';
import type { PisoPerfilPresion } from './pressureProfileLayout';
import type { PisoOut } from '../../lib/rci/types';

export function PressureFloorStates({
  c,
  pf,
  gov,
  sx,
  Y,
}: {
  c: TemaRci;
  pf: PisoPerfilPresion[];
  gov: PisoOut | null | undefined;
  sx: number;
  Y: (z: number) => number;
}) {
  return (
    <>
      {pf.map((o) => {
        const y = Y(o.zT);
        const L: [string, string, number][] = [];
        if (o.res && !o.okH) L.push(['✗ Falta holgura', c.fire, 1]);
        if (o.vrpFalta)
          L.push(['✗ Falta VRP', c.fire, 1], ['marcada «No» en Tipologías', c.fire, 0]);
        else if (o.vrp) L.push(['⚠ Requiere VRP', c.fire, 1], ['en la derivación', c.fire, 0]);
        if (o.regFalta)
          L.push(
            ['✗ Falta válv. reguladora', c.fire, 1],
            ['marcada «No» en Tipologías', c.fire, 0],
          );
        else if (o.reg) L.push(['⚠ Válvula reguladora', c.warn, 1], ['en gabinete', c.warn, 0]);
        if (!o.res)
          L.push([
            o.f.sinRoc ? 'Sin rociadores' : o.vrp ? 'ajuste: falta la red' : 'Sin red',
            c.muted,
            0,
          ]);
        if (!L.length) L.push(['✓ OK', c.ok, 1]);
        if (o === gov) L.push(['gobierna la bomba', c.muted, 0]);
        const yy = y + 4 - (L.length - 1) * 6;
        return (
          <g key={`est${o.f.i}${o.f.nombre}`}>
            {L.map(([t, col, bo], k2) => (
              <text
                key={k2}
                x={sx}
                y={yy + k2 * 12}
                style={{
                  fontSize: 11,
                  fill: col,
                  ...(bo ? { fontWeight: 600 } : { fontSize: 10 }),
                }}
              >
                {t}
              </text>
            ))}
          </g>
        );
      })}
    </>
  );
}
