/** Cabecera de la tabla de tramos RCI (Red Contra Incendio): grupos Recorrido / Tubería /
 *  Accesorios y cotas / Resultados y los rótulos con su ayuda. Sin estado: solo presentación.
 *  Ej: <RciTramosTableHeader /> dentro del <table> de RCITramosTable. */
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import { TH10 } from '../../styles/sharedTableStyles.ts';

export function RciTramosTableHeader() {
  return (
    <thead>
      {/* Grupos del HTML (tr.grp): Recorrido / Tubería / Accesorios y cotas / Resultados. */}
      <tr>
        <th scope="col" colSpan={3} style={TH10}>
          Recorrido
        </th>
        <th scope="col" colSpan={3} style={TH10}>
          Tubería
        </th>
        <th scope="col" colSpan={3} style={TH10}>
          Accesorios y cotas
        </th>
        <th scope="col" colSpan={10} style={TH10}>
          Resultados
        </th>
      </tr>
      <tr>
        <th scope="col" style={TH10}>
          Tramo
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Texto de inicio definido por el usuario en el dibujo (ini del trazo); sin definir se muestra '—'. La letra del nudo interno va en el cálculo.">
            Inicio
          </InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Texto de fin definido por el usuario en el dibujo (fin del trazo); sin definir se muestra '—'. La letra del nudo interno va en el cálculo.">
            Fin
          </InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Material del tramo. Gris = lo trae el dibujo">Material</InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Diámetro. Auto: lo elige el motor por velocidad">Ø</InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Longitud total con desglose: planta + bajada a la derivación (del dibujo)">
            L (m)
          </InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Accesorios dibujados en el tramo y su longitud equivalente (Leq) en metros, igual que «Accesorios del brazo» en Ramales del piso">
            Accesorios
          </InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Altura del nudo inicial sobre el NPT. Una cota por nudo: si el nudo aparece en otra fila, cambia en las dos. Vacío = la cota de los ramales">
            Cota inicio (m)
          </InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Altura del nudo final sobre el NPT. En la derivación: altura de la derivación del montante">
            Cota fin (m)
          </InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Diámetro con el que se calculó">Ø usado</InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Caudal de los ramales que este tramo alimenta en su nudo de inicio (equilibrado: Q = K·√P)">
            Q propio (gpm)
          </InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Caudal de los tramos que este tramo alimenta (los anteriores en el orden del dibujo)">
            Q de otros (gpm)
          </InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Q propio + Q de otros">Q total (gpm)</InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Pérdida por fricción y accesorios">Pérdidas (psi)</InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Presión por desnivel">Pe (psi)</InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Presión al inicio del tramo">P inicio (psi)</InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Presión al final del tramo (P inicio + pérdidas + Pe)">
            P fin (psi)
          </InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Velocidad del agua">V (m/s)</InfoPopover>
        </th>
        <th scope="col" style={TH10}>
          <InfoPopover texto="Cálculo completo y dentro de límites">Estado</InfoPopover>
        </th>
      </tr>
    </thead>
  );
}
