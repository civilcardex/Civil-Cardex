/** Piezas visuales de tablas RCI (Red Contra Incendio): edición por tabla, chips y tabla kv.
 *  Sin contexto: props y estado local de useEditarTabla. Ej: <KvTabla filas={kv} label="…" />. */
import React, { useState } from 'react';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import type { KvRci } from '../../utils/rci/RCIRowsModel.ts';
import TableScroll from '../shared/TableScroll.tsx';

/* ---------- Edición por tabla (cada tabla editable con su propio EDITAR/LISTO) ---------- */

/** Hook del modo edición de UNA tabla: cada tabla gatea sus inputs con su propio flag, sin
 *  depender del EDITAR global de la barra superior. Ej: la tabla de C por material de RCI
 *  (Red Contra Incendio) se edita sola: const [edit, toggle] = useEditarTabla(). */
export function useEditarTabla(): [boolean, () => void] {
  const [on, setOn] = useState(false);
  return [on, () => setOn((v) => !v)];
}

/** Botón EDITAR/LISTO de UNA tabla, arriba de ella: mismo lenguaje que EditButton pero con el
 *  acento de RCI (var(--rci)); cada call site lo coloca en su esquina. Ej: <div style={{
 *  marginLeft: 'auto' }}><EditTablaBtn on={edit} onToggle={toggle} /></div>. */
export function EditTablaBtn({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  // Mismo color que EditButton de las demás redes (ped. usuario): acento var(--acc), no el
  // rojo rci.
  const base: React.CSSProperties = {
    border: '1px solid var(--acc)',
    borderRadius: 3,
    padding: '2px 8px',
    fontSize: 10,
    fontWeight: 700,
    cursor: 'pointer',
  };
  return (
    <button
      type="button"
      title="Activa la edición de solo esta tabla"
      onClick={onToggle}
      style={
        on
          ? { ...base, background: 'var(--acc)', color: '#fff' }
          : { ...base, background: 'transparent', color: 'var(--acc)' }
      }
    >
      {on ? 'LISTO' : 'EDITAR'}
    </button>
  );
}

/** Definición de un tag: qué fija cada naturaleza de dato (title del chip). */
const TAGDEF_RCI: Record<string, string> = {
  Norma: 'Lo fija la norma: se cumple',
  Rango: 'La norma fija límites; usted elige dentro de ellos',
  Fabricante: 'Dato del equipo listado (catálogo o placa)',
  Proyecto: 'Dato del edificio, del sitio o del plano',
  Criterio: 'Decisión del diseñador: justifíquela en la memoria',
};

/** Chip de naturaleza del dato (Norma/Rango/Fabricante/Proyecto/Criterio, TAGDEF del HTML). */
export function TagRci({ tag, fontSize = 9 }: { tag?: string; fontSize?: number }) {
  if (!tag) return null;
  return (
    <span
      title={TAGDEF_RCI[tag]}
      style={{
        fontSize,
        fontWeight: 600,
        padding: '1px 6px',
        borderRadius: 4,
        whiteSpace: 'nowrap',
        justifySelf: 'start',
        background:
          tag === 'Norma'
            ? 'rgba(240,69,69,0.12)'
            : tag === 'Rango'
              ? 'rgba(224,164,0,0.14)'
              : tag === 'Fabricante'
                ? 'var(--bg3)'
                : tag === 'Criterio'
                  ? 'rgba(93,187,131,0.14)'
                  : 'var(--bg3)',
        color:
          tag === 'Norma'
            ? 'var(--err)'
            : tag === 'Rango'
              ? '#E0A400'
              : tag === 'Criterio'
                ? 'var(--succ)'
                : 'var(--txt3)',
        border: tag === 'Proyecto' ? '1px solid var(--line)' : undefined,
      }}
    >
      {tag}
    </span>
  );
}

/** Color de cada estado de verificación (los del repo: verde cumple, rojo no cumple). */
export const COLOR_ESTADO: Record<string, string> = {
  CUMPLE: 'var(--succ, #5DBB83)',
  'NO CUMPLE': 'var(--err, #F04545)',
  REVISAR: '#E0A400',
  PENDIENTE: 'var(--txt3)',
};

/** Chip del estado de una verificación. Ej: <ChipEstado st="CUMPLE" /> pinta CUMPLE en verde. */
export function ChipEstado({
  st,
  label,
  title,
}: {
  st: string;
  /** Texto mostrado (por defecto st) — para cuando el color y la palabra difieren. */
  label?: string;
  /** Tooltip opcional (p. ej. «Sin red: la planta no tiene trazos»). */
  title?: string;
}) {
  return (
    <span
      title={title}
      style={{
        fontSize: 11,
        fontWeight: 700,
        fontFamily: 'var(--mono)',
        padding: '1px 5px',
        borderRadius: 8,
        border: `1px solid ${COLOR_ESTADO[st] || 'var(--line)'}`,
        color: COLOR_ESTADO[st] || 'var(--txt2)',
        whiteSpace: 'nowrap',
      }}
    >
      {label ?? st}
    </span>
  );
}

/** Tabla de resultados etiqueta/valor/nota (kv). Ej: <KvTabla filas={kvSeleccion(...)} />.
 *  Con `unidad` la unidad sale en SU columna (Parámetro · Valor · Unidad · Referencia) y «—»
 *  cuando la fila no tiene unidad; sin ella queda inline tras el valor. */
export function KvTabla({
  filas,
  label,
  fontSize = 14,
  titulos = false,
  unidad = false,
  labels,
}: {
  filas: KvRci[];
  label: string;
  fontSize?: number;
  titulos?: boolean;
  unidad?: boolean;
  /** Etiquetas del encabezado (titulos). Ej: { l: 'Parámetro', v: 'Valor', u: 'Unidad', n: 'Referencia' }. */
  labels?: { l?: string; v?: string; u?: string; n?: string };
}) {
  const hdr = {
    l: labels?.l ?? 'Concepto',
    v: labels?.v ?? 'Valor',
    u: labels?.u ?? 'Unidad',
    n: labels?.n ?? 'Detalle',
  };
  const th = (t: string, ayuda: string): React.ReactElement => (
    <th
      scope="col"
      style={{
        fontSize: 12,
        padding: '3px 6px',
        textAlign: 'center',
        color: 'var(--txt3)',
        fontWeight: 600,
      }}
    >
      <InfoPopover texto={ayuda}>{t}</InfoPopover>
    </th>
  );
  return (
    <TableScroll label={label}>
      <table className="tbl" style={{ fontSize, width: '100%', borderCollapse: 'collapse' }}>
        {titulos ? (
          <thead>
            <tr>
              {th(
                hdr.l,
                'Criterio de la tipología activa calculado por NFPA 13 (2025): área, rociadores exigidos, rectángulo de fuego, caudales y duración',
              )}
              {th(
                hdr.v,
                'Resultado del cálculo para tu proyecto (unidades en su columna: ft², m, gpm, psi, min)',
              )}
              {unidad ? th(hdr.u, 'Unidad del valor; «—» si la fila no lleva unidad') : null}
              {th(
                hdr.n,
                'De dónde sale el valor: tabla de NFPA 13, datos de tu red dibujada o margen adoptado — gris = calculado, no editable',
              )}
            </tr>
          </thead>
        ) : null}
        <tbody>
          {filas.map((k) => (
            <tr key={k.l}>
              <td
                style={{
                  padding: '3px 6px',
                  borderBottom: '1px solid var(--line)',
                  color: 'var(--txt2)',
                  fontSize,
                  whiteSpace: 'nowrap',
                }}
              >
                {k.nota ? <InfoPopover texto={k.nota}>{k.l}</InfoPopover> : k.l}
              </td>
              <td
                style={{
                  padding: '3px 6px',
                  borderBottom: '1px solid var(--line)',
                  fontFamily: 'var(--mono)',
                  fontWeight: 600,
                  /* hl del HTML (.kv tr.hl td.v): el valor en rojo de incendio. */
                  color: k.hl ? 'var(--rci)' : 'var(--txt)',
                  textAlign: 'center',
                  whiteSpace: 'nowrap',
                }}
              >
                {k.v}
                {!unidad && k.u ? (
                  <span style={{ color: 'var(--txt3)', fontWeight: 400 }}> {k.u}</span>
                ) : null}
              </td>
              {unidad ? (
                <td
                  style={{
                    padding: '3px 6px',
                    borderBottom: '1px solid var(--line)',
                    color: 'var(--txt2)',
                    fontSize,
                    textAlign: 'center',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {k.u ?? '—'}
                </td>
              ) : null}
              <td
                style={{
                  padding: '3px 6px',
                  borderBottom: '1px solid var(--line)',
                  color: 'var(--txt3)',
                  fontSize: fontSize - 0.5,
                }}
              >
                {k.nota || ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}
