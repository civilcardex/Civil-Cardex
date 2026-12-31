/** Sección 6 del diseño RCI (Red Contra Incendio): perfil de presiones del edificio — franja de
 *  resumen, el esquema del montante piso a piso con curvas y la tabla de presiones por piso.
 *  Ej: en el ejemplo P3 gobierna la bomba y P1 pide válvulas por su estática de 170.62 psi. */
import { useState } from 'react';
import { SecRci, SubTabsRci, type RciCtx, type SubItemRci, useNavRci } from './RCIUI.tsx';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { TH, TD } from '../../styles/sharedTableStyles.ts';
import { SUBS_POR_TAB } from '../../utils/rci/RCIRowsModelExtras.ts';
import {
  accionPerfil,
  filasPerfilPiso,
  fmt,
  txt,
  type ChipPerfil,
} from '../../utils/rci/RCIRowsModel2.ts';
import { PERFIL_SIDE_INFO, perfilSideFilas } from './RCISvgBuilding.tsx';
import { PerfilAyudasModal } from './PerfilAyudasModal.tsx';
import { PerfilSvg } from './RCISvgProfile.tsx';
import { colorTip } from './RCISvgSchemas.tsx';
import { ResumenRci, type MetricaRci } from './RCISummary.tsx';

const TH10 = { ...TH, fontSize: 11, padding: '6px 8px' } as const;
const TDC = { ...TD, fontSize: 11.5, padding: '4px 6px', whiteSpace: 'nowrap' } as const;

/** Verde para acciones resueltas, rojo para fallos y ámbar para datos pendientes. */
const COLOR_ACC: Record<string, string> = {
  OK: 'var(--succ, #5DBB83)',
  NO: 'var(--err, #F04545)',
  REVISAR: '#E0A400',
  INC: 'var(--succ, #5DBB83)',
  PENDIENTE: '#E0A400',
};

/** Texto corto del chip cuando no se pasa el texto largo de la acción. */
const TXT_ACC: Record<string, string> = {
  OK: 'OK',
  NO: 'Corregir',
  REVISAR: 'Revisar',
  INC: 'Incluida',
  PENDIENTE: 'Pendiente',
};

/** Chip de acción del perfil: el color del estado y el texto (largo o corto). */
function ChipAccion({ c, txt: t }: { c: string; txt?: string }) {
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 700,
        padding: '1px 6px',
        borderRadius: 8,
        border: `1px solid ${COLOR_ACC[c] || 'var(--line)'}`,
        color: COLOR_ACC[c] || 'var(--txt2)',
        whiteSpace: 'nowrap',
      }}
    >
      {t || TXT_ACC[c] || c}
    </span>
  );
}

/** Sub-pestañas del Perfil: primero la tabla piso a piso y después el gráfico (plan RCI). */
const SUBS_PERFIL: SubItemRci[] = SUBS_POR_TAB['perfil'].map((s) => ({ id: s.id, titulo: s.l }));

/** Cuerpo de la Sección 6 "Perfil": sub 'grafico' (PerfilSvg + diagnóstico lateral) y sub
 *  'pisos' (tabla de presiones piso a piso con la acción sugerida). Ej: <RciPerfil ctx={ctx} />
 *  con Pc 175 psi marca las VRP (Válvula Reductora de Presión) por piso en el resumen. */
export default function RciPerfil({ ctx }: { ctx: RciCtx }) {
  const { estado, R, tips } = ctx;
  /* La sub abierta vive en la nav del shell (RciDesign). */
  const navPerf = useNavRci();
  const activa = navPerf.sub ?? 'pisos';
  const edif = R.edif;
  const b = R.bomba;
  const gov = edif.gov;
  const Pc = edif.Pc || 175;
  /** Ayuda del perfil abierta: instalación típica o notas técnicas (null = cerrada). */
  const [ayuda, setAyuda] = useState<'vrp' | 'notas' | null>(null);
  const filas = filasPerfilPiso(edif);
  /* Conteos del resumen: VRP (Válvula Reductora de Presión) y válvulas reguladoras 1½" por piso. */
  let nVrp = 0;
  let nReg = 0;
  for (const o of filas) {
    if (o.vrp) nVrp++;
    if (o.reg) nReg++;
  }
  const items: MetricaRci[] = [
    {
      k: 'Piso que gobierna la bomba',
      v: gov ? `${gov.f.nombre} (${gov.t?.g.tipo || txt(gov.tId) || '—'})` : '—',
    },
    {
      k: 'Demanda D1 (rociadores + mangueras)',
      v: `${fmt(b.D1.Q, 1)} gpm @ ${fmt(b.D1.P, 1)} psi netos`,
    },
    { k: 'Bomba', v: `${fmt(b.Qnom, 0)} gpm @ ${fmt(b.Pnom, 0)} psi` },
    {
      k: 'Estática máxima (punto más bajo)',
      v: `${fmt(edif.PstMax, 1)} psi`,
      peligro: (edif.PstMax ?? 0) > 350,
      ayuda: 'Sobre 350 psi se debe dividir el edificio en zonas de presión.',
    },
    { k: 'VRP / válvulas reguladoras', v: `${nVrp} / ${nReg}` },
  ];
  const ladoFilas = perfilSideFilas(edif.pf, Pc, edif.hmin || 0);
  /* La línea de 100 psi de la reguladora 1½" solo existe con montantes que llevan gabinete. */
  const spLinea = estado.local.exigeSP === 'Sí' && estado.sp.clase !== 'Clase I';

  const cuerpoGrafico = (
    <>
      <ResumenRci items={items} />
      <SubTabsRci
        subs={SUBS_PERFIL}
        sub={activa}
        setSub={(id) => navPerf.irA('perfil', id)}
        ancho={210}
        llena={activa === 'grafico'}
      >
        {activa === 'grafico' ? (
          <SecRci id="perfil" titulo="Gráfico del perfil" icono="/iconos/grafico_perfil.webp" llena>
            {/* Sin scroll vertical (ped. usuario): el bloque llena exactamente el alto del
             * sheet (100cqh = contenedor .cf-network-sheet) y el SVG se escala para caber. */}
            <div
              style={{
                display: 'grid',
                /* Lateral más estrecho (300 → 260): el SVG escala por ancho, así que el
                 * dibujo crece ~10% sin scroll (ped. usuario: «ligeramente más grande»). */
                gridTemplateColumns: 'minmax(0, 1fr) 260px',
                gridTemplateRows: 'minmax(0, 1fr)',
                gap: 10,
                flex: 1,
                minHeight: 0,
              }}
            >
              <div
                style={{
                  minWidth: 0,
                  minHeight: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
              >
                <PerfilSvg edif={edif} bomba={b} tips={tips} sp={spLinea} />
              </div>
              <aside
                style={{
                  fontSize: 10.5,
                  color: 'var(--txt2)',
                  lineHeight: 1.25,
                  minWidth: 0,
                  height: '100%',
                  minHeight: 0,
                  overflowY: 'auto',
                  scrollbarWidth: 'none',
                }}
              >
                <h4 style={{ margin: '0 0 2px', fontSize: 11, color: 'var(--txt2)' }}>
                  Para qué sirve
                </h4>
                <ul style={{ margin: '0 0 6px', paddingLeft: 15 }}>
                  {PERFIL_SIDE_INFO(Pc).map((nn) => (
                    <li key={nn.t}>
                      <b>{nn.t}</b> {nn.d}
                    </li>
                  ))}
                </ul>
                <h4 style={{ margin: '0 0 2px', fontSize: 11, color: 'var(--txt2)' }}>Qué hacer</h4>
                {ladoFilas.length ? (
                  <ul style={{ margin: 0, paddingLeft: 15 }}>
                    {ladoFilas.map((f, i) => (
                      <li key={`${f.piso}-${i}`} style={{ marginBottom: 2 }}>
                        <ChipAccion c={f.st} /> <b>{f.piso}</b>: {f.txt}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p style={{ margin: 0 }}>
                    <ChipAccion c="OK" /> Todos los pisos tienen holgura y quedan dentro de los
                    límites.
                  </p>
                )}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  <button type="button" className="rci-scheme-link" onClick={() => setAyuda('vrp')}>
                    Ver instalación típica
                  </button>
                  <button
                    type="button"
                    className="rci-scheme-link"
                    onClick={() => setAyuda('notas')}
                  >
                    Notas técnicas
                  </button>
                </div>
                {ayuda ? (
                  <PerfilAyudasModal modo={ayuda} Pc={Pc} onClose={() => setAyuda(null)} />
                ) : null}
              </aside>
            </div>
          </SecRci>
        ) : null}
        {activa === 'pisos' ? (
          <SecRci
            id="pisos"
            titulo="Presiones piso a piso"
            icono="/iconos/presiones_piso_piso.webp"
          >
            <TableScroll label="Presiones piso a piso">
              <table
                className="tbl"
                style={{
                  width: '100%',
                  fontSize: 11,
                  borderCollapse: 'collapse',
                }}
              >
                <caption className="visually-hidden">Presiones piso a piso</caption>
                <thead>
                  <tr>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Nombre del piso (del PLANO). Fondo verde: el piso que gobierna la bomba">
                        Piso
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Nivel de Piso Terminado del piso (Tipologías)">
                        NPT (m)
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Tipología (red) que sirve este piso">
                        Tipología
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Cota de la derivación del montante en este piso">
                        Cota deriv. (m)
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Caudal total que exige el piso: su red de rociadores más mangueras">
                        Q piso (gpm)
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Presión que exige la red del piso en su derivación">
                        P requerida deriv. (psi)
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Presión que entrega la bomba en esa derivación (menos pérdidas del montante y del cuarto, y desnivel)">
                        P disponible (psi)
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Disponible − requerida. Verde: sobra presión; rojo: falta">
                        Holgura (psi)
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Contra la presión de trabajo de los componentes (Pc)">
                        Estática deriv. (psi)
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Salida de manguera del montante en el piso (NFPA 14)">
                        Salida
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Presión estática en la salida de manguera del piso (por desnivel)">
                        Estática salida (psi)
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover
                        texto={
                          'Presión residual en la salida de 1½": sobre 100 psi pide válvula reguladora'
                        }
                      >
                        {'Residual 1½" (psi)'}
                      </InfoPopover>
                    </th>
                    <th scope="col" style={TH10}>
                      <InfoPopover texto="Acción sugerida: OK, válvulas reguladoras/VRP, revisar o dividir en zonas">
                        Acción
                      </InfoPopover>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => {
                    /* Solo alertas rojas y amarillas en Acción; los chips verdes se ocultan. */
                    const accVisibles: ChipPerfil[] = accionPerfil(f, Pc).filter(
                      (a) => a.c !== 'OK' && a.c !== 'INC',
                    );
                    return (
                      <tr
                        key={`${f.nombre}-${f.i}`}
                        style={f.gobierna ? { background: 'rgba(93,187,131,0.08)' } : undefined}
                      >
                        <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                          {f.nombre}
                          {f.gobierna ? (
                            <span style={{ marginLeft: 6 }}>
                              <ChipAccion c="NO" txt="Gobierna" />
                            </span>
                          ) : null}
                        </td>
                        <td className="c" style={TDC}>
                          {f.npt !== null ? fmt(f.npt, 2) : '—'}
                        </td>
                        <td className="c" style={TDC}>
                          {f.tipNombre !== '—' ? (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                padding: '1px 6px',
                                borderRadius: 8,
                                background: colorTip(f.tId),
                                color: '#fff',
                              }}
                              title={f.tId !== f.tipNombre ? f.tId : undefined}
                            >
                              {f.tipNombre}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="c" style={TDC}>
                          {f.zT !== null ? fmt(f.zT, 2) : '—'}
                        </td>
                        <td className="c" style={TDC}>
                          {f.Q !== null ? fmt(f.Q, 1) : '—'}
                        </td>
                        <td className="c" style={TDC}>
                          {f.Preq !== null ? fmt(f.Preq, 1) : '—'}
                        </td>
                        <td className="c" style={TDC}>
                          {f.disp !== null ? fmt(f.disp, 1) : '—'}
                        </td>
                        <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                          {f.holg !== null ? fmt(f.holg, 1) : '—'}
                        </td>
                        <td
                          className="c"
                          style={{
                            ...TDC,
                            color: (f.Pst ?? 0) > Pc ? 'var(--err, #F04545)' : undefined,
                          }}
                        >
                          {f.Pst !== null ? fmt(f.Pst, 1) : '—'}
                        </td>
                        <td className="c" style={TDC}>
                          {f.salida === 'Ninguna' ? '—' : f.salida}
                        </td>
                        <td className="c" style={TDC}>
                          {f.salida !== 'Ninguna' && f.PstS !== null ? fmt(f.PstS, 1) : '—'}
                        </td>
                        <td className="c" style={TDC}>
                          {f.res15 !== null ? fmt(f.res15, 1) : '—'}
                        </td>
                        <td style={{ ...TDC, textAlign: 'left' }}>
                          {accVisibles.map((a, i2) => {
                            const visible = a.etiqueta ?? a.txt;
                            const hayDetalle = Boolean(a.detalle) || visible !== a.txt;
                            const chip = <ChipAccion c={a.c} txt={visible} />;
                            return (
                              <span key={`${a.txt}-${i2}`} style={{ marginRight: 4 }}>
                                {hayDetalle ? (
                                  <InfoPopover
                                    texto={
                                      <div
                                        style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
                                      >
                                        <div>{a.txt}</div>
                                        {a.detalle ? (
                                          <div style={{ color: 'var(--txt2)', fontSize: 11 }}>
                                            {a.detalle}
                                          </div>
                                        ) : null}
                                      </div>
                                    }
                                  >
                                    {chip}
                                  </InfoPopover>
                                ) : (
                                  chip
                                )}
                              </span>
                            );
                          })}
                        </td>
                      </tr>
                    );
                  })}
                  {filas.length === 0 && (
                    <tr>
                      <td colSpan={13} style={TDC}>
                        El perfil aparece al ingresar los NPT de los pisos (Tipologías).
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </TableScroll>
            <p
              style={{ margin: '6px 2px 0', fontSize: 11, color: 'var(--txt3)', lineHeight: 1.45 }}
            >
              Disponible: la bomba con el caudal de ese piso (más mangueras), menos las pérdidas del
              montante y del cuarto de bombas y el desnivel. Holgura = disponible − requerida.
              Estática: presión de cierre de la bomba más la succión máxima, menos el desnivel.
            </p>
          </SecRci>
        ) : null}
      </SubTabsRci>
    </>
  );
  /* En el gráfico el bloque ocupa exactamente el alto del sheet (100cqh) para que no
   * aparezca scroll vertical ni dentro del lateral ni en la página. */
  return activa === 'grafico' ? (
    <div
      style={{
        height: '100cqh',
        maxHeight: '100cqh',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        overflow: 'hidden',
      }}
    >
      {cuerpoGrafico}
    </div>
  ) : (
    cuerpoGrafico
  );
}
