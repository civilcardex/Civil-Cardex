/** Perfil de presiones del edificio (RCI, Red Contra Incendio): montante con VCP (Válvula de
 *  Control de Piso) y VRP (Válvula Reductora de Presión), curvas requerida/disponible/estática
 *  y estado por piso (datos ya calculados). Ej: <PerfilSvg edif={R.edif} bomba={R.bomba} tips={tips} />. */
/* Geometría portada LITERAL del HTML CIVILFLOW_RCI_v1.7.79 (mismos viewBox/px): perfilSVG.
 * Overlay del HTML (pfhit/pfTip): franja invisible por piso que al pasar el cursor muestra la
 * tarjeta con caudal, presiones, holgura, estática, jockey, residual 1½" (1½ pulgadas) y avisos
 * de VRP (Válvula Reductora de Presión) / válvula reguladora. Solo en pantalla (rep = memoria
 * impresa: sin franjas, como en el HTML). */
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import type { BombaResult, Edificio, PisoOut, Tips, Tipologia } from '../../lib/rci/types';

/** Piso con cota de derivación válida (zT ≠ null): el que dibuja fila y franja pfhit. */
type PisoConZ = PisoOut & { zT: number };

/** Estado del overlay: piso bajo el cursor + posición del cursor en viewport (fija el tarjeta). */
interface TipPerfil {
  o: PisoConZ;
  x: number;
  y: number;
}
import { colorTip, fmtNum, temaRci, type TemaRci } from './RCISvgSchemas';
import { calcularLayoutPerfilPresion, posicionesLeyenda } from './pressureProfileLayout';
import { PressureAxes } from './PressureAxes';
import { PressureCurves } from './PressureCurves';
import { PressureLegend } from './PressureLegend';

/** Perfil de presiones: montante, curvas y estado por piso (ver cabecera). `sp` dibuja la línea
 *  de 100 psi de la válvula reguladora 1½"; `rep` usa la paleta de la memoria impresa. Ej: con
 *  exigeSP y clase distinta de I se pasa `sp = true`. */
export function PerfilSvg({
  edif,
  bomba,
  tips,
  rep = false,
  sp = false,
}: {
  edif: Edificio;
  bomba?: Pick<BombaResult, 'JkStart' | 'JkStop'>;
  tips?: Tips | Tipologia[];
  rep?: boolean;
  sp?: boolean;
}) {
  const E = edif;
  /* Hook antes del early-return: el orden de hooks no puede depender de los datos. */
  const [tip, setTip] = useState<TipPerfil | null>(null);
  /* Alto real de la tarjeta: el recorte del viewport (altura − 280) la dejaba cortada abajo. */
  const tipRef = useRef<HTMLDivElement>(null);
  const [tipH, setTipH] = useState(0);
  useEffect(() => {
    setTipH(tipRef.current?.offsetHeight ?? 0);
  }, [tip]);
  if (!E) return null;
  const c: TemaRci = temaRci(rep);
  const pf = E.pf.filter((o): o is PisoConZ => o.zT !== null).sort((a, b) => a.zT - b.zT);
  if (!pf.length)
    return (
      <div style={{ padding: 26, textAlign: 'center', color: c.muted, border: 0, fontSize: 12.5 }}>
        Ingrese los NPT de los pisos.
      </div>
    );
  const gov = E.gov;
  const layout = calcularLayoutPerfilPresion(pf, E);
  const { Pc, W, mx, dx0, x0, sx, H, y1, Y, X } = layout;
  /* Fin de las líneas de la zona izquierda: justo antes de la tabla de datos. */
  const xFinIzq = dx0 - 9;
  const n1 = (v: number | null | undefined) => fmtNum(v, 1);
  const PSIM = 0.433 * 3.28084;
  const js = bomba?.JkStart,
    jp = bomba?.JkStop;
  const hasJ = typeof js === 'number' && isFinite(js) && typeof jp === 'number' && isFinite(jp);
  const grupos = Array.isArray(tips) ? tips : (tips?.groups ?? []);
  const tipMap = new Map(grupos.map((g) => [g.id, g]));
  const vv = (x: number, y: number, col: string, fill?: string) => (
    <path
      d={`M${x - 7} ${y - 5}L${x + 7} ${y + 5}V${y - 5}L${x - 7} ${y + 5}Z`}
      fill={fill || c.surf}
      style={{ stroke: col, strokeWidth: 1.3 }}
    />
  );
  // Sin ninguna red calculada (todo «Sin red»): requerida/disponible/reposo no se dibujan;
  // la estática positiva sí (PressureCurves la filtra).
  const hayRed = pf.some((o) => o.res && o.res.valid);
  const leyendaDatos = (
    [
      ['Requerida', c.fire],
      ['Holgura', c.ok],
      ['Disponible', c.steel],
      ['Estática', c.warn],
      ['Reposo (jockey)', c.muted],
      [`> ${Pc} psi`, c.fire],
    ] as [string, string][]
  ).filter(([t]) => hasJ || t !== 'Reposo (jockey)');
  const posLeyenda = posicionesLeyenda(
    leyendaDatos.map(([t]) => t),
    x0,
  );
  const box = (x: number, w: number, t: string, col: string) => (
    <g>
      <rect x={x} y={6} width={w} height={22} rx={4} fill={c.surf} style={{ stroke: col }} />
      <text
        x={x + w / 2}
        y={21}
        textAnchor="middle"
        style={{ fontSize: 11, fontWeight: 600, fill: col }}
      >
        {t}
      </text>
    </g>
  );
  const srt = pf.toSorted((a, b) => a.zT - b.zT);
  const jockeyPts = hasJ
    ? {
        a: srt.map((o) => `${X((js ?? 0) - PSIM * o.zT)},${Y(o.zT)}`),
        b: srt.toReversed().map((o) => `${X((jp ?? 0) - PSIM * o.zT)},${Y(o.zT)}`),
      }
    : null;
  /* Overlay pfhit del HTML: el cursor sobre la franja del piso enciende la tarjeta y sigue al
   * cursor; fuera de la franja (o fuera del SVG) se apaga. */
  const sobrePfhit = (e: ReactMouseEvent<SVGRectElement>, o: PisoConZ) => {
    e.stopPropagation();
    setTip({ o, x: e.clientX, y: e.clientY });
  };
  const fueraPfhit = (e: ReactMouseEvent<SVGSVGElement>) => {
    if (!(e.target as Element).closest?.('.pfhit')) setTip(null);
  };
  /* Tarjeta del HTML (pfTip): título del piso + derivación, tabla de presiones y avisos. Va
   * en portal a <body> (como el appendChild del HTML): dentro del sheet su `position: fixed`
   * quedaba contenida por un ancestro y salía muy abajo del cursor (ped. usuario). */
  const tarjetaTip = tip ? (
    <div
      ref={tipRef}
      className="pftip"
      style={{
        position: 'fixed',
        zIndex: 60,
        left:
          typeof window !== 'undefined'
            ? Math.max(10, Math.min(tip.x + 14, window.innerWidth - 350))
            : tip.x + 14,
        top:
          typeof window !== 'undefined'
            ? Math.max(10, Math.min(tip.y + 14, window.innerHeight - (tipH || 240) - 10))
            : tip.y + 14,
        background: c.surf,
        border: `1px solid ${c.lineStrong}`,
        borderTop: `3px solid ${c.steel}`,
        borderRadius: 8,
        boxShadow: '0 10px 28px rgba(0,0,0,.18)',
        padding: '8px 12px',
        fontSize: 12.5,
        color: c.ink,
        pointerEvents: 'none',
        maxWidth: 340,
      }}
    >
      <b>{tip.o.f.nombre}</b>{' '}
      <span style={{ color: c.muted }}>
        (
        {(tip.o.tId ? tipMap.get(tip.o.tId)?.tipo : undefined) ||
          tip.o.t?.g.tipo ||
          tip.o.tId ||
          '—'}
        ) — derivación a {fmtNum(tip.o.zT, 2)} m del eje de la bomba
      </span>
      <table style={{ borderCollapse: 'collapse', marginTop: 4 }}>
        <tbody>
          {(
            [
              ['Caudal del piso', n1(tip.o.Q), 'gpm', c.ink],
              ['Requerida en la derivación', n1(tip.o.Preq), 'psi', c.ink],
              ['Disponible', n1(tip.o.disp), 'psi', c.ink],
              [
                'Holgura',
                tip.o.holg !== undefined && tip.o.holg !== null
                  ? `${tip.o.holg >= 0 ? '+' : ''}${n1(tip.o.holg)}`
                  : '—',
                'psi',
                tip.o.holg !== undefined && tip.o.holg !== null
                  ? tip.o.okH
                    ? c.ok
                    : c.fire
                  : c.ink,
              ],
              [
                'Estática en la derivación',
                n1(tip.o.Pst),
                'psi',
                tip.o.Pst !== undefined && tip.o.Pst !== null && tip.o.Pst > Pc ? c.fire : c.ink,
              ],
              ...(hasJ
                ? [
                    [
                      'Reposo con la jockey',
                      `${n1((js ?? 0) - PSIM * tip.o.zT)} — ${n1((jp ?? 0) - PSIM * tip.o.zT)}`,
                      'psi',
                      c.ink,
                    ] as [string, string, string, string],
                  ]
                : []),
              ...(tip.o.res15 !== undefined && tip.o.res15 !== null
                ? [
                    [
                      'Residual salida 1½"',
                      n1(tip.o.res15),
                      'psi',
                      tip.o.res15 > 100 ? c.warn : c.ink,
                    ] as [string, string, string, string],
                  ]
                : []),
            ] as [string, string, string, string][]
          ).map(([k, v, u, col]) => (
            <tr key={k}>
              <td style={{ padding: '1px 8px 1px 0' }}>{k}</td>
              <td
                style={{
                  padding: '1px 0',
                  textAlign: 'right',
                  fontWeight: 600,
                  color: col,
                }}
              >
                {v} {u}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {tip.o.vrp ? (
        <div style={{ marginTop: 4, color: c.fire, fontWeight: 600 }}>
          VRP en la derivación
          {tip.o.vrpSet ? `, ajuste a ${fmtNum(tip.o.vrpSet, 0)} psi` : ''}
        </div>
      ) : null}
      {tip.o.reg ? (
        <div style={{ marginTop: 4, color: c.warn, fontWeight: 600 }}>
          Válvula reguladora en la salida 1½" del gabinete
        </div>
      ) : null}
    </div>
  ) : null;
  return (
    <>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Perfil de presiones: esquema del montante, datos por piso y presión en la derivación de cada piso"
        onMouseMove={fueraPfhit}
        onMouseLeave={() => setTip(null)}
        style={
          rep
            ? {
                maxWidth: 760,
                width: '100%',
                height: 'auto',
                display: 'block',
                margin: '0 auto',
                border: '1px solid #ccd3d9',
              }
            : // Encaja en la celda que le da el grid (alto del sheet, sin scroll): el viewBox
              // se escala con meet y queda entero dentro del área visible.
              {
                width: '100%',
                height: '100%',
                maxWidth: '100%',
                maxHeight: '100%',
                display: 'block',
              }
        }
      >
        <g style={{ fill: c.ink, font: `11px ${c.font}` }}>
          {/* títulos de bloques */}
          {box(
            layout.cajasZona.montante.x,
            layout.cajasZona.montante.w,
            'Montante y derivaciones',
            c.ink,
          )}
          {box(
            layout.cajasZona.datos.x,
            layout.cajasZona.datos.w,
            'Datos por piso (en la derivación)',
            c.ink,
          )}
          {box(
            layout.cajasZona.presion.x,
            layout.cajasZona.presion.w,
            'Presión en la derivación de cada piso (psi)',
            c.ink,
          )}
          {box(layout.cajasZona.estado.x, layout.cajasZona.estado.w, 'Estado', c.ink)}
          <PressureLegend c={c} leyendaDatos={leyendaDatos} posLeyenda={posLeyenda} />
          <PressureAxes c={c} layout={layout} sp={sp} />
          {/* un piso: línea de NPT, chip de tipología, derivación con VCP, VRP y gabinete */}
          {pf.map((o, i) => {
            const yN = layout.niveles[i].yNpt;
            const y = layout.niveles[i].yT;
            const tg = o.tId ? tipMap.get(o.tId) : undefined;
            const tc = tg ? colorTip(tg.id) : rep ? '#5A6875' : c.muted;
            /* Nombre de la tipología asignado por el usuario («nivel tipo» A, B…); sin él, el id
             * del motor (T1, TT1…). Ped. usuario: el chip debe decir el nombre, no el id. */
            const nombreTip = tg?.tipo || o.tId || '';
            const anchoChip = Math.max(22, nombreTip.length * 6 + 8);
            const zS = o.zS;
            /* Zona izquierda SIN ENCIMADOS (ped. usuario): el bloque del piso (chip + nombre
             * · NPT) va SIEMPRE por encima de las DOS líneas (NPT y derivación), y los rótulos
             * de la válvula (VCP/VRP) SIEMPRE por debajo de la derivación. Así da igual si la
             * derivación cae arriba o abajo del NPT: las dos bandas nunca se tocan. Antes,
             * con la derivación unos píxeles arriba del NPT, el nombre caía sobre la válvula.
             * El texto se trunca al ancho real conservando «· NPT x» completo en el title. */
            const yAltoLineas = Math.min(yN, y);
            const sufijoNpt = ` · NPT ${fmtNum(o.f.npt, 2)}`;
            const lblPisoFull = `${o.f.nombre}${sufijoNpt}`;
            /* +16 (no +8): el círculo de la bomba (r=10 en mx) llegaba hasta mx+10 y el
             * primer carácter del nombre del piso más bajo se montaba sobre él. */
            const xLblPiso = mx + 16;
            const maxCharsPiso = Math.max(6, Math.floor((dx0 - 4 - xLblPiso) / 5.5));
            const nombreCorto =
              o.f.nombre.length + sufijoNpt.length > maxCharsPiso
                ? `${o.f.nombre.slice(0, Math.max(1, maxCharsPiso - sufijoNpt.length - 1))}…`
                : o.f.nombre;
            const lblPiso = `${nombreCorto}${sufijoNpt}`;
            const yLblPiso = yAltoLineas - 9;
            /* Chip 35 px arriba: con 28 el borde inferior del chip tocaba las letras del
             * nombre (ped. usuario: «se siguen viendo solapadas las etiquetas de pisos»). */
            const yChip = yAltoLineas - 35;
            const yVcp = y + 16;
            const yVrpBox = y + 4;
            const yVrpTxt = y + 16;
            return (
              <g key={`pf${o.f.i}${o.f.nombre}`}>
                /* Línea de NPT (blanca) SOLO a la izquierda del montante: antes cruzaba * todo el
                bloque del piso y tapaba el nombre (ped. usuario: «las líneas * blancas tapan la
                etiqueta de los pisos»). La cota sigue marcada por la * derivación y por el propio
                texto «· NPT x». */
                <line
                  x1={4}
                  y1={yN}
                  x2={mx - 6}
                  y2={yN}
                  style={{ stroke: c.ink, strokeWidth: 2 }}
                />
                {nombreTip ? (
                  <>
                    <rect x={xLblPiso} y={yChip} width={anchoChip} height={13} rx={3} fill={tc} />
                    <text
                      x={xLblPiso + anchoChip / 2}
                      y={yChip + 10}
                      textAnchor="middle"
                      style={{ fontSize: 9, fontWeight: 700, fill: '#fff' }}
                    >
                      <title>{nombreTip}</title>
                      {nombreTip}
                    </text>
                  </>
                ) : null}
                <text
                  x={xLblPiso}
                  y={yLblPiso}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    fill: c.ink,
                    /* Halo del fondo: cualquier línea que pase por detrás queda tapada
                     * por las letras, no al revés. */
                    paintOrder: 'stroke',
                    stroke: c.surf,
                    strokeWidth: 3.5,
                    strokeLinejoin: 'round',
                  }}
                >
                  <title>{lblPisoFull}</title>
                  {lblPiso}
                </text>
                <line
                  x1={mx}
                  y1={y}
                  x2={xFinIzq}
                  y2={y}
                  style={{ stroke: c.steel, strokeWidth: 2 }}
                />
                <circle cx={mx} cy={y} r={3} fill={c.steel} />
                {vv(mx + 26, y, c.ink)}
                <text
                  x={mx + 26}
                  y={yVcp}
                  textAnchor="middle"
                  style={{ fontSize: 9.5, fill: c.muted }}
                >
                  VCP
                </text>
                {o.vrp ? (
                  <>
                    <rect
                      x={mx + 46}
                      y={yVrpBox}
                      width={30}
                      height={16}
                      rx={3}
                      fill={c.fireS}
                      style={{ stroke: c.fire }}
                    />
                    <text
                      x={mx + 61}
                      y={yVrpTxt}
                      textAnchor="middle"
                      style={{ fontSize: 9.5, fontWeight: 700, fill: c.fire }}
                    >
                      VRP
                    </text>
                  </>
                ) : null}
                <path
                  d={`M${xFinIzq - 6} ${y - 4}L${xFinIzq} ${y}L${xFinIzq - 6} ${y + 4}`}
                  fill="none"
                  style={{ stroke: c.steel }}
                />
                {zS !== null && o.f.salida && o.f.salida !== 'Ninguna' ? (
                  <>
                    <line
                      x1={mx}
                      y1={Y(zS)}
                      x2={mx - 22}
                      y2={Y(zS)}
                      style={{ stroke: c.steel, strokeWidth: 2 }}
                    />
                    <rect
                      x={mx - 50}
                      y={Y(zS) - 9}
                      width={26}
                      height={18}
                      rx={2}
                      fill={o.reg ? c.warnS : c.surf}
                      style={{ stroke: o.reg ? c.warn : c.ink }}
                    />
                    <text
                      x={mx - 37}
                      y={Y(zS) + 4}
                      textAnchor="middle"
                      style={{ fontSize: 9.5, fontWeight: 700, fill: o.reg ? c.warn : c.ink }}
                    >
                      {o.reg ? 'G·VR' : 'G'}
                    </text>
                  </>
                ) : null}
              </g>
            );
          })}
          {/* datos por piso (Q, requerida, disponible, holgura, estática) */}
          {(() => {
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
          })()}
          {/* curvas */}
          <PressureCurves c={c} layout={layout} pf={pf} hayRed={hayRed} jockeyPts={jockeyPts} />
          {/* estado por piso */}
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
          {/* Franjas pfhit del HTML (solo pantalla): encima de todo, invisibles, una por piso. */}
          {!rep
            ? pf.map((o, i) => (
                <rect
                  key={`hit${o.f.i}${o.f.nombre}`}
                  className="pfhit"
                  data-pfi={i}
                  x={dx0}
                  y={Y(o.zT) - 12}
                  width={W - dx0}
                  height={24}
                  fill="transparent"
                  onMouseMove={(e) => sobrePfhit(e, o)}
                  onMouseLeave={() => setTip(null)}
                />
              ))
            : null}
        </g>
      </svg>
      {typeof document !== 'undefined' && tarjetaTip
        ? createPortal(tarjetaTip, document.body)
        : null}
    </>
  );
}
