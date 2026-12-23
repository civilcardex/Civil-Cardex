/** Botón para completar las salidas sin decidir con la propuesta de la clase de montantes
 *  (NFPA 14). Ej: Clase III con P3 y P1 vacíos → «Completar salidas por clase (2 sin decidir)». */
import { BTN_INL as BTN } from '../shared/buttonStyles';
import type { PisoRow } from '../../lib/rci/types.ts';

/** Botón «Completar salidas por clase»; se oculta si no hay permiso, propuesta o pisos sin decidir. */
export function CabinetCompleteSalidasButton({
  puedeEditar,
  propuestaSalida,
  sinDecidir,
  onCompletar,
}: {
  puedeEditar: boolean;
  propuestaSalida: string;
  sinDecidir: readonly PisoRow[];
  onCompletar: () => void;
}) {
  if (!puedeEditar || !propuestaSalida || !sinDecidir.length) return null;
  return (
    <button
      type="button"
      onClick={onCompletar}
      style={BTN}
      title={`Asignará «${propuestaSalida}» solo a: ${sinDecidir.map((r) => r.nombre).join(', ')} (las salidas ya elegidas no se tocan)`}
    >
      Completar salidas por clase ({sinDecidir.length} sin decidir)
    </button>
  );
}
