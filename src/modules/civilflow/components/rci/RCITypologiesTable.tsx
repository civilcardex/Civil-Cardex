/** Bloque «Tipologías» de la pestaña Tipologías RCI (Red Contra Incendio): una fila por tipología
 *  con rango de pisos, representativo y chip del estado de su red (estado en el padre). Ej:
 *  <TablaTipologias grupos={tips.groups} rows={estado.pisos.rows} typ={R.edif.typ} onRep={setRep} />. */
import { type CSSProperties } from 'react';
import { ChipEstado, SecRci } from './RCIUI.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { TD, TH } from '../../styles/sharedTableStyles.ts';
import { rangoTipologia } from '../../utils/rci/RCIRowsModelExtras.ts';
import { colorTip } from './RCISvgSchemas.tsx';
import { CELDA12 } from './RCIEditableCell.tsx';
import { pisosFueraDeAlcance } from '../../lib/rci/storageZones.ts';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import type { PisoRow, TipCalc, Tipologia, ZonaAlmacenamientoRci } from '../../lib/rci/types.ts';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
/** Chip del estado de la red de una tipología (patrón .tchip del HTML). */
const TCHIP: CSSProperties = {
  fontSize: 11,
  fontFamily: 'var(--mono)',
  fontWeight: 700,
  color: '#fff',
  padding: '1px 8px',
  borderRadius: 8,
  whiteSpace: 'nowrap',
};
/** Chip del estado de la red: Calculada (verde) / Sin red (ámbar) / Incompleta (rojo) /
 *  Fuera del alcance (ámbar: un piso tiene una zona de arrume > 3,66 m). */
const CHIP: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  fontFamily: 'var(--mono)',
  padding: '1px 7px',
  borderRadius: 8,
  border: '1px solid var(--line)',
  whiteSpace: 'nowrap',
};
/** Ayuda de las columnas del resumen: de dónde sale cada cifra y cómo se ajusta (ped. usuario
 *  2026-12-03: solo tooltips, sin paneles). El rótulo abre el InfoPopover compartido (API nativa
 *  Popover: el globo va en la capa superior, así el contenedor con scroll no lo recorta). */
const AYUDA_COLUMNA: Record<string, string> = {
  Riesgo:
    'Riesgo y sistema del piso representante de la tipología: de ahí salen la densidad y el área de diseño (tabla base de NFPA 13). La altura de techo del piso base está en Pisos del edificio (columna H techo); por encima de 9,14 m aplica revisión técnica (techos altos). Sin riesgo declarado, las cifras son solo las del mínimo de norma.',
  'S × L (m)':
    'Separación entre rociadores (S) y entre ramales (L) del piso base, en metros. El cálculo usa la cobertura EFECTIVA de cada rociador: cada lado es máx(S o L, 2·Dmuro), porque el lado junto al muro cubre también la mitad del vano hasta el muro (Dmuro = distancia máxima a muro). Cuando difiere del par crudo, la celda muestra el par efectivo con «ef.».',
  'Densidad (gpm/ft²)':
    'Densidad de diseño del riesgo de la tipología (gpm/ft²; 1 gpm/ft² = 40,746 mm/min). Viene de la tabla base de NFPA 13 para ese riesgo.',
  'Área de diseño (m²)':
    'Área base del riesgo con sus ajustes: sistema seco × 1,3; respuesta rápida hasta −40 % (mínimo 768 ft²); techo inclinado × 1,3; espacios ocultos combustibles mínimo 3000 ft². Sin el dato que exige un ajuste, el área no se da por validada.',
  'Rociadores (n.º)':
    'Cuántos rociadores deben fluir dentro del área de diseño: se divide el área entre el área efectiva que cubre cada rociador (S_ef × L_ef) y el resultado se redondea hacia arriba. Cada lado efectivo vale el mayor entre la separación digitada y el doble de la distancia máxima al muro — S_ef = máx(S, 2·Dmuro), L_ef = máx(L, 2·Dmuro) — porque junto al muro el rociador también cubre hasta la pared. Sin S y L definidos no hay número requerido.',
  'Q teórico (gpm)':
    'Caudal teórico = densidad × área de diseño. El caudal hidráulico (el de la red calculada, con el equilibrio de nudos) suele ser mayor; la verificación exige que no sea menor.',
};
/** Chip "Red" de una tipología desde R.edif.typ: sin entrada → '—', ok → Calculada,
 *  pend → Sin red (la planta no tiene trazos), resto → Incompleta (cerró con errores).
 *  Los colores son los del ChipEstado (CUMPLE/REVISAR/NO CUMPLE) con palabra propia. */
function ChipRed({
  t,
  nombresPisos,
  fuera,
}: {
  t: TipCalc | undefined;
  nombresPisos: string;
  fuera: boolean;
}) {
  if (fuera)
    return (
      <ChipEstado
        st="REVISAR"
        label="Fuera del alcance"
        title="Una zona de almacenamiento de estos pisos supera 3,66 m de arrume: su dimensionamiento no es válido hasta corregir la ficha"
      />
    );
  if (!t) return <span style={{ ...CHIP, color: 'var(--txt3)' }}>—</span>;
  const st = t.ok ? 'CUMPLE' : t.pend ? 'REVISAR' : 'NO CUMPLE';
  /* Por qué «Sin red» / «Incompleta» (ped. usuario: pararse sobre el chip lo explica):
   * sin red = la planta del representativo no tiene trazos; incompleta = errores del cálculo. */
  const errsRed = (t.rd?.errs ?? []).filter((e) => !!e);
  const tituloRed = t.pend
    ? `${nombresPisos}: sin red todavía — la planta del piso representativo no tiene trazos RCI dibujados. Dibuje los ramales para calcular la tipología.`
    : t.ok
      ? undefined
      : errsRed.length
        ? `${nombresPisos}: red incompleta — ${errsRed.slice(0, 3).join(' · ')}${errsRed.length > 3 ? ` … (+${errsRed.length - 3} más)` : ''}`
        : `${nombresPisos}: red incompleta — la red cerró con errores; revise los avisos de Hidráulica del piso representativo.`;
  return (
    <ChipEstado
      st={st}
      label={t.ok ? 'Calculada' : t.pend ? 'Sin red' : 'Incompleta'}
      /* Sin el planId interno (ped. usuario): los NOMBRES de los pisos de la tipología. */
      title={tituloRed}
    />
  );
}
/* El botón «Abrir su red» del HTML se omite: requiere cambiar el piso activo en RciDesign y
 * este componente solo recibe { ctx } (sin setter de piso); si el shell pasa un
 * onAbrirRed(gid) algún día, va aquí. */
/** Bloque «Tipologías»: una fila por tipología con rango de pisos, representativo, planta y el
 *  chip de su red. Ej: <TablaTipologias grupos={tips.groups} ... /> pinta una fila por tipología. */
function TablaTipologias({
  grupos,
  rows,
  typ,
  onRep,
  zonas,
}: {
  grupos: Tipologia[];
  rows: PisoRow[];
  typ: Record<string, TipCalc>;
  /** Fija el piso representativo de una tipología (el rep select del HTML). */
  onRep: (tipId: string, nombre: string) => void;
  /** Fichas de almacenamiento del proyecto: marcan «Fuera del alcance» los pisos con arrume > 3,66 m. */
  zonas?: ZonaAlmacenamientoRci[];
}) {
  /* La altura de techo vive en Pisos del edificio (columna H techo); aquí se resume por tipología. */
  const COLS_T = [
    'Tipología',
    'Pisos',
    'Riesgo',
    'S × L (m)',
    'Densidad (gpm/ft²)',
    'Área de diseño (m²)',
    'Rociadores (n.º)',
    'Q teórico (gpm)',
    'Representativo',
    'NPT rep. (m)',
    'Red',
    '',
  ];
  const pisosFuera = zonas ? pisosFueraDeAlcance(rows, zonas) : [];
  return (
    <SecRci id="tipos" titulo="Resumen de tipologías" icono="/iconos/tipologias.webp">
      <TableScroll label="Tabla de tipologías">
        <table
          className="tbl"
          style={{
            fontSize: 11,
            borderCollapse: 'collapse',
          }}
        >
          <caption className="visually-hidden">Tipologías: redes por calcular</caption>
          <thead>
            <tr>
              {COLS_T.map((l) => (
                <th key={l} scope="col" style={{ ...TH, fontSize: 12, textAlign: 'center' }}>
                  {AYUDA_COLUMNA[l] ? <InfoPopover texto={AYUDA_COLUMNA[l]}>{l}</InfoPopover> : l}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => {
              const rep = rows[g.rep];
              const o = g.roc;
              const t = typ[g.id];
              const nptRep = rows[g.rep] ? Number(rows[g.rep].npt) : null;
              // Cobertura EFECTIVA (máx(S o L, 2·Dmuro)): es la que usan Nreq y Q1. Solo se
              // añade cuando difiere del par crudo, para no ensuciar la celda normal.
              const sTxt = `${fmtEs(Number(o.S))} × ${fmtEs(Number(o.L))}`;
              const efTxt =
                o.Sef !== o.S || o.Lef !== o.L
                  ? ` (ef. ${fmtEs(Number(o.Sef))} × ${fmtEs(Number(o.Lef))})`
                  : '';
              return (
                <tr key={g.id}>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    <span style={{ ...TCHIP, background: colorTip(g.id) }}>
                      {g.tipo || g.id}
                      {g.variante ? ' *' : ''}
                    </span>
                  </td>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    {rangoTipologia(g, rows)}
                  </td>
                  <td
                    className="c"
                    style={{ ...TD, fontSize: 13, textAlign: 'center' }}
                    title="Criterios de los pisos en Auto de esta tipología"
                  >
                    {rep ? `${rep.riesgo} · ${rep.sistema}` : '—'}
                  </td>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    {Number(o.S) ? sTxt + efTxt : '—'}
                  </td>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    {o.hz.d ? fmtEs(o.hz.d) : '—'}
                  </td>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    {o.Adis ? fmtEs(o.Adis * 0.092903) : '—'}
                  </td>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    {o.Nreq || '—'}
                  </td>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    {o.Qteo ? fmtEs(o.Qteo, 0) : '—'}
                  </td>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    {g.tipo ? (
                      /* En un «Nivel tipo» el ★ es el primero que lo definió: no se cambia
                         aquí. Las variantes muestran el piso que gobierna su propia red. */
                      <span
                        style={{ ...TD, fontSize: 12, textAlign: 'center' }}
                        title={
                          g.variante
                            ? 'Variante: criterios distintos al ★ del tipo'
                            : '★ del tipo: primero que lo definió'
                        }
                      >
                        {rep?.nombre || '—'}
                        {g.variante ? ' (variante)' : ' ★'}
                      </span>
                    ) : (
                      <select
                        value={rep ? String(rep.nombre || '') : ''}
                        onChange={(e) => onRep(g.id, e.target.value)}
                        aria-label={`Representativo de ${g.id}`}
                        style={{ ...CELDA12, width: 120, textAlign: 'center' }}
                      >
                        {g.pisos.toReversed().map((i) => (
                          <option key={i} value={String(rows[i].nombre || '')}>
                            {rows[i].nombre || '(sin nombre)'}
                            {i === g.highest ? ' (más alto)' : ''}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    {fmtEs(nptRep)}
                  </td>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    <ChipRed
                      t={t}
                      fuera={g.pisos.some((i) =>
                        pisosFuera.includes(rows[i].nombre || `Piso ${i + 1}`),
                      )}
                      nombresPisos={g.pisos
                        .toReversed()
                        .map((i) => rows[i].nombre || '(sin nombre)')
                        .join(' + ')}
                    />
                  </td>
                  <td className="c" style={{ ...TD, fontSize: 13 }}>
                    {g.enEntradas ? (
                      <span
                        title="Los criterios de Entradas coinciden con esta tipología: el cálculo actual corresponde a ella"
                        style={{ color: 'var(--succ, #5DBB83)', fontWeight: 700, fontSize: 11 }}
                      >
                        En cálculo
                      </span>
                    ) : (
                      <span style={{ color: 'var(--txt3)', fontSize: 11 }}>—</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {grupos.length === 0 && (
              <tr>
                <td
                  colSpan={COLS_T.length}
                  style={{ ...TD, fontSize: 13, color: 'var(--txt3)', textAlign: 'center' }}
                >
                  Sin tipologías todavía.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableScroll>
      <p style={{ margin: '6px 0 0', fontSize: 11, color: 'var(--txt3)' }}>
        ★ Representativo: en un «Nivel tipo» es el primero que lo definió; en Auto, por defecto el
        piso más alto (recibe menos presión). * Variante: criterios distintos al ★ del tipo.
      </p>
    </SecRci>
  );
}
export { TablaTipologias };
