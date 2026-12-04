/**
 * Tabla de diseño de red sanitaria: cabeceras con tooltips por columna (UD, Hunter, Manning,
 * diámetros, Froude, fuerza tractiva) y una fila por ramal con sus inputs de edición. La tabla
 * pinta EXACTAMENTE lo que pintaba SanitaryDesign inline — mismo orden de nodos y estilos.
 * Ej: fila RS1-P1 con 4 UD, K 0.8, Q 0.38 L/s, diámetro diseñado 2" y chequeo "Ok".
 */
import { rangoSanTxt, ftTxt } from '../../constants/countryStandards';
import TableScroll from '../shared/TableScroll.tsx';
import EmptyRow from '../shared/EmptyRow.tsx';
import { SanitaryTableRow } from './sanitaryTableRow.tsx';
import type { SanRow } from '../../utils/sanitaryRows.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';

/** Props de la tabla: el modelo ya calculado (useSanitaryRows) + el estado de edición. */
export interface SanitaryTablesProps {
  tablaRef: React.RefObject<HTMLTableElement | null>;
  /** País del proyecto: solo para los tooltips de rango (velocidad / fuerza tractiva). */
  pais: string;
  /** Ramales dibujados: la tabla muestra EmptyRow cuando no hay ninguno. */
  displayTramos: unknown[];
  sanRows: SanRow[];
  conexionesDisplay: Record<string, string[]>;
  /** UD acumuladas por clave (para el título "X UD" de cada insignia "Otros"). */
  componentTotalMap: Record<string, number>;
  /** Clave de tramo -> etiqueta legible (RS1, T1RS1…). */
  keyToLabel: Map<string, string>;
  edit: boolean;
  /** Borradores de pendiente por tramo mientras se escribe en el input. */
  editingPend: Record<string, string>;
  setEditingPend: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  handleDiamChange: (tramoId: string, newPulg: number) => void;
  plans: PlanItem[];
}

/** La tabla completa (thead + tbody) del diseño sanitario. */
export default function SanitaryTables({
  tablaRef,
  pais,
  displayTramos,
  sanRows,
  conexionesDisplay,
  componentTotalMap,
  keyToLabel,
  edit,
  editingPend,
  setEditingPend,
  handleDiamChange,
  plans,
}: SanitaryTablesProps) {
  // Resumen para lectores de pantalla: la tabla es grande y viva — anunciar UNA línea
  // compacta cuando cambia, no cada celda.
  const noCumple = sanRows.filter((r) =>
    [r.chequeoV, r.chequeoYn, r.chequeoFT, r.chequeoS].some((c) => c?.startsWith('NO CUMPLE')),
  ).length;
  return (
    <TableScroll label="Diseño de red sanitaria" className="san-pad-16">
      <div className="scroll-inner">
        <div className="sr-only" role="status" aria-live="polite">
          {`Red sanitaria: ${sanRows.length} tramos, ${noCumple} con chequeo NO CUMPLE`}
        </div>
        <table ref={tablaRef} className="tbl san-fs">
          <caption className="sr-only">Diseño de red sanitaria</caption>
          <thead>
            <tr>
              <th scope="col" className="san-th col-h" rowSpan={2} data-w="6">
                <InfoPopover texto="Tramo de la red sanitaria según el dibujo (ramal o bajante).">
                  Tramo
                </InfoPopover>
              </th>
              <th scope="col" className="san-th-grupo col-h san" colSpan={3}>
                <InfoPopover texto="Unidades de descarga (Hunter) que acumula el tramo.">
                  Unidades de descarga
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2}>
                <InfoPopover texto="Caudal de diseño del tramo (L/s). Unidad: L/s.">
                  Caudal
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2}>
                <InfoPopover texto="Rugosidad n del material de la tubería.">Manning</InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2}>
                <InfoPopover texto="Pendiente de diseño del tramo (%) — manda el dibujo. Unidad: porcentaje (%).">
                  Pendiente
                </InfoPopover>
              </th>
              <th scope="col" className="san-th-grupo col-h ok" colSpan={4}>
                <InfoPopover
                  texto={
                    'Diámetro del tramo: calculado, propuesto y su interior. Unidad: pulgadas (").'
                  }
                >
                  Diámetro
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2} data-w="4.5">
                <InfoPopover texto="Capacidad máxima del diámetro propuesto (L/s). Unidad: L/s.">
                  Q<sub>o</sub>
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2} data-w="4.5">
                <InfoPopover texto="Velocidad de salida/capacidad asociada al diámetro (m/s). Unidad: m/s.">
                  V<sub>o</sub>
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2} data-w="4.5">
                <InfoPopover texto="Uso de la capacidad: debe ser ≤ 100%.">
                  Q/Q<sub>o</sub>
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2}>
                <InfoPopover texto="Velocidad real del flujo con el diámetro propuesto (m/s). Unidad: m/s.">
                  Velocidad real
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2}>
                <InfoPopover
                  texto={`O.K. si la velocidad está dentro del rango permitido: ${rangoSanTxt(pais)}.`}
                >
                  Chequeo velocidad
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2} data-w="5">
                <InfoPopover texto="Tirante crítico del flujo (mm). Unidad: mm.">
                  Y<sub>c</sub>
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2} data-w="5">
                <InfoPopover texto="Tirante normal del flujo (mm). Unidad: mm.">
                  Y<sub>n</sub>
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2} data-w="5">
                <InfoPopover texto="Número de Froude del flujo (subcrítico si es menor a 1).">
                  Froude
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2} data-w="6">
                <InfoPopover texto="Régimen del flujo según el número de Froude.">
                  Flujo
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2} data-w="5">
                <InfoPopover texto="Altura máxima admisible del tirante (mm). Unidad: mm.">
                  Y<sub>max</sub>
                </InfoPopover>
              </th>
              <th scope="col" className="san-th col-h" rowSpan={2}>
                <InfoPopover texto="Comparación del tirante normal contra el crítico.">
                  Y<sub>n</sub> vs Y<sub>c</sub>
                </InfoPopover>
              </th>
              <th scope="col" className="san-th-grupo col-h ven" colSpan={2}>
                <InfoPopover texto="Esfuerzo de arrastre sobre el tubo; debe superar el mínimo de autolimpieza.">
                  Fuerza Tractiva
                </InfoPopover>
              </th>
            </tr>
            <tr>
              <th scope="col" className="col-h san san-th-sub">
                <InfoPopover texto="Unidades de descarga generadas en el propio tramo.">
                  Propia
                </InfoPopover>
              </th>
              <th scope="col" className="col-h san san-th-sub">
                <InfoPopover texto="Unidades de descarga que llegan de tramos conectados aguas arriba.">
                  Otros
                </InfoPopover>
              </th>
              <th scope="col" className="col-h san san-th-sub">
                <InfoPopover texto="Unidades de descarga acumuladas del tramo.">Total</InfoPopover>
              </th>
              <th scope="col" className="col-h ok san-th-sub">
                <InfoPopover texto='Diámetro calculado con el caudal y la pendiente (pulg). Unidad: pulgadas (").'>
                  Calculado
                </InfoPopover>
              </th>
              <th scope="col" className="col-h ok san-th-sub">
                <InfoPopover texto='Diámetro comercial propuesto (pulg) — editable. Unidad: pulgadas (").'>
                  Diseño
                </InfoPopover>
              </th>
              <th scope="col" className="col-h ok san-th-sub">
                <InfoPopover texto="Diámetro interior del tubo propuesto (mm). Unidad: mm.">
                  Interior
                </InfoPopover>
              </th>
              <th scope="col" className="col-h ok san-th-sub">
                <InfoPopover texto="O.K. si el diámetro propuesto cubre el calculado.">
                  Chequeo
                </InfoPopover>
              </th>
              <th scope="col" className="col-h ven san-th-sub">
                <InfoPopover texto="Fuerza tractiva real del flujo (kg/m²). Unidad: kg/m².">
                  Real
                </InfoPopover>
              </th>
              <th scope="col" className="col-h ven san-th-sub">
                <InfoPopover
                  texto={`La fuerza tractiva debe superar ${ftTxt(pais)} (autolimpieza).`}
                >
                  &gt;0.15
                </InfoPopover>
              </th>
            </tr>
          </thead>
          <tbody>
            {displayTramos.length === 0 ? (
              <EmptyRow colSpan={25} fontSize={10.5} />
            ) : (
              sanRows.map((row) => (
                <SanitaryTableRow
                  key={row.tKey}
                  row={row}
                  connectedKeys={conexionesDisplay[row.tKey] || []}
                  componentTotalMap={componentTotalMap}
                  keyToLabel={keyToLabel}
                  edit={edit}
                  draft={editingPend[row.tKey]}
                  setEditingPend={setEditingPend}
                  handleDiamChange={handleDiamChange}
                  plans={plans}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </TableScroll>
  );
}
