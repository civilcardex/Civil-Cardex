/** Sección 5 del diseño RCI (Red Contra Incendio): gabinetes y siamesa NFPA 14 — la demanda de
 *  montantes y la ruta del montante hasta el cuarto de bombas. Ej: Clase III pide 500 gpm @ 100 psi
 *  en la salida más remota y cierra con 127.36 psi en la brida de la bomba. */
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import { BTN_INL as BTN } from '../shared/buttonStyles';
import { SecRci, SubTabsRci, KvTabla, useNavRci, type RciCtx, type SubItemRci } from './RCIUI.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { TH, TD } from '../../styles/sharedTableStyles.ts';
import { kvSiamesa } from '../../utils/rci/RCIRowsModel.ts';
import { SUBS_POR_TAB } from '../../utils/rci/RCIRowsModelExtras.ts';
import { filasGabinete, fmt } from '../../utils/rci/RCIRowsModel2.ts';
import { ResumenRci, type MetricaRci } from './RCISummary.tsx';
import { num } from '../../lib/rci/hydraulics.ts';
import { CabinetFloorRows } from './CabinetFloorRows.tsx';

const TH10 = { ...TH, fontSize: 12 } as const;
const TDC = { ...TD, fontSize: 14, padding: '2px 4px' } as const;

const gabPiso = (ni: unknown): string => String(ni || '').replace(/^Gab\s+/, '');

/** Sub-pestañas de Gabinetes: la de SUBS_POR_TAB (destino de «Ir al dato») más la siamesa. */
const SUBS_GAB: SubItemRci[] = [
  ...SUBS_POR_TAB['gabinetes'].map((s) => ({
    id: s.id,
    titulo: s.id === 'ruta' ? 'Ruta del montante' : s.l,
  })),
  { id: 'siamesa', titulo: 'Siamesa' },
];

/** Cuerpo de la Sección 5: franja de demanda de montantes encima y las 2 subs (SUBS_GAB):
 *  'ruta' (estado de cada tramo al cuarto de bombas) y 'siamesa' (conexión de bomberos).
 *  Ej: <RciGabinetes ctx={ctx} /> con exigeSP 'No' muestra solo el salto a Entradas. */
export default function RciGabinetes({ ctx }: { ctx: RciCtx }) {
  const { estado, R } = ctx;
  const navGab = useNavRci();
  const { irA } = navGab;
  const activa = navGab.sub ?? 'ruta';
  const spOn = estado.local.exigeSP === 'Sí';

  /* Sin salidas marcadas en Pisos del edificio — aviso en vez de filas fabricadas. Ninguna
     info de gabinetes sale del dibujo (ped. usuario 2026-12-10): la ruta nace de la columna
     Salidas; el dibujo solo se avisa en la franja S/L si falta el GAB. */
  const haySalida = (estado.pisos?.rows || []).some((r) => r.salida && r.salida !== 'Ninguna');
  if (spOn && !haySalida) {
    return (
      <section className="card">
        <div
          style={{
            padding: '10px 12px',
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
            fontSize: 12,
            color: 'var(--txt2)',
          }}
        >
          <span>
            Sin salidas de manguera marcadas: defina la salida de cada piso que lleve gabinete en
            Pisos del edificio (columna Salidas) y dibuje el gabinete en el plano de ese piso con la
            herramienta Gabinete (tecla J).
          </span>
          <button type="button" onClick={() => irA('hidraulica', 'ramales')} style={BTN}>
            Ir a Hidráulica
          </button>
        </div>
      </section>
    );
  }

  if (!spOn) {
    return (
      /* Card simple sin header: la pestaña entera es el aviso (montantes no exigidos). */
      <section className="card">
        <div
          style={{
            padding: '10px 12px',
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
            fontSize: 12,
            color: 'var(--txt2)',
          }}
        >
          <span>
            Sin gabinetes: el código local no exige montantes (salidas de manguera). Actívelo en
            Entradas → Normativa local.
          </span>
          <button
            type="button"
            onClick={() => irA('entradas', 'normativa', 'local.exigeSP')}
            style={BTN}
          >
            Ir al dato
          </button>
        </div>
      </section>
    );
  }

  /* Resumen del renderGab del HTML: qué pide la demanda de montantes y qué cierra en la brida. */
  const r0 = R.sp.rows[0];
  const outs = R.sp.rows.filter((r) => r.salida);
  const g = R.gab;
  const items: MetricaRci[] = [
    {
      k: r0
        ? `Presión mínima · salida más remota (${gabPiso(r0.ni)}, cota ${fmt(num(r0.zi))} m)`
        : 'Presión mínima · salida más remota',
      v: `${fmt(R.sp.Preq, 1)} psi`,
      ayuda:
        'NFPA 14: solo en la salida hidráulicamente más remota; abajo llega más presión por diferencia de cota.',
    },
    {
      k:
        outs.length > 1
          ? `Caudal · dos salidas más remotas (${outs.map((r) => gabPiso(r.ni)).join(' + ')})`
          : 'Caudal · salida más remota',
      v: `${fmt(R.sp.Qreq, 0)} gpm`,
    },
    { k: 'Duración', v: `${fmt(R.sp.dur, 0)} min` },
    /* Cota de entrada a cada gabinete (HU): NPT del piso + altura de la válvula sobre el NPT
       (sia.h, Entradas). La salida más remota es la de arriba (la que r0 representa). */
    ...(r0
      ? [
          {
            k: `Cota de entrada al gabinete (${gabPiso(r0.ni)})`,
            v: `${fmt(num(r0.zi), 2)} m`,
            ayuda: `NPT del piso + altura de la válvula sobre el NPT (${fmt(
              num(estado.sia.h) || 0,
              2,
            )} m, Entradas → Siamesa y gabinetes). NFPA 14: entre 0,90 y 1,50 m sobre el NPT.`,
          } as MetricaRci,
        ]
      : []),
    {
      k: 'Requerido en la brida de la bomba (cuarto de bombas)',
      v: g && g.valid ? `${fmt(g.Qend, 1)} gpm @ ${fmt(g.Pend, 1)} psi` : 'Ruta incompleta',
      peligro: !(g && g.valid),
    },
  ];

  const filas = filasGabinete(R.edif, g);
  const sia = R.sia;
  const pasosSia = sia?.res ? sia.res.rows : [];

  return (
    <>
      <ResumenRci items={items} />
      <SubTabsRci subs={SUBS_GAB} sub={activa} setSub={(id) => irA('gabinetes', id)} ancho={190}>
        {activa === 'ruta' ? (
          filas.length ? (
            /* Ancla rci-montantes: destino del «Ir al dato» de las verificaciones de montantes. */
            <SecRci
              id="montantes"
              titulo="Ruta del montante"
              /* Informativa, como en el HTML: el Ø se edita UNA vez en Entradas → Montantes. */
              nota="Informativa: se genera con las salidas de Tipologías y los datos del montante en Entradas"
              icono="/iconos/montantes_nfpa14.webp"
            >
              <TableScroll label="Gabinetes del piso">
                <table
                  className="tbl"
                  style={{
                    fontSize: 12,
                    borderCollapse: 'collapse',
                  }}
                >
                  <caption className="visually-hidden">Ruta del montante</caption>
                  <thead>
                    <tr>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Gab = gabinete del piso; Base = base del montante; CB = cuarto de bombas">
                          Gabinete
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Salida que descarga en el cálculo: las dos más remotas (Clase I y III) o la más remota (Clase II)">
                          Salida
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Caudal que descarga la salida de manguera en ese piso (250 gpm por salida en Clase I y III)">
                          q salida (gpm)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Material del tramo del montante">Material</InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Diámetro definido del tramo (auto = lo elige el cálculo)">
                          Ø
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Diámetro con el que se calculó el tramo. Si no hay cálculo, muestra el diámetro definido en el plano.">
                          Ø usado
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Accesorios del tramo y su longitud equivalente (Leq)">
                          Accesorios
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Longitud del tramo en metros">L (m)</InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="En la primera fila: presión mínima de NFPA 14 en la salida más remota">
                          P inicio (psi)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Caudal que descarga la salida del nudo inicial">
                          q entra (gpm)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Caudal acumulado que transporta el tramo hacia la bomba">
                          Q (gpm)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Coeficiente de Hazen-Williams del material del tramo">
                          C
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Longitud acumulada desde la salida más remota hasta el final de este tramo">
                          L total (m)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Pérdida por fricción del tramo (Hazen-Williams)">
                          Pf (psi)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Pérdida por accesorios del tramo">Pe (psi)</InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Presión al final del tramo">P fin (psi)</InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Velocidad del agua en el tramo">V (m/s)</InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="OK verde; P baja / P alta / V alta rojo; válvula reguladora ámbar">
                          Estado
                        </InfoPopover>
                      </th>
                    </tr>
                  </thead>
                  <CabinetFloorRows filas={filas} />
                </table>
              </TableScroll>
            </SecRci>
          ) : (
            <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--txt2)' }}>
              La ruta aparece al marcar salidas de manguera en Tipologías y completar el cuarto de
              bombas (Entradas → Montantes).
            </div>
          )
        ) : null}
        {activa === 'siamesa' ? (
          <SecRci id="siamesa" titulo="Siamesa" icono="/iconos/siamesa.webp">
            {/* Una tabla «Siamesa» con las dos subtablas del HTML en dos columnas, cada una
             * con su encabezado de tarjeta (ped. usuario). */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                gap: 14,
                alignItems: 'start',
              }}
            >
              <div
                style={{
                  border: '1px solid var(--line)',
                  borderRadius: 8,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 12px',
                    borderBottom: '1px solid var(--line)',
                  }}
                >
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 16,
                      fontWeight: 600,
                      color: 'var(--txt2)',
                    }}
                  >
                    Siamesa: conexión de bomberos
                  </h3>
                  <span style={{ fontSize: 11, color: 'var(--txt3)' }}>
                    Datos en Entradas → Siamesa
                  </span>
                </div>
                <KvTabla
                  label="Siamesa: conexión de bomberos"
                  filas={kvSiamesa(sia, R.sp?.Preq ?? null)}
                  titulos
                  unidad
                  labels={{ l: 'Parámetro', v: 'Valor', u: 'Unidad', n: 'Referencia' }}
                />
              </div>
              <div
                style={{
                  border: '1px solid var(--line)',
                  borderRadius: 8,
                  overflow: 'hidden',
                }}
              >
                {sia && pasosSia.length ? (
                  <div>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: 16,
                        fontWeight: 600,
                        color: 'var(--txt2)',
                        padding: '8px 12px',
                        borderBottom: '1px solid var(--line)',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      Ruta de la salida más remota a la siamesa
                    </h3>
                    <TableScroll label="Ruta del montante de gabinetes">
                      <table
                        className="tbl"
                        style={{
                          fontSize: 12,
                          borderCollapse: 'collapse',
                        }}
                      >
                        <caption className="visually-hidden">Ruta a la siamesa</caption>
                        <thead>
                          <tr>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Del nudo de la salida más remota a la siamesa (carro de bomberos)">
                                Tramo
                              </InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Caudal del carro de bomberos que pasa por el tramo">
                                Q (gpm)
                              </InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Diámetro del tramo de la ruta">Ø</InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Longitud del tramo en metros">L (m)</InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Pérdida por fricción del tramo (Hazen-Williams)">
                                Pf (psi)
                              </InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Pérdida por accesorios del tramo">
                                Pe (psi)
                              </InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Presión al final del tramo">
                                P fin (psi)
                              </InfoPopover>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {pasosSia.map((o, i) => {
                            const r = sia.rows[i] || {};
                            return (
                              <tr key={i}>
                                <td className="c" style={{ ...TDC, textAlign: 'left' }}>
                                  {gabPiso(r.ni)} → {gabPiso(r.nf)}
                                </td>
                                <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                                  {o.ok ? fmt(o.Q, 0) : '—'}
                                </td>
                                <td className="c" style={TDC}>
                                  {o.ok ? o.dnUsed || r.dn || '—' : r.dn || '—'}
                                </td>
                                <td className="c" style={TDC}>
                                  {fmt(num(r.L))}
                                </td>
                                <td className="c" style={TDC}>
                                  {o.ok ? fmt(o.Pf) : '—'}
                                </td>
                                <td className="c" style={TDC}>
                                  {o.ok ? fmt(o.Pe) : '—'}
                                </td>
                                <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                                  {o.ok ? fmt(o.Pfin, 1) : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </TableScroll>
                    <p
                      style={{
                        margin: '6px 2px 0',
                        fontSize: 11,
                        color: 'var(--txt3)',
                        lineHeight: 1.45,
                      }}
                    >
                      P fin del último tramo = presión requerida en las entradas de la siamesa. El
                      carro de bomberos alimenta el montante sin la bomba del edificio; se supone la
                      siamesa conectada en la base del montante (si entra en otro punto, ajuste
                      longitud y accesorios en Entradas → Siamesa).
                    </p>
                  </div>
                ) : (
                  <p style={{ margin: '8px 2px 0', fontSize: 11.5, color: 'var(--txt3)' }}>
                    La ruta del carro de bomberos aparece al completar la siamesa en Entradas →
                    Siamesa (material, Ø y longitud).
                  </p>
                )}
              </div>
            </div>
          </SecRci>
        ) : null}
      </SubTabsRci>
    </>
  );
}
