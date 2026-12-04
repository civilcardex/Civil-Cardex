import type { CSSProperties } from 'react';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';

const TH_C: CSSProperties = {
  textAlign: 'center',
  padding: '1px 1px',
  fontSize: 11,
};
/** Cabecera de 3 filas de la tabla de bajantes (23 columnas agrupadas en
 *  INFORMACIÓN COMÚN / BAJANTES AGUAS NEGRAS / TUBERÍA DE VENTILACIÓN). Markup puro. */
export function DownpipesHeader() {
  return (
    <thead>
      <tr>
        <th scope="col" className="col-h san" colSpan={9} style={TH_C}>
          <InfoPopover texto="Identificación, unidades de descarga y parámetros comunes.">
            INFORMACIÓN
            <br />
            COMÚN
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ok" colSpan={7} style={TH_C}>
          <InfoPopover texto="Chequeo de capacidad del bajante de aguas negras.">
            BAJANTES
            <br />
            AGUAS NEGRAS
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ven" colSpan={7} style={TH_C}>
          <InfoPopover texto="Dimensionamiento de la tubería de ventilación del edificio.">
            TUBERÍA DE
            <br />
            VENTILACIÓN
          </InfoPopover>
        </th>
      </tr>
      <tr>
        <th scope="col" className="col-h san" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Bajante de aguas negras (BAN) según el dibujo.">No.</InfoPopover>
        </th>
        <th scope="col" className="col-h san" colSpan={2} style={TH_C}>
          <InfoPopover texto="Piso de origen y de destino de la descarga.">Nivel</InfoPopover>
        </th>
        <th scope="col" className="col-h san" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Ramales sanitarios que drenan a este bajante.">
            Ramales
            <br />
            Asociados
          </InfoPopover>
        </th>
        <th scope="col" className="col-h san" colSpan={2} style={TH_C}>
          <InfoPopover texto="Unidades de descarga (Hunter): propias del bajante y acumuladas.">
            Unidades
            <br />
            Descarga
          </InfoPopover>
        </th>
        <th scope="col" className="col-h san" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Fracción de la sección del tubo ocupada por el agua (flujo anular).">
            Llenado
            <br />
          </InfoPopover>
        </th>
        <th scope="col" className="col-h san" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Caudal de diseño por unidades de descarga (L/s). Unidad: L/s.">
            Caudal
          </InfoPopover>
        </th>
        <th scope="col" className="col-h san" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Rugosidad del material de la bajante.">
            Manning
            <br />
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ok" colSpan={2} style={TH_C}>
          <InfoPopover texto="Diámetro del bajante: calculado vs propuesto.">Diámetro</InfoPopover>
        </th>
        <th scope="col" className="col-h ok" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Estado del chequeo de diámetros.">Chequeo</InfoPopover>
        </th>
        <th scope="col" className="col-h ok" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Capacidad máxima del diámetro propuesto (L/s). Unidad: L/s.">
            Caudal <br /> máximo
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ok" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Velocidad terminal del flujo en el tubo (m/s). Unidad: m/s.">
            Velocidad <br /> terminal
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ok" colSpan={2} style={TH_C}>
          <InfoPopover texto="Longitud terminal: calculada y la mínima recomendada (m).">
            Longitud
            <br />
            terminal
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ven" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Velocidad del aire en el núcleo de la ventilación (m/s). Unidad: m/s.">
            Velocidad
            <br />
            aire
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ven" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Fricción usada para el cálculo de la ventilación.">
            Fricción
            <br />
            (ƒ)
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ven" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Caudal de aire que transporta la ventilación (L/s). Unidad: L/s.">
            Caudal <br /> Aire
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ven" rowSpan={2} style={TH_C}>
          <InfoPopover texto="Longitud desarrollada de la ventilación (m) — editable. Unidad: m.">
            Longitud <br /> Bajante
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ven" colSpan={3} style={TH_C}>
          <InfoPopover texto="Diámetro de ventilación: calculado, propuesto y su chequeo.">
            Diámetro
            <br />
            Ventilación
          </InfoPopover>
        </th>
      </tr>
      <tr>
        <th scope="col" className="col-h san" style={TH_C}>
          <InfoPopover texto="Piso donde nace el bajante.">Origen</InfoPopover>
        </th>
        <th scope="col" className="col-h san" style={TH_C}>
          <InfoPopover texto="Bajante o ramal donde descarga.">Destino</InfoPopover>
        </th>
        <th scope="col" className="col-h san" style={TH_C}>
          <InfoPopover texto="Unidades de descarga generadas en el propio bajante.">
            Parcial
          </InfoPopover>
        </th>
        <th scope="col" className="col-h san" style={TH_C}>
          <InfoPopover texto="Unidades de descarga totales acumuladas.">Acumulada</InfoPopover>
        </th>
        <th scope="col" className="col-h ok" style={TH_C}>
          <InfoPopover texto="Diámetro que exige el caudal de diseño (pulg). Unidad: ″.">
            Calculado
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ok" style={TH_C}>
          <InfoPopover texto="Diámetro comercial propuesto (pulg). Unidad: ″.">
            Propuesto
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ok" style={TH_C}>
          <InfoPopover texto="Longitud terminal calculada con la velocidad (m). Unidad: m.">
            Calculada
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ok" style={TH_C}>
          <InfoPopover texto="Longitud terminal mínima recomendada (m). Unidad: m.">
            Mínima
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ven" style={TH_C}>
          <InfoPopover texto="Diámetro de ventilación que exige el caudal de aire (pulg). Unidad: ″.">
            Calculado
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ven" style={TH_C}>
          <InfoPopover texto="Diámetro comercial de ventilación propuesto (pulg). Unidad: ″.">
            Propuesto
          </InfoPopover>
        </th>
        <th scope="col" className="col-h ven" style={TH_C}>
          <InfoPopover texto="Estado del chequeo de la ventilación.">Chequeo</InfoPopover>
        </th>
      </tr>
    </thead>
  );
}
