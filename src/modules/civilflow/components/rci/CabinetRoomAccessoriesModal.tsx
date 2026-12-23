/** Modal de accesorios del tramo Base→CB del cuarto de bombas de Gabinetes RCI (Red Contra
 *  Incendio): muestra las métricas vivas de la fila y guarda los conteos en la fila persistida.
 *  Ej: fila Base→CB con 4 tee cambia su Leq y el resumen bajo la tabla. */
import { RciAccessoriesModal, type AccChanges } from './RCIAccessoriesModal.tsx';
import type { FilaAccModal } from './accessoryDraft.ts';
import { fmt } from '../../utils/rci/RCIRowsModel2.ts';
import type { RciState, TuberiaRow } from '../../lib/rci/types.ts';
import type { FilaGab } from './cabinetTypes.ts';

/** Envoltorio del modal de accesorios para la fila del cuarto: arma título y métricas vivas. */
export function CabinetRoomAccessoriesModal({
  filaAccCuarto,
  gabAccCuarto,
  estado,
  onGuardar,
  onCerrar,
}: {
  filaAccCuarto: TuberiaRow;
  gabAccCuarto?: FilaGab;
  estado: RciState;
  onGuardar: (cambios: AccChanges) => void;
  onCerrar: () => void;
}) {
  return (
    <RciAccessoriesModal
      titulo={`Accesorios del cuarto de bombas · ${filaAccCuarto.ni || 'Base'} → ${filaAccCuarto.nf || 'CB'}`}
      vivo={[
        {
          label: 'Leq',
          valor: gabAccCuarto?.Leq != null ? `${fmt(gabAccCuarto.Leq)} m` : '—',
        },
        {
          label: 'Pf',
          valor: gabAccCuarto?.Pf != null ? `${fmt(gabAccCuarto.Pf)} psi` : '—',
        },
        {
          label: 'Q',
          valor: gabAccCuarto?.Q != null ? `${fmt(gabAccCuarto.Q)} gpm` : '—',
        },
        {
          label: 'P fin',
          valor: gabAccCuarto?.Pfin != null ? `${fmt(gabAccCuarto.Pfin)} psi` : '—',
        },
      ]}
      fila={
        {
          ...filaAccCuarto,
          dnUsado: gabAccCuarto?.dnUsado ?? '',
        } as FilaAccModal
      }
      sistema={estado.clas.sistema || ''}
      catEsp={estado.esp}
      onGuardar={onGuardar}
      onCerrar={onCerrar}
    />
  );
}
