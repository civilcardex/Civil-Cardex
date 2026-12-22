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
import type { BombaResult, Edificio, Tips, Tipologia } from '../../lib/rci/types';

import { colorTip, fmtNum, temaRci, type TemaRci } from './RCISvgSchemas';
import { calcularLayoutPerfilPresion, posicionesLeyenda } from './pressureProfileLayout';
import { PressureAxes } from './PressureAxes';
import { PressureCurves } from './PressureCurves';
import { PressureLegend } from './PressureLegend';
import { PerfilTipCard, type PisoConZ, type TipPerfil } from './RCISvgProfileTip.tsx';
import { PressureFloorData } from './PressureFloorData.tsx';
import { PressureFloorStates } from './PressureFloorStates.tsx';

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
  const tarjetaTip = (
    <PerfilTipCard
      tip={tip}
      tipRef={tipRef}
      tipH={tipH}
      c={c}
      tipMap={tipMap}
      Pc={Pc}
      hasJ={hasJ}
      js={js}
      jp={jp}
    />
  );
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
            /* Ancho real disponible entre el montante y la tabla de datos. En vez de truncar
             * el nombre a ~6 caracteres, la letra se reduce (11 → 8,5 px) hasta que quepa
             * completo con su «· NPT x»; solo por debajo de 8,5 px se recorta el nombre. */
            const ANCHO_CHAR = 0.55;
            const anchoDispPiso = dx0 - 4 - xLblPiso;
            const fsMin = 8.5;
            const fsPiso = Math.min(
              11,
              Math.max(fsMin, anchoDispPiso / Math.max(1, lblPisoFull.length * ANCHO_CHAR)),
            );
            const cabeAFsMin = lblPisoFull.length * ANCHO_CHAR * fsMin <= anchoDispPiso;
            const nombreCorto = cabeAFsMin
              ? o.f.nombre
              : `${o.f.nombre.slice(
                  0,
                  Math.max(
                    1,
                    Math.floor(anchoDispPiso / (ANCHO_CHAR * fsMin)) - sufijoNpt.length - 1,
                  ),
                )}…`;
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
                    fontSize: fsPiso,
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
          <PressureFloorData
            c={c}
            layout={layout}
            pf={pf}
            gov={gov}
            Pc={Pc}
            y1={y1}
            dx0={dx0}
            Y={Y}
          />
          {/* curvas */}
          <PressureCurves c={c} layout={layout} pf={pf} hayRed={hayRed} jockeyPts={jockeyPts} />
          {/* estado por piso */}
          <PressureFloorStates c={c} pf={pf} gov={gov} sx={sx} Y={Y} />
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
