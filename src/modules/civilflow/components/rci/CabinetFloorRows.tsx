/** Cuerpo de la tabla Ruta del montante de Gabinetes RCI (Red Contra Incendio): recorre las
 *  filas calculadas, asigna el índice del cuarto a las persistidas y ofrece la fila Base→CB si
 *  falta el cuarto. Ej: 3 tramos de montante + cuarto vacío → 3 filas y la fila «Crear tramo». */
import type { filasGabinete } from '../../utils/rci/RCIRowsModel2.ts';
import { CabinetFloorRow } from './CabinetFloorRow.tsx';
import { CabinetMissingRoomRow } from './CabinetMissingRoomRow.tsx';
import { useCabinetFloorDraft } from './useCabinetFloorDraft.ts';
import type { ErrorLeq } from './cabinetLeq.ts';
import type { FilaGab } from './cabinetTypes.ts';

interface CabinetFloorRowsProps {
  /** Filas de la ruta del montante ya preparadas, una por tramo entre pisos. */
  filas: ReturnType<typeof filasGabinete>;
  /** Modo edición de la tabla Ruta (botón propio): solo la celda Leq (Longitud Equivalente, Leq) se habilita. */
  edit: boolean;
  /** Permiso de escritura (WriteGuard): sin él no se edita ni se restaura, aunque la tabla esté en EDITAR. */
  puedeEditar: boolean;
  /** N.º de filas persistidas del cuarto (Base→CB…): índice válido para guardar la Leq manual del cuarto. */
  cuartoCount: number;
  /** Pisos (nombre) cuyo nudo inicial no tiene sección de montante asociada: aviso «Montante pendiente». */
  pisosMontantePendiente?: ReadonlySet<string>;
  /** Enlace al piso pendiente (Tipologías → Pisos del edificio, celda Salidas). */
  alIrAlPiso?: (nombrePiso: string) => void;
  /** Persiste la Leq manual: número ≥ 0 (0 explícito vale) o null = restaurar automático/vaciar. */
  onLeqManual?: (fila: FilaGab, cuartoIdx: number | null, valor: number | null) => void;
  /** Avisar al padre de una Leq digitada inválida (bloquea LISTO y muestra el aviso bajo la tabla). */
  alCambiarError?: (error: ErrorLeq | null) => void;
  /** true si hay ruta pero el cuarto de bombas no tiene tramo Base→CB guardado: se muestra la
   *  fila final para crearlo (no se fabrica solo). */
  faltaCuarto?: boolean;
  /** Crea y persiste el tramo Base→CB de referencia desde la propia tabla. */
  onCrearCuarto?: () => void;
  /** Abre el editor de accesorios de una fila del cuarto (índice persistido). */
  onEditarAccesorios?: (cuartoIdx: number) => void;
  /** Cambia el Ø del tramo: por identidad de piso (dnKey) o de la fila del cuarto. */
  onDnManual?: (fila: FilaGab, cuartoIdx: number | null, valor: string) => void;
}

/** Filas de la ruta del montante con 21 columnas (contrato §2.4 del plan): Desde/Hasta separados,
 *  Ø efectivo único por sección del piso inicial, cotas y Leq (Longitud Equivalente, Leq) como
 *  resultado. En edición solo la celda Leq es editable (manual sustituye la automática; vacío =
 *  Auto; 0 explícito persiste); Accesorios muestra la misma Leq efectiva sin segundo campo.
 *  Ej: fila automática de 8 m editada a 10 m → L total sube 2 m y Accesorios sigue con sus piezas. */
export function CabinetFloorRows({
  filas,
  edit,
  puedeEditar,
  cuartoCount,
  pisosMontantePendiente,
  alIrAlPiso,
  onLeqManual,
  alCambiarError,
  faltaCuarto,
  onCrearCuarto,
  onEditarAccesorios,
  onDnManual,
}: CabinetFloorRowsProps) {
  const leq = useCabinetFloorDraft(alCambiarError, onLeqManual);
  let cuartoIdx = -1;
  return (
    <tbody>
      {filas.map((f, i) => {
        /* Las filas sin rutaId son las del cuarto persistido, en orden: su ajuste vive en su fila. */
        if (!f.rutaId) cuartoIdx++;
        const idxCuarto = f.rutaId ? null : cuartoIdx;
        return (
          <CabinetFloorRow
            key={`${f.desde}-${f.hasta}-${i}`}
            f={f}
            i={i}
            edit={edit}
            puedeEditar={puedeEditar}
            cuartoCount={cuartoCount}
            idxCuarto={idxCuarto}
            pisosMontantePendiente={pisosMontantePendiente}
            alIrAlPiso={alIrAlPiso}
            onDnManual={onDnManual}
            onEditarAccesorios={onEditarAccesorios}
            onLeqManual={onLeqManual}
            leq={leq}
          />
        );
      })}
      {faltaCuarto ? <CabinetMissingRoomRow onCrearCuarto={onCrearCuarto} /> : null}
    </tbody>
  );
}
