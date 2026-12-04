/** Tabla de RAMALES del piso (sub Hidráulica): recorrido (inicio, fin), rociadores
 *  (dibujados/fluyen), tubería (Ø/L), grupo Brazo (accesorios con su Leq + cota) y
 *  resultados del cálculo (brazo geométrico, pérdidas, Pe, Q, P req, Keq, Vmax, Q/P
 *  equilibrados, estado). Extraída de RCIHydraulics por el guard de líneas (F9).
 *  El estado y los handlers viven en el padre; esta tabla es markup + handlers recibidos.
 *  Ej: <RciRamalesTable rams={rams} ... /> pinta «Ramales del piso». */
import { useCallback, useState, type CSSProperties } from 'react';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import { TDC } from './RCIEditableCell.tsx';
import { RciRamalRow } from './rciRamalRow.tsx';
import { RciBrazoAccessoriesModal } from './RCIBrazoAccessoriesModal.tsx';
import { TH } from '../../styles/sharedTableStyles.ts';
import type { ClaveAccesorioRamal, FilaRamalRci } from '../../utils/rci/RCIRowsModel.ts';
import { ChipEstado } from './RCIUI.tsx';
import { fmt } from '../../utils/rci/RCIRowsModel2.ts';
import { ESP_DEF, type EspAcc } from '../../lib/rci/tables.ts';
import type { Criterios } from '../../lib/rci/types.ts';
import type { RedResult } from '../../lib/rci/types.ts';
import { RciHelpModal } from './RCIHelpModal.tsx';

/** Catálogo de especiales por defecto para el resumen del brazo cuando el consumidor aún no
 *  pasa el del proyecto (mismo arranque de sembrarRci). Módulo-nivel: identidad estable para
 *  no romper el memo de las filas. */
const CAT_ESP_DEF = ESP_DEF();

const THW: CSSProperties = {
  ...TH,
  fontSize: 12,
  whiteSpace: 'normal',
  verticalAlign: 'top',
  padding: '4px 3px',
  lineHeight: 1.15,
};
/** Panel «Ver ayuda» de la columna Fin (el PHELP.con del HTML, con su SVG): qué es un nudo
 *  y dónde cortar el trazo. */
const FIN_AYUDA = (
  <>
    <p>
      Es el <b>nudo donde el ramal entrega su caudal</b>. Use las letras del plano (A, B, C…).
    </p>
    <svg
      viewBox="0 0 420 150"
      style={{ width: '100%', height: 'auto', display: 'block', margin: '4px 0 8px' }}
      role="img"
      aria-label="Ejemplo: R1 y R2 entregan en A, R3 en B; tramos A a B y B a la derivación"
    >
      <g stroke="var(--line)" strokeWidth="6" strokeLinecap="round" fill="none">
        <path d="M20 30H250V75" />
        <path d="M20 75H330" />
        <path d="M20 120H330V75" />
        <path d="M330 75V20" />
      </g>
      <g fill="var(--steel)">
        <circle cx="250" cy="75" r="7" />
        <circle cx="330" cy="75" r="7" />
        <circle cx="330" cy="20" r="7" />
      </g>
      <g fontSize="12" fill="var(--txt)">
        <text x="22" y="22">
          R1
        </text>
        <text x="22" y="67">
          R2
        </text>
        <text x="22" y="140">
          R3
        </text>
        <text x="240" y="98">
          A
        </text>
        <text x="340" y="98">
          B
        </text>
        <text x="342" y="24">
          C (derivación)
        </text>
        <text x="262" y="68" fill="var(--txt3)">
          tramo A → B
        </text>
        <text x="342" y="52" fill="var(--txt3)">
          tramo B → C
        </text>
      </g>
    </svg>
    <ul style={{ margin: '0 0 8px', paddingLeft: 18 }}>
      <li>
        Un <b>ramal</b> arranca en un rociador de punta y termina en su nudo de conexión: R1 y R2
        conectan en <b>A</b>, R3 en <b>B</b>.
      </li>
      <li>
        Si un ramal entra en otro antes de la distribución, ese punto es un <b>nudo propio</b> (A) y
        la tubería que sigue (A → B) es un <b>tramo</b>: lleva el caudal de los dos.
      </li>
      <li>
        Los tramos van de nudo a nudo hasta la <b>derivación del montante</b>, que se elige en la
        sección Tramos.
      </li>
    </ul>
    <p
      style={{
        margin: 0,
        padding: '6px 8px',
        background: 'var(--bg3)',
        borderLeft: '3px solid var(--rci)',
        borderRadius: '0 4px 4px 0',
      }}
    >
      Regla para el plano: corte el trazo donde otro se une. Cada unión es un nudo, y en cada nudo
      el aplicativo equilibra presiones.
    </p>
  </>
);

/** Props de la tabla de ramales: los handlers (setRamal/moverRamal) escriben en el estado
 *  del padre vía ctx.editar; los fijos vienen de la red GRIS (candados 🔒 de dibujo).
 *  sistema/catEsp/setAccesorio son OPCIONALES (el consumidor actual no los pasa aún): sin
 *  ellos el brazo se resume como húmedo asumido con el catálogo por defecto y el detalle de
 *  accesorios es de solo lectura. */
export function RciRamalesTable({
  rams,
  piso,
  rd,
  editRam,
  setRamal,
  zRamTxt,
  okN,
  roc,
  sistema = '',
  catEsp,
  setAccesorio,
}: {
  /** Filas ya calculadas (filasRamales del padre). */
  rams: FilaRamalRci[];
  /** Etiqueta del piso activo (P1…): sufijo de la columna Ramal (ped. usuario 2026-11-20). */
  piso: string;
  /** Resultado de la red (totales del footer); null = red sin calcular. */
  rd: Pick<RedResult, 'dibTot' | 'flTot'> | null;
  editRam: boolean;
  setRamal: (i: number, k: 'dn' | 'troc') => (v: string) => void;
  /** Cota de los ramales (placeholder de la cota por ramal). */
  zRamTxt: string;
  /** ¿Los rociadores con flujo igualan lo que exige el área? (color del chip). */
  okN: boolean;
  /** Criterios del área de diseño (Nreq/Nramal/Llargo del footer). */
  roc: Pick<Criterios, 'Nreq' | 'Nramal' | 'Llargo'>;
  /** Sistema del piso activo ('' = húmedo asumido): C de Hazen-Williams para el Leq del brazo. */
  sistema?: string;
  /** Catálogo de accesorios especiales del proyecto (para el texto esp de cada fila). */
  catEsp?: EspAcc[];
  /** Escritor de accesorios del brazo (cantidades + otra longitud): sin él el detalle es
   *  de solo lectura. La retención (ret) no se deja elegir nueva en la UI. */
  setAccesorio?: (i: number, k: ClaveAccesorioRamal) => (v: string) => void;
}) {
  const [finAyuda, setFinAyuda] = useState(false);
  /** Índice de la fila cuyo detalle de accesorios del brazo está abierto (null = cerrado). */
  const [accIdx, setAccIdx] = useState<number | null>(null);
  /** Callback estable: las filas están memoizadas y no deben repintar al montar el modal. */
  const verAccesorios = useCallback((i: number) => setAccIdx(i), []);
  const filaAcc = accIdx !== null && accIdx < rams.length ? rams[accIdx] : null;
  const cat = catEsp ?? CAT_ESP_DEF;
  return (
    <>
      {/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- el foco permite desplazar la tabla con teclado */}
      <div
        role="region"
        aria-label="Tabla de ramales del piso"
        tabIndex={0}
        className="cf-table-scroll"
      >
        {/* eslint-enable jsx-a11y/no-noninteractive-tabindex */}
        <table
          className="tbl tbl-sep tbl-hline"
          style={{ fontSize: 12, minWidth: 0, width: '100%' }}
        >
          <caption
            style={{
              position: 'absolute',
              width: 1,
              height: 1,
              overflow: 'hidden',
              clip: 'rect(0 0 0 0)',
            }}
          >
            Ramales del piso
          </caption>
          <colgroup span={1} />
          <colgroup span={2} />
          <colgroup span={4} />
          <colgroup span={2} />
          <colgroup span={2} />
          <colgroup span={10} />
          <thead>
            <tr>
              <th scope="col" rowSpan={2} style={{ ...THW, minWidth: 110 }}>
                Ramal
              </th>
              <th scope="colgroup" colSpan={2} style={THW}>
                Recorrido
              </th>
              <th scope="colgroup" colSpan={4} style={THW}>
                Rociadores
              </th>
              <th scope="colgroup" colSpan={2} style={THW}>
                Tubería del ramal (Ø único)
              </th>
              <th scope="colgroup" colSpan={2} style={THW}>
                Brazo
              </th>
              <th scope="colgroup" colSpan={10} style={THW}>
                Resultados
              </th>
            </tr>
            <tr>
              <th scope="col" style={THW}>
                <InfoPopover texto="Rociador de la punta del ramal (el más remoto del ramal), con su número en el cálculo">
                  Inicio
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Nudo donde conecta el ramal (la última letra es la derivación del montante)">
                  Fin
                </InfoPopover>
                <button
                  type="button"
                  onClick={() => setFinAyuda(true)}
                  aria-expanded={finAyuda}
                  title="Ver ayuda"
                  style={{
                    display: 'block',
                    margin: '1px auto 0',
                    border: 0,
                    background: 'none',
                    padding: 0,
                    font: 'inherit',
                    fontSize: 10,
                    fontWeight: 500,
                    color: 'var(--acc)',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                  }}
                >
                  Ver ayuda
                </button>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Rociadores dibujados en el plano (del dibujo)">
                  Dibujados
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Rociadores con flujo. Vacío = reparto automático desde el más remoto hasta cubrir el área">
                  Fluyen
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Tipo de rociador del ramal: colgante (por defecto), montante, oculto o colgante seco. No cambia el cálculo: define el símbolo en PLANO y se verifica contra el tipo de sistema (en sistema seco solo montante o colgante seco)">
                  Tipo
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Numeración global de rociadores del ramal">
                  Rociadores n.º
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Diámetro único del ramal. Auto: el menor que cumple la velocidad máxima">
                  Ø
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Longitud del ramal punta → conexión, del dibujo">
                  L ramal (m)
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Clic: accesorios del brazo por nombre, con su longitud equivalente; solo los del brazo (las tees de salida a cada rociador no se cuentan)">
                  Accesorios del brazo
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Cota de los ramales (m sobre el NPT) — se define en el panel superior (solo lectura)">
                  Cota (m)
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="L ramal − (fluyen − 1) × S: desde el último rociador que fluye hasta la conexión. Con geometría del dibujo es la distancia real">
                  Brazo (m)
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Fricción en la tubería del ramal + accesorios del brazo">
                  Pérdidas (psi)
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Presión por diferencia de cota entre el ramal y su nudo">
                  Pe (psi)
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Caudal del ramal en su conexión">Q ramal (gpm)</InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Presión que pide el ramal en su conexión">
                  P req. (psi)
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Q / √P del ramal visto desde su nudo">K eq</InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Velocidad máxima dentro del ramal">V máx (m/s)</InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Caudal con la presión real del nudo">
                  Q equil. (gpm)
                </InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Presión real del nudo">P equil. (psi)</InfoPopover>
              </th>
              <th scope="col" style={THW}>
                <InfoPopover texto="Cálculo completo y dentro de límites">Estado</InfoPopover>
              </th>
            </tr>
          </thead>
          <tbody>
            {rams.map((f, i) => (
              <RciRamalRow
                key={f.id || i}
                f={f}
                i={i}
                piso={piso}
                editRam={editRam}
                setRamal={setRamal}
                zRamTxt={zRamTxt}
                sistema={sistema}
                catEsp={cat}
                onAccesorios={verAccesorios}
              />
            ))}
            {rams.length === 0 && (
              <tr>
                <td colSpan={21} style={TDC}>
                  Sin ramales extraídos: dibuje trazos en el plano y confírmelo.
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td style={{ ...TDC, fontWeight: 700 }}>Totales</td>
              <td colSpan={2} style={TDC} />
              <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                {rd ? rd.dibTot || '—' : '—'}
              </td>
              <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                {rd ? rd.flTot : '—'}
              </td>
              <td colSpan={16} className="c" style={{ ...TDC, color: 'var(--txt2)' }}>
                {rd ? (
                  <>
                    <ChipEstado
                      st={okN ? 'CUMPLE' : rd.flTot < roc.Nreq ? 'NO CUMPLE' : 'REVISAR'}
                    />{' '}
                    {okN
                      ? `Fluyen ${rd.flTot} de ${roc.Nreq} requeridos ✓`
                      : `Fluyen ${rd.flTot} de ${roc.Nreq} requeridos`}{' '}
                    <span style={{ color: 'var(--txt3)' }}>
                      · {roc.Nramal} por ramal (lado largo {fmt(roc.Llargo)} m)
                    </span>
                  </>
                ) : null}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      {/* Panel «Ver ayuda» de Fin (el PHELP.con del HTML): tarjeta compartida con nudo SVG y reglas. */}
      {finAyuda ? (
        <RciHelpModal titulo="Conecta en: nudos y tramos" onClose={() => setFinAyuda(false)}>
          {FIN_AYUDA}
        </RciHelpModal>
      ) : null}
      {/* Detalle de accesorios del brazo de la fila abierta (botón «acc-btn» de la fila). */}
      {filaAcc ? (
        <RciBrazoAccessoriesModal
          fila={filaAcc}
          i={accIdx as number}
          sistema={sistema}
          catEsp={cat}
          editRam={editRam}
          setAccesorio={setAccesorio}
          onClose={() => setAccIdx(null)}
        />
      ) : null}
    </>
  );
}

export default RciRamalesTable;
