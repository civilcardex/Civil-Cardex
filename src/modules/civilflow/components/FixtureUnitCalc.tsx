/** Tabla de UD (Unidades de Desague, o sea cuánto drena cada aparato) de san (Sanitaria):
 *  cada fila es un ramal con su conteo de aparatos, UD parciales y el total que baja al
 *  dimensionamiento Hunter (método de probabilidad de uso simultáneo). Ej: RS1 con 1 inodoro -> 6 UD. */
import React, { useMemo } from 'react';
import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';
import TableScroll from './shared/TableScroll.tsx';
import { useStickyThead2Offset } from './shared/useStickyThead2Offset';
import EmptyRow from './shared/EmptyRow.tsx';
import { useTramos } from '../context/TramosContext.tsx';
import { useApparatus } from '../context/ApparatusContext.tsx';
import { usePlans } from '../context/PlansContext.tsx';
import { APARATOS_DEF, SAN_UC_IDS, pisoCorto } from '../constants';
import { buildSanConnectivity } from '../utils/sanitaryRows.ts';

import { tramoKeyPisoOf } from '../utils/keys.ts';
/** Todos los tramos que cuelgan de una clave (hijos, nietos…), recorridos uno por uno con
 *  una pila; la lista de visitados corta los ciclos cuando dos tramos comparten destino. */
function descendientesDe(fullChildrenMap: Record<string, string[]>, start: string): string[] {
  const visited = new Set<string>([start]);
  const stack = [...(fullChildrenMap[start] || [])];
  const out: string[] = [];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    out.push(cur);
    for (const child of fullChildrenMap[cur] || []) if (!visited.has(child)) stack.push(child);
  }
  return out;
}

function CalculoUD() {
  const tablaRef = useStickyThead2Offset();
  const { tramosSan } = useTramos();
  const { aps } = useApparatus();
  const { plans } = usePlans();

  const mergedBase = useMemo(() => {
    return SAN_UC_IDS.map((id) => {
      const fromAps = aps.find((p) => p.id === id);
      const def = APARATOS_DEF.find((x) => x.id === id);
      return {
        id,
        nombre: def?.nombre || id,
        /* Cero guardado válido (plan aparatos 2026-11-30): ?? en vez de ||. */
        ud: fromAps?.ud ?? def?.ud ?? 0,
        _disabled: (def?.ud || 0) === 0,
      };
    });
  }, [aps]);

  const { componentTotalMap, fullChildrenMap } = useMemo(() => {
    return buildSanConnectivity(tramosSan, plans, mergedBase);
  }, [plans, tramosSan, mergedBase]);

  // Orig. #12: la tabla incluye ramales y bajantes — primero los ramales del piso, después los
  // bajantes del piso.
  const displayTramos = useMemo(() => {
    return tramosSan
      .filter((t) => (t.tipo === 'ramal' && !t.esBajante) || t.esBajante)
      .sort((a, b) => {
        if ((a.piso || 0) !== (b.piso || 0)) return (a.piso || 0) - (b.piso || 0);
        if (a.esBajante !== b.esBajante) return a.esBajante ? 1 : -1;
        return 0;
      });
  }, [tramosSan]);

  const tramosCount = useMemo(
    () => displayTramos.filter((t) => !t.esBajante).length,
    [displayTramos],
  );

  // Índice clave→tramo: el desglose de abajo consulta O(1) en vez de tramosSan.find() por
  // descendiente (era O(n²·m), visible con tablas grandes).
  const tramosByKey = useMemo(() => {
    const m = new Map<string, (typeof tramosSan)[number]>();
    for (const x of tramosSan) m.set(tramoKeyPisoOf(x), x);
    return m;
  }, [tramosSan]);

  // Descendientes + desglose por aparato (tooltip diagnóstico) precalculados UNA vez por
  // render: cuánto es propio del tramo y qué tributarios hereda — expone el origen de
  // cualquier conteo de más. Las celdas solo consultan el memo.
  const detallePorTramo = useMemo(() => {
    const desc = new Map<string, string[]>();
    const detalle = new Map<string, Record<string, string>>();
    for (const t of displayTramos) {
      const tKey = tramoKeyPisoOf(t);
      const descendantKeys = descendientesDe(fullChildrenMap, tKey);
      desc.set(tKey, descendantKeys);
      const fila: Record<string, string> = {};
      for (const d of mergedBase) {
        const propia = t.fixtures[d.id] || 0;
        const partes = descendantKeys
          .map((ck) => {
            const ct = tramosByKey.get(ck);
            return ct && !ct.esBajante && (ct.tipo === 'ramal' || ct.tipo === 'tributario')
              ? { ct, v: ct.fixtures[d.id] || 0 }
              : null;
          })
          .filter((x): x is { ct: (typeof tramosSan)[number]; v: number } => !!x && x.v > 0);
        const heredada = partes.reduce((s, x) => s + x.v, 0);
        fila[d.id] = `Propia: ${propia}${
          partes.length
            ? ` · Heredada: ${heredada} (${partes.map((x) => `${x.ct.id}-${pisoCorto(x.ct.piso)}: ${x.v}`).join(', ')})`
            : ''
        }`;
      }
      detalle.set(tKey, fila);
    }
    return { desc, detalle };
  }, [displayTramos, fullChildrenMap, mergedBase, tramosByKey]);
  const bajantesCount = useMemo(
    () => displayTramos.filter((t) => t.esBajante).length,
    [displayTramos],
  );

  const totales = useMemo(() => {
    return mergedBase.map((d) => ({
      id: d.id,
      nombre: d.nombre,
      ud: d.ud,
      cant: tramosSan.reduce((s, t) => s + (t.fixtures[d.id] || 0), 0),
    }));
  }, [mergedBase, tramosSan]);

  const totalUD = useMemo(() => {
    return totales.reduce((s, d) => s + (d.cant || 0) * (d.ud || 0), 0);
  }, [totales]);

  return (
    <>
      <section className="card">
        <div className="card-h">
          <h3 className="card-t">
            <img
              src="/iconos_civilflow/diseno_redes/sanitaria/RS_Calculo_UC.webp"
              alt="Cálculo unidades de descarga"
              width={24}
              height={24}
              style={{ width: 24, height: 24, verticalAlign: 'middle', marginRight: 4 }}
              loading="lazy"
            />{' '}
            Cálculo de unidades de descarga
          </h3>
          <span className="card-s">
            {tramosCount} tramos / {bajantesCount} bajantes
          </span>
        </div>
        <TableScroll label="Cálculo de unidades de descarga" className="san-pad-16">
          <div className="scroll-inner">
            <table ref={tablaRef} className="tbl">
              <caption className="sr-only">Cálculo de unidades de descarga</caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="col-h"
                    rowSpan={2}
                    style={{ width: 90, textAlign: 'center' }}
                  >
                    <InfoPopover texto="Identificador del tramo con su nivel (ej. RAC1-P1 · S1 = sótano · C = cubierta)">
                      Ramal/Bajante
                    </InfoPopover>
                  </th>
                  <th
                    scope="col"
                    className="col-h"
                    rowSpan={2}
                    style={{ width: 60, textAlign: 'center' }}
                  >
                    <InfoPopover texto="Punto de inicio del tramo (nodo o bajante de origen).">
                      Inicio
                    </InfoPopover>
                  </th>
                  <th
                    scope="col"
                    className="col-h"
                    rowSpan={2}
                    style={{ width: 60, textAlign: 'center' }}
                  >
                    <InfoPopover texto="Punto donde termina el tramo (nodo o bajante de destino).">
                      Fin
                    </InfoPopover>
                  </th>
                  <th
                    scope="col"
                    className="col-h san"
                    colSpan={mergedBase.length}
                    style={{ textAlign: 'center', borderBottom: '2px solid var(--line)' }}
                  >
                    <InfoPopover texto="Conteo de aparatos por tipo del tramo y sus tributarios (UD por aparato debajo).">
                      Aparatos
                    </InfoPopover>
                  </th>
                  <th
                    scope="col"
                    className="col-h ok"
                    rowSpan={2}
                    style={{ width: 90, textAlign: 'center' }}
                  >
                    <InfoPopover texto="Suma de unidades de descarga del tramo: aparatos × UD, acumulando sus tributarios.">
                      Unidades de descarga totales
                    </InfoPopover>
                  </th>
                </tr>
                <tr>
                  {mergedBase.map((d) => (
                    <th
                      scope="col"
                      key={d.id}
                      className="col-h san"
                      style={{ width: 52, fontSize: 12, textAlign: 'center' }}
                    >
                      <InfoPopover texto={`${d.nombre}: ${d.ud} UD por aparato (NTC 1500).`}>
                        {d.nombre}
                        <br />
                        <span style={{ fontSize: 12, fontWeight: 400 }}>{d.ud} UD</span>
                      </InfoPopover>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {displayTramos.length === 0 ? (
                  <EmptyRow colSpan={3 + mergedBase.length + 1} fontSize={12} />
                ) : (
                  displayTramos.map((t) => {
                    const tKey = tramoKeyPisoOf(t);
                    const acum = componentTotalMap[tKey] || 0;
                    const descendantKeys = detallePorTramo.desc.get(tKey) ?? [];
                    // Desglose de aparatos: incluye tributarios y ramales que llegan vía fullChildrenMap transitivo
                    const detalleUd = detallePorTramo.detalle.get(tKey);
                    const extraFixtures: Record<string, number> = { ...t.fixtures };
                    for (const ck of descendantKeys) {
                      const ct = tramosByKey.get(ck);
                      if (!ct || ct.esBajante) continue;
                      if (ct.tipo !== 'ramal' && ct.tipo !== 'tributario') continue;
                      for (const d of mergedBase)
                        extraFixtures[d.id] = (extraFixtures[d.id] || 0) + (ct.fixtures[d.id] || 0);
                    }
                    return (
                      <tr key={tKey}>
                        <td className="c">
                          <span
                            className="sigla"
                            style={{ fontSize: 12, fontWeight: 600 }}
                            title={`Tramo ${t.id} — nivel ${pisoCorto(t.piso)}`}
                          >
                            {t.id}
                            {t.piso != null ? `-${pisoCorto(t.piso)}` : ''}
                          </span>
                        </td>
                        <td className="c">
                          <span
                            style={{ fontSize: 12, fontFamily: 'var(--mono)', color: 'var(--txt)' }}
                          >
                            {t.ini && typeof t.ini === 'object'
                              ? `${t.ini.x},${t.ini.y}`
                              : t.ini || '—'}
                          </span>
                        </td>
                        <td className="c">
                          <span
                            style={{ fontSize: 12, fontFamily: 'var(--mono)', color: 'var(--txt)' }}
                          >
                            {t.fin && typeof t.fin === 'object'
                              ? `${t.fin.x},${t.fin.y}`
                              : t.fin || '—'}
                          </span>
                        </td>
                        {mergedBase.map((d) => (
                          <td key={d.id} className="c" style={{ padding: '2px 3px' }}>
                            <span
                              title={`${d.nombre}: ${detalleUd?.[d.id] || 'Propia: 0'}`}
                              style={{
                                fontSize: 12,
                                fontFamily: 'var(--mono)',
                                color: d._disabled ? 'var(--txt3)' : 'var(--txt)',
                              }}
                            >
                              {extraFixtures[d.id] ?? 0}
                            </span>
                          </td>
                        ))}
                        <td
                          className="c"
                          style={{
                            fontFamily: 'var(--mono)',
                            fontWeight: 700,
                            color: 'var(--txt)',
                            fontSize: 14,
                          }}
                        >
                          {acum}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot>
                <tr>
                  <td
                    className="c"
                    style={{
                      fontWeight: 600,
                      fontSize: 13,
                      color: 'var(--txt3)',
                      textAlign: 'center',
                      borderTop: '2px solid var(--line)',
                    }}
                  >
                    ∑
                  </td>
                  <td style={{ borderTop: '2px solid var(--line)' }}></td>
                  <td style={{ borderTop: '2px solid var(--line)' }}></td>
                  {totales.map((d) => {
                    const subtotal = (d.cant || 0) * (d.ud || 0);
                    return (
                      <td
                        key={d.id}
                        className="c"
                        style={{ padding: '4px 3px', borderTop: '2px solid var(--line)' }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            gap: 1,
                            fontSize: 12,
                            fontFamily: 'var(--mono)',
                          }}
                        >
                          <span style={{ fontWeight: 600, color: 'var(--txt)', fontSize: 12 }}>
                            {d.cant}
                          </span>
                          <span style={{ color: 'var(--txt3)', fontSize: 12 }}>× {d.ud} UD</span>
                          <span style={{ fontWeight: 700, color: 'var(--san)', fontSize: 12 }}>
                            {subtotal}
                          </span>
                        </div>
                      </td>
                    );
                  })}
                  <td
                    className="c"
                    style={{
                      fontWeight: 700,
                      fontSize: 14,
                      color: 'var(--txt)',
                      fontFamily: 'var(--mono)',
                      textAlign: 'center',
                      borderTop: '2px solid var(--line)',
                    }}
                  >
                    {totalUD} UD
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </TableScroll>
      </section>
    </>
  );
}

export default React.memo(CalculoUD);
