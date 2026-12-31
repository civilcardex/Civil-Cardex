/** Criterios de soportes y riostras RCI (Red Contra Incendio) para la Guía de diseño:
 *  «Colgantes: criterios» (NFPA 13 cap. 17: separación máxima por Ø y dónde van) y «Riostras:
 *  criterios por zona» (cap. 18: dónde van los soportes sísmicos). Ej: sin diseño sísmico
 *  declarado, las riostras se muestran igual como referencia con su aviso. */
import { SecRci, type RciCtx } from './RCIUI.tsx';
import { TH, TD } from '../../styles/sharedTableStyles.ts';
import TableScroll from '../shared/TableScroll.tsx';
import { num } from '../../lib/rci/hydraulics.ts';
import { zonaSis } from '../../lib/rci/index.ts';
import {
  sismoConteo,
  SIS_LAT,
  SIS_LONG,
  SIS_4V,
  type SismoK,
} from '../../utils/rci/RCIRowsModelExtras.ts';
import { COLG_MONT, type ColgK } from '../../utils/rci/seismicRows.ts';
import { requiereSismo } from '../../constants/rciCountryStandards.ts';
import { SismoSvg, fmtNum } from './RCISvgSchemas.tsx';

const TH10 = { ...TH, fontSize: 12 } as const;
const TDC = { ...TD, fontSize: 14, padding: '2px 4px' } as const;

/** Botón "Ir al dato" del vacío. */
const BTN_IR: React.CSSProperties = {
  fontSize: 12,
  padding: '4px 12px',
  cursor: 'pointer',
  border: '1px solid var(--line)',
  borderRadius: 4,
  background: 'transparent',
  color: 'var(--txt)',
  fontFamily: 'var(--body)',
};

/** Las 7 reglas del HTML con los límites NFPA 13 (SIS_LAT/SIS_LONG/SIS_4V formateados es-CO).
 *  losaR cambia la nota del montante; cpTxt es el Cp mostrado ("0,50" por defecto).
 *  Ej: reglasSismo(true, '0,50')[2][0] = 'Ramales de 2½" o más'. */
function reglasSismo(losaR: boolean, cpTxt: string): [string, string][] {
  return [
    [
      'Cada montante',
      `Cuatro vías arriba y cada ≤ ${fmtNum(SIS_4V, 1)} m${losaR ? ' (las losas con paso ajustado hacen de apoyo)' : ' (losas sin restricción: van intermedias)'}. Acoples a ≤ 0,6 m en los extremos y en cada losa (≤ 0,3 m encima, ≤ 0,6 m debajo)`,
    ],
    [
      'Tramos troncales y secundarios',
      `Laterales cada ≤ ${fmtNum(SIS_LAT, 1)} m (la última a ≤ 1,8 m del extremo); longitudinales cada ≤ ${fmtNum(SIS_LONG, 1)} m (la última a ≤ 12,2 m). Menor separación según la tabla de NFPA 13 para Cp = ${cpTxt} y el diámetro`,
    ],
    ['Ramales de 2½" o más', 'Laterales, con el mismo criterio de los tramos'],
    [
      'Ramales menores de 2½"',
      'Restricción en el extremo y a intervalos según la tabla de NFPA 13 (abrazadera en U, riostra listada o alambre a ≥ 45°)',
    ],
    [
      'Pasos por muros y losas',
      'Hueco ≥ tubo + 50 mm (1" a 3½") o + 100 mm (4" o más); no aplica en muros de yeso no resistentes al fuego',
    ],
    ['Juntas del edificio', 'Lazo flexible de separación sísmica; acoples a ≤ 0,3 m a cada lado'],
    [
      'Cuarto de bombas',
      'Tubería arriostrada como troncal; acoples flexibles en equipos que vibran',
    ],
  ];
}

const REGLAS_COLGANTES: [string, string][] = [
  [
    'Ramales',
    'Al menos un colgante por cada tramo de tubo entre rociadores y a la separación máxima de la tabla',
  ],
  [
    'Rociador del extremo',
    'El último colgante, cerca del extremo: hasta 0,9 m (1″) o 1,2 m (1¼″ o más) del rociador final, para que el brazo no quede en voladizo',
  ],
  [
    'Tramos troncales y secundarios',
    'Al menos un colgante entre cada par de ramales y a la separación máxima de la tabla',
  ],
  [
    'Montantes',
    `Soporte en la base, en pisos alternos y arriba, a no más de ${fmtNum(COLG_MONT, 1)} m entre soportes`,
  ],
  [
    'Cambios de dirección',
    'Un colgante cerca de cada codo o tee que cambie la dirección de la tubería',
  ],
  [
    'Elementos',
    'Colgantes listados para el diámetro, anclados a la estructura; capacidad para 5 veces el peso del tubo lleno más 114 kg (250 lb)',
  ],
];

/** Página «Colgantes: criterios» (HTML colgHtml crit): dos tarjetas lado a lado — separación
 *  máxima por Ø del proyecto y dónde van los colgantes. Sin conteos en esta pestaña. */
export function ColgantesCriterios({ cg }: { cg: ColgK | null }) {
  return (
    <SecRci
      id="colgantes"
      titulo="Colgantes: criterios"
      nota="NFPA 13 cap. 17 · diámetros del proyecto"
      icono="/iconos/riostras_tipologia.webp"
    >
      {/* Dos subtablas enmarcadas con su encabezado, como Siamesa (ped. usuario). */}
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
          <h3
            style={{
              margin: 0,
              fontSize: 16,
              fontWeight: 600,
              color: 'var(--txt2)',
              padding: '8px 12px',
              borderBottom: '1px solid var(--line)',
            }}
          >
            Separación máxima entre colgantes
          </h3>
          <TableScroll label="Separación máxima entre colgantes">
            <table
              className="tbl"
              style={{ fontSize: 12, borderCollapse: 'collapse', width: '100%' }}
            >
              <thead>
                <tr>
                  <th scope="col" style={TH10}>
                    Material
                  </th>
                  <th scope="col" style={TH10}>
                    Diámetro
                  </th>
                  <th scope="col" style={TH10}>
                    D máx. (m)
                  </th>
                  <th scope="col" style={TH10}>
                    D máx. (ft)
                  </th>
                </tr>
              </thead>
              <tbody>
                {cg && cg.used.length ? (
                  cg.used.map((u) => (
                    <tr key={`${u.mat}|${u.dn}`}>
                      <td style={{ ...TDC, textAlign: 'left' }}>{u.mat}</td>
                      <td style={TDC}>{u.dn}</td>
                      <td style={TDC}>{fmtNum(u.sp, 2)}</td>
                      <td style={TDC}>{fmtNum(u.sp / 0.3048, 1)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} style={{ ...TDC, textAlign: 'left' }}>
                      Sin tubería calculada
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </TableScroll>
          <p
            style={{
              margin: 0,
              padding: '8px 12px',
              fontSize: 11,
              color: 'var(--txt3)',
              borderTop: '1px solid var(--line)',
              lineHeight: 1.45,
            }}
          >
            Acero: 3,66 m (12 ft) en 1″ y 1¼″, y 4,57 m (15 ft) de 1½″ en adelante. CPVC: entre 1,68
            y 3,05 m según el diámetro. La tubería enterrada (PVC C900) no lleva colgantes. Valores
            a confirmar en la edición vigente de NFPA 13.
          </p>
        </div>
        <div
          style={{
            border: '1px solid var(--line)',
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          <h3
            style={{
              margin: 0,
              fontSize: 16,
              fontWeight: 600,
              color: 'var(--txt2)',
              padding: '8px 12px',
              borderBottom: '1px solid var(--line)',
            }}
          >
            Dónde van los colgantes
          </h3>
          <table
            className="tbl"
            style={{ fontSize: 12, borderCollapse: 'collapse', width: '100%' }}
          >
            <tbody>
              {REGLAS_COLGANTES.map(([a, b]) => (
                <tr key={a}>
                  <th
                    scope="row"
                    style={{
                      textAlign: 'left',
                      padding: '4px 6px',
                      borderBottom: '1px solid var(--line)',
                      color: 'var(--txt2)',
                      fontSize: 11,
                      whiteSpace: 'nowrap',
                      verticalAlign: 'top',
                    }}
                  >
                    {a}
                  </th>
                  <td
                    style={{
                      padding: '4px 6px',
                      borderBottom: '1px solid var(--line)',
                      fontSize: 14,
                      color: 'var(--txt)',
                    }}
                  >
                    {b}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </SecRci>
  );
}
/** Criterios de riostras sísmicas (NFPA 13 cap. 18) para la Guía de diseño: esquema y reglas
 *  SIEMPRE consultables; si el proyecto no exige diseño sísmico se avisa que no aplican.
 *  Ej: <RiostrasCriterios ctx={ctx} onIr={() => irGo(['entradas','local.reqSismo'])} />. */
export function RiostrasCriterios({ ctx, onIr }: { ctx: RciCtx; onIr?: () => void }) {
  const { estado, R } = ctx;
  const K: SismoK | null = sismoConteo(
    R.edif,
    estado.pisos.rows,
    estado.sp,
    estado.local,
    estado.redes,
  );
  const ZS = zonaSis(estado);
  const zona = ZS.z;
  const cp = num(estado.local.cp);
  const zTxt = !zona
    ? 'Sin zona: elíjala en Entradas → Normativa local'
    : zona === 'Baja'
      ? 'Zona baja: confirme con el código local si exige arriostramiento; esta guía queda como referencia'
      : `Zona ${zona.toLowerCase()}: aplique la guía completa`;
  const reglas = reglasSismo(K?.losaR ?? true, cp !== null ? fmtNum(cp, 2) : '0,50');
  const sinSismo = !requiereSismo(estado);
  return (
    <SecRci
      id="sismo"
      titulo="Dónde van los soportes sísmicos"
      nota={`${zTxt} · NFPA 13 cap. 18 · indicativa`}
      icono="/iconos/donde_van_soportes_sismicos.webp"
    >
      {sinSismo ? (
        <div
          style={{
            border: '1px solid var(--warn)',
            borderRadius: 6,
            padding: '8px 10px',
            marginBottom: 10,
            fontSize: 12.5,
            color: 'var(--txt2)',
          }}
        >
          El proyecto no tiene diseño sísmico de la red: estas reglas quedan como referencia y no
          aplican hasta responder «Sí» en Entradas → Normativa local.
          {onIr ? (
            <button type="button" onClick={onIr} style={{ ...BTN_IR, marginLeft: 8 }}>
              Ir al dato
            </button>
          ) : null}
        </div>
      ) : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 12 }}>
        <SismoSvg losaRestr={K?.losaR ?? true} />
        <table
          className="tbl"
          style={{
            minWidth: 0,
            fontSize: 12,
            borderCollapse: 'collapse',
            width: '100%',
          }}
        >
          <tbody>
            {reglas.map(([a, b]) => (
              <tr key={a}>
                <th
                  scope="row"
                  style={{
                    textAlign: 'left',
                    padding: '4px 6px',
                    borderBottom: '1px solid var(--line)',
                    color: 'var(--txt2)',
                    fontSize: 11,
                    whiteSpace: 'nowrap',
                    verticalAlign: 'top',
                  }}
                >
                  {a}
                </th>
                <td
                  style={{
                    padding: '4px 6px',
                    borderBottom: '1px solid var(--line)',
                    fontSize: 14,
                    color: 'var(--txt)',
                  }}
                >
                  {b}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ margin: '8px 0 0', fontSize: 11, color: 'var(--txt3)' }}>
        Cada riostra se diseña con Cp, la carga de su zona de influencia y las tablas de NFPA 13.
      </p>
    </SecRci>
  );
}
