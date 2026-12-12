/**
 * Armaje de datos de la isometría: junta los mapas que el dibujo necesita por piso y por
 * red sin tocar lienzo, cámara ni gestos. Es una función pura (sin React) para poder
 * probar los niveles y las profundidades sin montar la vista.
 * Ej: piso P2 con NPT (nivel de piso topográfico) de 2 m y red san (Sanitaria) a -0.70 m
 * bajo losa -> nivel en -2000 mm y ventilación (vent) heredando -0.70.
 */
import type { IsoBajante, IsoRamal } from './geometry.ts';

/** Datos de una red ya leídos por `readDrawingAll` (ramales y bajantes con su piso). */
export interface IsometryNetData {
  ramales: IsoRamal[];
  bajantes: IsoBajante[];
}

/** Lectura de dibujos de todos los pisos: datos por red más escala y origen por nivel. */
export interface IsometryReading {
  dataByNet: Record<string, IsometryNetData>;
  scaleMap: Record<number, number>;
  origenMap: Record<number, { x_px: number; y_px: number }>;
}

/** Lo único que el mapa de niveles necesita de cada piso: su número y su NPT (nivel de piso topográfico), en metros. */
export interface IsometryLevelInput {
  n: number;
  npt: number | string;
}

/** Lo único que el mapa de profundidades necesita de cada red: su código y su profundidad en metros bajo el NPT (nivel de piso topográfico). */
export interface IsometryDepthInput {
  id: string;
  prof?: number | null;
}

/** Entrada del armaje: la lectura de dibujos y las filas de pisos/profundidades del proyecto (toleran null/vacío). */
export interface IsometryDataMapsInput {
  result?: IsometryReading | null;
  pisos?: readonly IsometryLevelInput[] | null;
  profs?: readonly IsometryDepthInput[] | null;
}

/** Mapas listos para dibujar: datos por red tal cual se leyeron, altura (Z) en mm por nivel y profundidad en m por red. */
export interface IsometryDataMaps extends IsometryReading {
  nptMap: Record<number, number>;
  profByNet: Record<string, number>;
}

/**
 * Arma los mapas de niveles y profundidades de una sola vez.
 * Ej: pisos [{n:1, npt:2}, {n:0, npt:0}] -> nptMap {1: -2000, 0: 0} (el 0 SÍ es dato: el suelo).
 */
export function buildIsometryDataMaps(input: IsometryDataMapsInput): IsometryDataMaps {
  const { dataByNet = {}, scaleMap = {}, origenMap = {} } = input.result ?? {};
  const pisosArr = input.pisos || [];
  const defaultSpacingMm = 2700;
  const nptMap: Record<number, number> = {};
  // z+ se renderiza ABAJO en pantalla (project() con rotX=-45). Altura REAL por piso (orig.
  // usuario: cubierta y sótano quedaban con huecos invertidos/dobles): el NPT de cada piso
  // (el del generador: C=4 m, P2=2, P1=0, S1=-2) manda → z = -npt·1000 (NPT mayor = más
  // arriba; sótano con NPT negativo cae bajo el suelo). Fallback POR PISO: sin NPT (dato
  // viejo/import con NPT parcial) o proyecto entero sin NPTs → apilado índice de siempre
  // (pisos arriba, cubierta encima de todos, sótanos abajo) — antes un piso sin NPT colapsaba
  // a z=0 y se solapaba con P1.
  const nSobreSuelo = pisosArr.filter((p) => p.n >= 0 && p.n < 90).length;
  // NPT usable del piso: hay dato y es numérico (''/null/NaN = sin dato; 0 SÍ es dato —
  // el suelo). Number('') es 0, por eso el chequeo de vacío va antes.
  const nptNum = (p: { npt: number | string }) => {
    if (p.npt === '' || p.npt == null) return null;
    const n = Number(p.npt);
    return Number.isFinite(n) ? n : null;
  };
  // Sin NPT = ningún piso con dato usable; un 0 explícito cuenta como dato (antes
  // `!Number(0)` lo trataba como ausente y todo el proyecto caía al fallback -2700).
  const sinNpt = pisosArr.every((p) => nptNum(p) == null);
  for (const p of pisosArr) {
    const npt = sinNpt ? null : nptNum(p);
    if (npt != null) {
      nptMap[p.n] = -npt * 1000 || 0;
    } else if (p.n >= 0 && p.n < 90) {
      nptMap[p.n] = -p.n * defaultSpacingMm || 0;
    } else if (p.n === 99) {
      nptMap[p.n] = -(nSobreSuelo + 1) * defaultSpacingMm || 0;
    } else {
      nptMap[p.n] = Math.abs(p.n) * defaultSpacingMm;
    }
  }

  const profByNet: Record<string, number> = {};
  (input.profs || []).forEach((p) => {
    profByNet[p.id] = p.prof ?? 0;
  });
  // Ventilación comparte la profundidad de sanitaria (decisión usuario 2026-10-23):
  // sin fila propia caía a 0/NPT y se dibujaba a ras.
  if (profByNet.san != null) profByNet.vent = profByNet.san;

  return { dataByNet, scaleMap, origenMap, nptMap, profByNet };
}
