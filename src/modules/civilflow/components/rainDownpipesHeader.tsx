// Encabezado de 2 filas y colgroup de ChequeoBajantesLluvias (17 columnas, tooltips
// Wyly-Eaton). JSX 100% estático — fuera del render del componente para que no se
// re-cree con cada cambio de estado de las filas.
import { thC, thCg } from './rainDownpipesStyles.ts';
import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';

/**
 * thead + colgroup de la tabla de chequeo de capacidad de bajantes de aguas lluvias:
 * grupos ÁREA / CAUDAL DE DISEÑO / CAPACIDAD DEL TUBO (Wyly-Eaton, fórmula de capacidad
 * de tubo parcialmente lleno) arriba, subcolumnas abajo.
 */
export function RainDownpipesHeader() {
  return (
    <>
      <colgroup>
        <col style={{ width: 70 }} />
        <col style={{ width: 78 }} />
        <col style={{ width: 78 }} />
        <col style={{ width: 46 }} />
        <col style={{ width: 46 }} />
        <col style={{ width: 46 }} />
        <col style={{ width: 72 }} />
        <col style={{ width: 100 }} />
        <col style={{ width: 72 }} />
        <col style={{ width: 54 }} />
        <col style={{ width: 46 }} />
        <col style={{ width: 46 }} />
        <col style={{ width: 46 }} />
        <col style={{ width: 48 }} />
        <col style={{ width: 50 }} />
        <col style={{ width: 40 }} />
        <col style={{ width: 58 }} />
      </colgroup>
      <thead>
        <tr>
          <th scope="col" className="col-h ll" rowSpan={2} style={thC}>
            <InfoPopover texto="Bajante de aguas lluvias (BALL) según el dibujo.">
              Bajante
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" rowSpan={2} style={thC}>
            <InfoPopover texto="Bajantes de pisos superiores que descargan en este bajante.">
              Bajantes asociados
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" rowSpan={2} style={thC}>
            <InfoPopover texto="Canal recolector que recibe este bajante (según el dibujo).">
              Canales
              <br />
              asociados
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" rowSpan={2} style={thC}>
            <InfoPopover texto="Ramales de la red de lluvias que drenan a este bajante.">
              Ramales asociados
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" colSpan={3} style={thCg}>
            <InfoPopover texto="Área de cubierta que drena (m²).">ÁREA (m²)</InfoPopover>
          </th>
          <th scope="col" className="col-h ll" colSpan={4} style={thCg}>
            <InfoPopover texto="Método racional: lluvia que cae sobre el área del grupo.">
              CAUDAL DE DISEÑO
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" colSpan={6} style={thCg}>
            <InfoPopover texto="Verificación de capacidad y uso del tubo propuesto.">
              CAPACIDAD DEL TUBO (Wyly-Eaton)
            </InfoPopover>
          </th>
          <th
            scope="col"
            className="col-h ll"
            rowSpan={2}
            style={{ ...thC, width: 84, maxWidth: 100 }}
          >
            <InfoPopover texto="Estado del chequeo de diámetros. Unidad: Dcalc ≤ Dprop.">
              Chequeo
            </InfoPopover>
          </th>
        </tr>
        <tr>
          <th scope="col" className="col-h ll" style={thC}>
            <InfoPopover texto="Área que drena al bajante según el dibujo (m²).">
              Parcial
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" style={thC}>
            <InfoPopover texto="Área adicional no dibujada, editable (m²).">Otras</InfoPopover>
          </th>
          <th scope="col" className="col-h ll" style={thC}>
            <InfoPopover texto="Área total = Parcial + Otras (m²).">Total</InfoPopover>
          </th>
          <th scope="col" className="col-h ll" style={{ ...thC, width: 96 }}>
            <InfoPopover texto="Material de la cubierta: define el coeficiente de escorrentía C. Visite el catálogo maestro para más información.">
              Material
              <br />
              cubierta
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" style={thC}>
            <InfoPopover texto="Coeficiente de escorrentía del material; sin material elegido el cálculo no se realiza (Q = 0).">
              Coeficiente
              <br />
              escorrentía
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" style={thC}>
            <InfoPopover texto="Intensidad de lluvia de diseño (mm/h). Unidad: mm/h.">
              Intensidad
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" style={thC}>
            <InfoPopover texto="Caudal de diseño del bajante (L/s) por método racional. Unidad: L/s.">
              Caudal
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" style={thC}>
            <InfoPopover texto="Fracción de la sección del tubo ocupada por el agua (flujo anular).">
              Llenado
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" style={thC}>
            <InfoPopover texto="Rugosidad de referencia del material de la bajante.">
              Manning
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ok" style={thC}>
            <InfoPopover texto="Diámetro que exige el caudal de diseño (pulg). Unidad: pulg.">
              Diámetro
              <br />
              calculado
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ok" style={thC}>
            <InfoPopover texto="Diámetro comercial propuesto (pulg) — no menor al mayor ramal conectado. Unidad: pulg.">
              Diámetro
              <br />
              propuesto
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" style={thC}>
            <InfoPopover texto="Capacidad del diámetro propuesto (L/s). Unidad: L/s.">
              Q
              <br />
              capacidad
            </InfoPopover>
          </th>
          <th scope="col" className="col-h ll" style={thC}>
            <InfoPopover texto="Qué tan lleno trabaja el tubo: relación entre el caudal de diseño y la capacidad del diámetro propuesto; debe quedar por debajo del 100%.">
              Uso
            </InfoPopover>
          </th>
        </tr>
      </thead>
    </>
  );
}
