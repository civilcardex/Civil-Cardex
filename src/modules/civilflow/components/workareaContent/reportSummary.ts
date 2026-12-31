/** Filas del resumen del Informe (proyecto, normativa, niveles y estado por red): arma los ítems
 *  que consumen la tarjeta Resumen y el modal de incidencias, incluidos los chips de fallo.
 *  Ej: con ll (Lluvias) activa y 0 filas → ['AGUAS LLUVIAS', '◌ Sin calcular', []]. */
import { pisoLbl } from '../../constants';
import type { GateNormativo } from '../../lib/normative/reportGate.ts';
import type { MemoriaTable } from '../../utils/exportReportFinal.ts';
import { etiq, fallosDeTabla } from './reportTables/index.ts';
import { filaResumenSan } from './sanReportTables.ts';

/** Tramo/elemento con identificación y piso para los chips de fallo. */
interface ElementoResumen {
  id: unknown;
  piso?: number;
}

/** Datos calculados por red que alimentan las filas del resumen del Informe. */
export interface ResumenInforme {
  proy: { nombre: string; dir: string; uso: string };
  redesActivas: { lbl: string }[];
  normGate: GateNormativo;
  pisos: { n: number }[];
  hasSan: boolean;
  hasLl: boolean;
  hasAf: boolean;
  hasAc: boolean;
  hasGas: boolean;
  hasEp: boolean;
  hasBom: boolean;
  hasRci: boolean;
  conDatosSanLength: number;
  fallosSanLabs: string[];
  conDatosLlLength: number;
  bajantesLl: readonly unknown[];
  canalesLl: readonly unknown[] | null | undefined;
  fallosLl: readonly ElementoResumen[];
  fallosBajLl: readonly { id: unknown; bajante: string }[];
  pisoDeBajLl: ReadonlyMap<string, number>;
  fallosCanalLl: string[];
  fallosCanalSinVerificar: string[];
  fallosBajSinVerificar: string[];
  llBajTable: MemoriaTable | null;
  tramosAfJ: readonly ElementoResumen[];
  fallosAf: readonly ElementoResumen[];
  sinVerificarAf: readonly ElementoResumen[];
  acometidaOk: boolean;
  okAF: boolean;
  tramosAcJ: readonly ElementoResumen[];
  fallosAc: readonly ElementoResumen[];
  sinVerificarAc: readonly ElementoResumen[];
  okAC: boolean;
  gasRowsCalc: readonly unknown[] | null;
  fallosGas: readonly ElementoResumen[];
  alertasEp: string[] | null;
  /** Avisos completos del chip EPC (errores + advertencias + recomendaciones); si falta, se
   *  usa `alertasEp`. Solo alimenta el detalle del chip, no el candado de descarga. */
  avisosEp?: string[] | null;
  alertasBomba: string[] | null;
  avisoRci: string | null;
  rciInf: { fallos: string[] } | null;
}

/** Construye las filas `[clave, valor, fallos?]` del resumen: primero los datos generales del
 *  proyecto y luego una fila por red activa. Ej: san con fallos → ['SANITARIA', '✗ Revisar', [...]].
 */
export function construirItemsResumen(args: ResumenInforme): [string, string, string[]?][] {
  const {
    proy,
    redesActivas,
    pisos,
    hasSan,
    hasLl,
    hasAf,
    hasAc,
    hasGas,
    hasEp,
    hasBom,
    hasRci,
    conDatosSanLength,
    fallosSanLabs,
    conDatosLlLength,
    bajantesLl,
    canalesLl,
    fallosLl,
    fallosBajLl,
    pisoDeBajLl,
    fallosCanalLl,
    fallosCanalSinVerificar,
    fallosBajSinVerificar,
    llBajTable,
    tramosAfJ,
    fallosAf,
    sinVerificarAf,
    acometidaOk,
    okAF,
    tramosAcJ,
    fallosAc,
    sinVerificarAc,
    okAC,
    gasRowsCalc,
    fallosGas,
    alertasEp,
    avisosEp,
    alertasBomba,
    avisoRci,
    rciInf,
  } = args;
  const rows: [string, string, string[]?][] = [
    ['PROYECTO', proy.nombre],
    ['DIRECCIÓN', proy.dir || '—'],
    ['USO', proy.uso],
    ['REDES/EQUIPOS', redesActivas.map((r) => r.lbl).join(' · ')],
    [
      'NIVELES',
      pisos
        .toSorted((a, b) => a.n - b.n)
        .map((p) => pisoLbl(p.n))
        .join(' · '),
    ],
  ];
  const labs = (fs: readonly ElementoResumen[]) => fs.map((t) => etiq(t.id, t.piso));
  const fallosLlLabs2 = [
    ...fallosLl.map((t) => etiq(t.id, t.piso)),
    ...fallosBajLl.map((b) => etiq(b.bajante || b.id, pisoDeBajLl.get(String(b.bajante || b.id)))),
    ...fallosCanalLl,
    ...fallosDeTabla(llBajTable),
    ...fallosCanalSinVerificar,
    ...fallosBajSinVerificar,
  ];
  const estadoLl = fallosLlLabs2.length
    ? '✗ Revisar'
    : conDatosLlLength === 0 && bajantesLl.length === 0 && (canalesLl?.length ?? 0) === 0
      ? '◌ Sin calcular'
      : '✓ OK';
  const fallosDe = (ok: boolean, labs2: string[]): string[] => (ok ? [] : labs2);
  if (hasSan) rows.push(filaResumenSan({ fallosSanLabs, hayConDatos: conDatosSanLength > 0 }));
  if (hasLl) rows.push(['AGUAS LLUVIAS', estadoLl, estadoLl === '✗ Revisar' ? fallosLlLabs2 : []]);
  const sinVerificarLabs = (ts: typeof tramosAfJ) =>
    ts.map((t) => `${etiq(t.id, t.piso)} (sin verificar)`);
  const fallosAfLabs = [
    ...labs(fallosAf),
    ...sinVerificarLabs(sinVerificarAf),
    ...(acometidaOk ? [] : ['ACOMETIDA']),
  ];
  if (hasAf)
    rows.push([
      'AGUA FRÍA',
      tramosAfJ.length === 0 ? '◌ Sin calcular' : okAF && acometidaOk ? '✓ OK' : '✗ Revisar',
      fallosDe(okAF && acometidaOk, fallosAfLabs),
    ]);
  const fallosAcLabs = [...labs(fallosAc), ...sinVerificarLabs(sinVerificarAc)];
  if (hasAc)
    rows.push([
      'AGUA CALIENTE',
      tramosAcJ.length === 0 ? '◌ Sin calcular' : okAC ? '✓ OK' : '✗ Revisar',
      fallosDe(okAC, fallosAcLabs),
    ]);
  if (hasGas)
    rows.push([
      'GAS',
      (gasRowsCalc ?? []).length === 0
        ? '◌ Sin calcular'
        : fallosGas.length === 0
          ? '✓ OK'
          : '✗ Revisar',
      fallosGas.map((r) => etiq(r.id, r.piso)),
    ]);
  if (hasEp) {
    const avisos = avisosEp ?? alertasEp ?? [];
    rows.push([
      'EQUIPO PRESIÓN',
      alertasEp === null
        ? '◌ Sin calcular'
        : alertasEp.length > 0
          ? '✗ Revisar'
          : avisos.length > 0
            ? '⚠ Revisar'
            : '✓ OK',
      alertasEp === null ? [] : avisos,
    ]);
  }
  if (hasBom)
    rows.push([
      'BOMBA AR',
      alertasBomba === null ? '◌ Sin calcular' : alertasBomba.length === 0 ? '✓ OK' : '✗ Revisar',
      alertasBomba ?? [],
    ]);
  if (hasRci)
    rows.push([
      'CONTRA INCENDIO',
      avisoRci
        ? avisoRci
        : rciInf === null
          ? '◌ Sin calcular'
          : rciInf.fallos.length === 0
            ? '✓ OK'
            : '✗ Revisar',
      rciInf?.fallos ?? [],
    ]);
  return rows;
}
