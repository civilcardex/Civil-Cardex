/** Sidebar del visor 3D de la red rci (Red Contra Incendio): componentes del catálogo con
 *  descripción para montarlos en la escena de la red completa.
 *  Ej: elegir uno de los 14 componentes de la red muestra su descripción y su referencia normativa. */
import { COMPONENTS, COMP_DESC } from './RCINetworkData.ts';
import { RCI_MONO } from '../rci3d/RCI3dData.ts';
import { DescripcionRci, NotaDisenoRci } from '../rci3d/RCISidebar.tsx';
import ViewerSidebar, { nombreLegible } from '../shared/ViewerSidebar.tsx';

// Sidebar izquierdo del visor "Red contra incendio" — clon de RciSidebar con los 14
// componentes de la RED (port del HTML). Mismo patrón: desplegable + descripción + nota.
// La nota de diseño y la descripción del seleccionado se comparten con RciSidebar.

interface Props {
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}

export default function RciRedSidebar({ selectedId, onSelect }: Props): React.JSX.Element {
  const selDesc = selectedId != null ? COMP_DESC[selectedId] : undefined;
  const selComp = selectedId != null ? COMPONENTS.find((c) => c.id === selectedId) : undefined;

  return (
    <ViewerSidebar
      mono={RCI_MONO}
      selectId="rci-red-componente-select"
      selectLabel="Componente:"
      items={COMPONENTS}
      muestraNombre={nombreLegible}
      selectedId={selectedId}
      onSelect={onSelect}
      descripcion={selDesc && selComp ? <DescripcionRci comp={selComp} desc={selDesc} /> : null}
      nota={<NotaDisenoRci />}
      notaAlFondo
    />
  );
}
