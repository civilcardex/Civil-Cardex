/** Disposición del perfil de presiones (RCI, Red Contra Incendio): escalas, zonas y posiciones de
 *  ejes/niveles ya calculadas en píxeles del viewBox, para pintar etiquetas y curvas encima. */
import type { Edificio, PisoOut } from '../../lib/rci/types';
import { num } from '../../lib/rci/hydraulics';
import { niceStep } from './RCISvgTheme';

/** Piso del perfil con la cota del montante ya resuelta (la misma que filtra y ordena PerfilSvg). */
export type PisoPerfilPresion = PisoOut & { zT: number };

/** Coordenadas del perfil listas para pintar: transformación X/Y común, zonas, ejes y niveles. */
export interface LayoutPerfilPresion {
  Pc: number;
  W: number;
  mx: number;
  dx0: number;
  x0: number;
  x1: number;
  sx: number;
  H: number;
  y1: number;
  y0: number;
  /** Posición horizontal de una presión (psi) en el eje de la zona de presión. */
  X: (p: number) => number;
  /** Posición vertical de una cota (m) en el eje de alturas. */
  Y: (z: number) => number;
  ticks: number[];
  /** Posición horizontal de cada tick del eje, en el mismo orden que `ticks`. */
  ticksX: number[];
  /** Posición horizontal de la presión nominal de componentes (Pc). */
  xPc: number;
  /** Posición horizontal de las 100 psi de la válvula reguladora. */
  x100: number;
  zonaExceso: { x: number; y: number; width: number; height: number };
  cajasZona: {
    montante: { x: number; w: number };
    datos: { x: number; w: number };
    presion: { x: number; w: number };
    estado: { x: number; w: number };
  };
  /** Cota más alta con presión sobre Pc, si algún piso la supera. */
  zh: number | null;
  yZTop: number;
  yCero: number;
  /** Niveles por piso (mismo orden que el arreglo recibido): línea de NPT (Nivel de Piso Terminado) y derivación. */
  niveles: { yNpt: number; yT: number }[];
  columnasDatos: [string, string, 'Q' | 'Preq' | 'disp' | 'holg' | 'Pst'][];
  centrosColumnasDatos: number[];
  anchoTablaDatos: number;
}

/** Calcula dónde ubicar niveles y presiones en el perfil (escalas X/Y, zonas, ejes y niveles por
 *  piso en píxeles del viewBox). Ej: dos pisos de distinta altura conservan su separación al
 *  cambiar la escala; un solo piso usa la altura mínima del viewBox. */
export function calcularLayoutPerfilPresion(
  pf: PisoPerfilPresion[],
  E: Pick<Edificio, 'zB' | 'zBase' | 'Pc'>,
): LayoutPerfilPresion {
  const zb = E.zB;
  const Pc = E.Pc || 175;
  const W = 1000,
    mx = 82,
    dx0 = 205,
    x0 = 470,
    x1 = 860,
    sx = 868;
  const zmax = Math.max(...pf.map((o) => Math.max(o.zT, o.zS ?? -1e9))) + 2;
  const zmin = Math.min(0, E.zBase ?? 0) - 2.5;
  const H = Math.max(320, Math.min(580, 96 + (zmax - zmin) * 16));
  const y1 = 64,
    y0 = H - 40;
  const Y = (z: number) => y0 - ((y0 - y1) * (z - zmin)) / (zmax - zmin);
  const vals = pf
    .flatMap((o) => [o.Pst, o.disp, o.Preq])
    .filter((v): v is number => v !== undefined && v !== null && isFinite(v));
  const pmax = Math.max(Pc * 1.12, ...vals) * 1.04;
  const X = (p: number) => x0 + ((x1 - x0) * p) / pmax;
  const hi = pf.filter((o) => (o.Pst ?? 0) > Pc);
  const zh = hi.length ? Math.max(...hi.map((o) => o.zT)) : null;
  const paso = niceStep(pmax / 5);
  const ticks: number[] = [];
  for (let p = 0; p <= pmax; p += paso) ticks.push(p);
  const zTop = Math.max(...pf.map((o) => Math.max(o.zT, o.zS ?? -1e9)));
  const columnasDatos = [
    ['Q', 'gpm', 'Q'],
    ['Req.', 'psi', 'Preq'],
    ['Disp.', 'psi', 'disp'],
    ['Holg.', 'psi', 'holg'],
    ['Est.', 'psi', 'Pst'],
  ] as [string, string, 'Q' | 'Preq' | 'disp' | 'holg' | 'Pst'][];
  const cw = 50;
  return {
    Pc,
    W,
    mx,
    dx0,
    x0,
    x1,
    sx,
    H,
    y1,
    y0,
    X,
    Y,
    ticks,
    ticksX: ticks.map((p) => X(p)),
    xPc: X(Pc),
    x100: X(100),
    zonaExceso: { x: X(Pc), y: y1, width: x1 - X(Pc), height: y0 - y1 },
    cajasZona: {
      montante: { x: 4, w: 190 },
      datos: { x: dx0, w: 252 },
      presion: { x: x0, w: x1 - x0 },
      estado: { x: sx, w: 124 },
    },
    zh,
    yZTop: Y(zTop),
    yCero: Y(0),
    niveles: pf.map((o) => ({
      yNpt: Y((num(o.f.npt) ?? 0) - zb),
      yT: Y(o.zT),
    })),
    columnasDatos,
    centrosColumnasDatos: columnasDatos.map((_, i) => dx0 + 4 + i * cw + cw / 2),
    anchoTablaDatos: cw * 5 + 8,
  };
}

/** Posición y ancho de cada pastilla de la leyenda, en el orden de `textos`. Ej: una etiqueta
 *  larga («Reposo (jockey)») desplaza las siguientes sin solaparse. */
export function posicionesLeyenda(textos: string[], x0: number): { x: number; w: number }[] {
  return textos.map((t, i) => ({
    x: x0 + textos.slice(0, i).reduce((a, t2) => a + t2.length * 6.1 + 18 + 5, 0),
    w: t.length * 6.1 + 18,
  }));
}
