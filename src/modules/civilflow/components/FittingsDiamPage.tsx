/** Página de accesorios (codos, tees, válvulas) y diámetros por tramo de san (Sanitaria) y gas: sin ellos las pérdidas por Lh (longitud equivalente) salen en cero. Ej: 4 codos 90° en RG1 -> la pérdida Renouard (fórmula de pérdida en gas) del ramal sube. */
import { memo, useEffect, useMemo, useState } from 'react';
import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';
import TableScroll from './shared/TableScroll.tsx';
import { useTramos } from '../context/TramosContext.tsx';
import { usePlans } from '../context/PlansContext.tsx';
import { computeAccesoriosTable } from '../utils/sanFittingsRows.ts';
import { fmtPulg, fracAscii } from '../utils/formatUtils.ts';
import { diamPulgFromLabel } from '../utils/diamInchesFromLabel.ts';
import { SAN_ACCESORIOS, ACCESORIOS_HIDRO, GAS_ACCESORIOS } from '../constants';
import type { RciResult, RciState } from '../lib/rci/types.ts';
import {
  EV_SAN_SYNC,
  EV_HIDRO_SYNC,
  EV_STORAGE,
  EV_TRAZOS_SAVED,
  EV_RCI_VIVO_SAVED,
} from '../utils/fixtureEvents.ts';

const SOPORTE_RCI_IDS = new Set([
  'colgante',
  'colganteTransversal',
  'colganteLongitudinal',
  'riostraLat',
  'riostraLon',
  'riostra4v',
]);

/** Ids legados que se cuentan con su función equivalente (no se suman dos veces). */
const SOPORTE_ALIAS: Record<string, string> = {
  colganteLongitudinal: 'riostraLon',
};

const TH: React.CSSProperties = {
  fontSize: 11,
  textAlign: 'center',
  background: 'var(--bg2)',
  padding: '6px 8px',
  letterSpacing: 0.4,
};
const TD: React.CSSProperties = {
  fontSize: 13,
  padding: '6px 8px',
  borderBottom: '1px solid var(--line)',
  textAlign: 'center',
};

const AccesoriosDiamPage = memo(function AccesoriosDiamPage({
  net,
  rciResult,
  rciEstado,
}: {
  net: 'san' | 'll' | 'af' | 'ac' | 'gas' | 'rci';
  rciResult?: RciResult | null;
  rciEstado?: RciState | null;
}) {
  const { tramosSan, tramosLl, tramosAf, tramosAc } = useTramos();
  const { plans } = usePlans();
  const [tick, setTick] = useState(0);

  // Sin polling: los eventos ya avisan de cada cambio real de trazos. El setInterval
  // de 3s re-computaba la tabla eternamente aunque nada cambiara (ponytail).
  useEffect(() => {
    const handler = () => setTick((t) => t + 1);
    window.addEventListener(EV_STORAGE, handler);
    window.addEventListener(EV_SAN_SYNC, handler);
    window.addEventListener(EV_HIDRO_SYNC, handler);
    window.addEventListener(EV_TRAZOS_SAVED, handler);
    window.addEventListener(EV_RCI_VIVO_SAVED, handler);
    return () => {
      window.removeEventListener(EV_STORAGE, handler);
      window.removeEventListener(EV_SAN_SYNC, handler);
      window.removeEventListener(EV_HIDRO_SYNC, handler);
      window.removeEventListener(EV_TRAZOS_SAVED, handler);
      window.removeEventListener(EV_RCI_VIVO_SAVED, handler);
    };
  }, []);

  const tramos =
    net === 'san'
      ? tramosSan
      : net === 'll'
        ? tramosLl
        : net === 'af'
          ? tramosAf
          : net === 'ac'
            ? tramosAc
            : [];

  const catalog =
    net === 'san' || net === 'll'
      ? SAN_ACCESORIOS
      : net === 'gas'
        ? GAS_ACCESORIOS
        : ACCESORIOS_HIDRO;

  const table = useMemo(
    () =>
      computeAccesoriosTable(
        net,
        tramos,
        plans ?? [],
        net === 'rci' ? { R: rciResult, estado: rciEstado } : undefined,
      ),
    // tick invalida a propósito el caché (localStorage no es reactivo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [net, tramos, plans, tick, rciResult, rciEstado],
  );

  // Tabla vertical compacta (Diámetro | Accesorio | Cantidad) — una sola tabla sin scroll
  // horizontal: la matriz por catálogo obligaba a ~20 columnas en AF/AC. El mapeo se hace por
  // NOMBRE de columna (no por índice) porque dropAllZeroColumns elimina columnas en cero, así
  // las columnas restantes ya no coinciden uno-a-uno con el catálogo.
  const rows = useMemo(() => {
    if (!table) return [];
    const byNombre = new Map(catalog.map((a) => [a.nombre, a]));
    const headers = table.headers;
    const out: Array<{ diam: string; acc: (typeof catalog)[number]; count: number }> = [];
    for (const row of table.rows) {
      const diam = fracAscii(String(row[0]));
      // headers[0] = 'Diámetro', el último = 'Total'; el resto son accesorios.
      for (let i = 1; i < headers.length - 1; i++) {
        const v = Number(row[i] || 0);
        if (v <= 0) continue;
        const acc = byNombre.get(String(headers[i]));
        if (acc) out.push({ diam, acc, count: v });
      }
    }
    // Bug 2: filas pseudo de bushing — UNA fila por par de diámetros que tenga conexiones reales
    // en el dibujo, con la CANTIDAD de bushings contada (no 1 fijo por par). El nombre del
    // accesorio es solo "Bushing" (sin diámetros) y los diámetros van en la columna "Diámetro"
    // como `mayor" × menor"`. Solo en la tabla resumen de la UI; no viven ni en los
    // catálogos ni en el storage ni en el dibujo.
    if (
      (net === 'af' || net === 'ac' || net === 'gas' || net === 'san' || net === 'll') &&
      table.bushingCounts
    ) {
      const entries = Object.entries(table.bushingCounts)
        .map(([k, count]) => {
          const [mayor, menor] = k.split('_').map(Number);
          return { mayor, menor, count };
        })
        .sort((a, b) => b.mayor - a.mayor || b.menor - a.menor);
      for (const { mayor, menor, count } of entries) {
        out.push({
          diam: `${fmtPulg(mayor)} × ${fmtPulg(menor)}`,
          acc: {
            id: `bushing-${mayor}-${menor}`,
            nombre: 'Bushing',
            icono: '',
            cat: 'Bushings',
            emoji: '🔩',
          },
          count,
        });
      }
    }
    // Reordenar por diámetro desc (estable) para que las filas bushing queden dentro del grupo
    // de su diámetro mayor.
    out.sort((a, b) => (diamPulgFromLabel(b.diam) || 0) - (diamPulgFromLabel(a.diam) || 0));
    return out;
  }, [table, catalog, net]);

  /* Los soportes (colgantes/riostras) van en su propia tabla «Soportes por diámetro» para no
   * duplicarlos dentro del resumen de accesorios RCI. */
  const accRows = useMemo(
    () => (net === 'rci' ? rows.filter((r) => !SOPORTE_RCI_IDS.has(r.acc.id)) : rows),
    [rows, net],
  );

  /* Soportes por diámetro (solo rci): pivot de las filas ya contadas del dibujo — cantidades
   * de cada tipo de colgante/riostra agrupadas por el Ø de la tubería donde están puestos. */
  const soportes = useMemo(() => {
    if (net !== 'rci') return [];
    const cols = [
      { id: 'colgante', label: 'Colgante' },
      { id: 'colganteTransversal', label: 'Soporte sísmico transversal' },
      { id: 'riostraLat', label: 'Riostra sísmica transversal' },
      { id: 'riostraLon', label: 'Riostra sísmica longitudinal' },
      { id: 'riostra4v', label: 'Cuatro vías' },
    ] as const;
    const porDiam = new Map<string, Record<string, number>>();
    for (const r of rows) {
      const id = SOPORTE_ALIAS[r.acc.id] || r.acc.id;
      if (!cols.some((c) => c.id === id)) continue;
      const fila = porDiam.get(r.diam) || {};
      fila[id] = (fila[id] || 0) + r.count;
      porDiam.set(r.diam, fila);
    }
    return [...porDiam.entries()]
      .sort((a, b) => (diamPulgFromLabel(b[0]) || 0) - (diamPulgFromLabel(a[0]) || 0))
      .map(([diam, counts]) => ({
        diam,
        counts,
        total: cols.reduce((s, c) => s + (counts[c.id] || 0), 0),
      }));
  }, [rows, net]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        flex: 1,
        paddingBottom: '24px',
      }}
    >
      <section className="card" style={{ maxWidth: '100%', alignSelf: 'center' }}>
        <div className="card-h">
          <h3 className="card-t">
            <img
              src="/iconos_civilflow/diseno_redes/general/Accesorios.webp"
              alt="Totales"
              width={24}
              height={24}
              style={{ width: 24, height: 24, verticalAlign: 'middle', marginRight: 4 }}
              loading="lazy"
            />
            {table?.title || 'Resumen de accesorios por diámetro'}
          </h3>
        </div>
        <TableScroll label="Resumen de accesorios por diámetro" style={{ padding: '8px 12px' }}>
          {accRows.length > 0 ? (
            <table
              className="tbl"
              style={{
                fontSize: 13,
                borderCollapse: 'collapse',
              }}
            >
              <thead>
                <tr>
                  <th scope="col" className="col-h" style={{ ...TH, width: 90 }}>
                    <InfoPopover texto="Diámetro del accesorio.">Diámetro</InfoPopover>
                  </th>
                  <th scope="col" className="col-h" style={TH}>
                    <InfoPopover texto="Tipo de accesorio instalado.">Accesorio</InfoPopover>
                  </th>
                  <th scope="col" className="col-h" style={{ ...TH, width: 70 }}>
                    <InfoPopover texto="Cantidad de accesorios de ese diámetro en la red.">
                      Cantidad
                    </InfoPopover>
                  </th>
                </tr>
              </thead>
              <tbody>
                {accRows.map((r, i) => (
                  <tr key={i}>
                    <td className="c" style={{ ...TD, fontWeight: 700, background: 'var(--bg2)' }}>
                      {r.diam}
                    </td>
                    <td className="c" style={TD}>
                      {r.acc.nombre}
                    </td>
                    <td className="c" style={{ ...TD, fontWeight: 700 }}>
                      {r.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div
              style={{
                fontSize: 12,
                color: 'var(--txt3)',
                padding: '24px 0',
                textAlign: 'center',
              }}
            >
              No hay accesorios.
            </div>
          )}
        </TableScroll>
      </section>
      {net === 'rci' && soportes.length > 0 ? (
        <section className="card" style={{ maxWidth: '100%', alignSelf: 'center' }}>
          <div className="card-h">
            <h3 className="card-t">
              <img
                src="/iconos/riostras_tipologia.webp"
                alt=""
                width={24}
                height={24}
                style={{ width: 24, height: 24, verticalAlign: 'middle', marginRight: 4 }}
                loading="lazy"
              />
              Soportes por diámetro
            </h3>
          </div>
          <TableScroll label="Soportes por diámetro" style={{ padding: '8px 12px' }}>
            <table className="tbl" style={{ fontSize: 13, borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th scope="col" className="col-h" style={{ ...TH, width: 90 }}>
                    Diámetro
                  </th>
                  {(
                    [
                      'Colgante',
                      'Soporte sísmico transversal',
                      'Riostra sísmica transversal',
                      'Riostra sísmica longitudinal',
                      'Cuatro vías',
                    ] as const
                  ).map((l) => (
                    <th key={l} scope="col" className="col-h" style={TH}>
                      {l}
                    </th>
                  ))}
                  <th scope="col" className="col-h" style={{ ...TH, width: 70 }}>
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {soportes.map((s) => (
                  <tr key={s.diam}>
                    <td className="c" style={{ ...TD, fontWeight: 700, background: 'var(--bg2)' }}>
                      {s.diam}
                    </td>
                    {(
                      [
                        'colgante',
                        'colganteTransversal',
                        'riostraLat',
                        'riostraLon',
                        'riostra4v',
                      ] as const
                    ).map((id) => (
                      <td key={id} className="c" style={TD}>
                        {s.counts[id] || '—'}
                      </td>
                    ))}
                    <td className="c" style={{ ...TD, fontWeight: 700 }}>
                      {s.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </section>
      ) : null}
    </div>
  );
});

export default AccesoriosDiamPage;
