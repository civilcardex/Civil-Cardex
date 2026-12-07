import ProjectCreateDialog from '../../modules/civilflow/components/shared/ProjectCreateDialog.tsx';
import ProjectCreateDialogCM from '../../modules/civilmanager/components/shared/ProjectCreateDialogCM.tsx';
import ModuleSelectDialog from '../../components/subscriptions/ModuleSelectDialog.tsx';
import { ConfirmModal } from '../../components/shared/ConfirmModal.tsx';
import type { ModuloId } from '../../lib/subscriptions/catalog.ts';

interface ProfileDialogsProps {
  /** Selector "¿en qué módulo lo creamos?" abierto (botón Nuevo proyecto). */
  modSelOpen: boolean;
  onCerrarModSel: () => void;
  /** Elige el módulo Y cierra el selector (mismo doble efecto de la página original). */
  onElegirModulo: (m: ModuloId) => void;
  /** Módulo elegido: 'flow' abre el diálogo CF (CivilFlow) y 'manage' el de CM (Civil Manager). */
  moduloElegido: ModuloId | null;
  onCerrarModuloElegido: () => void;
  /** id del proyecto CF a borrar pendiente de confirmar (null = sin modal). */
  deleteConfirm: string | null;
  onCerrarConfirmCf: () => void;
  onEliminarCf: (id: string) => void;
  /** id del proyecto CM a borrar pendiente de confirmar (null = sin modal). */
  cmDeleteConfirm: string | null;
  onCerrarConfirmCm: () => void;
  onEliminarCm: (id: string) => void;
}

/**
 * Diálogos del perfil: selector de módulo para "Nuevo proyecto", creación por módulo y
 * las dos confirmaciones de borrado (CF y CM). Ej: onEliminarCf(id) se dispara al aceptar
 * el modal "Eliminar Proyecto".
 */
export function ProfileDialogs({
  modSelOpen,
  onCerrarModSel,
  onElegirModulo,
  moduloElegido,
  onCerrarModuloElegido,
  deleteConfirm,
  onCerrarConfirmCf,
  onEliminarCf,
  cmDeleteConfirm,
  onCerrarConfirmCm,
  onEliminarCm,
}: ProfileDialogsProps) {
  return (
    <>
      {/* "Nuevo proyecto" siempre pregunta primero en qué módulo crearlo; el flujo
          interno de cada módulo sigue intacto. */}
      <ModuleSelectDialog open={modSelOpen} onClose={onCerrarModSel} onPick={onElegirModulo} />
      <ProjectCreateDialog open={moduloElegido === 'flow'} onClose={onCerrarModuloElegido} />
      <ProjectCreateDialogCM open={moduloElegido === 'manage'} onClose={onCerrarModuloElegido} />
      {deleteConfirm != null && (
        <ConfirmModal
          title="Eliminar Proyecto"
          message="¿Estás seguro de eliminar este proyecto? Esta acción no se puede deshacer."
          onClose={onCerrarConfirmCf}
          onConfirm={() => onEliminarCf(deleteConfirm)}
        />
      )}
      {cmDeleteConfirm != null && (
        <ConfirmModal
          title="Eliminar Proyecto CM"
          message="¿Estás seguro de eliminar este proyecto de Civil Manager? Esta acción no se puede deshacer."
          onClose={onCerrarConfirmCm}
          onConfirm={() => onEliminarCm(cmDeleteConfirm)}
        />
      )}
    </>
  );
}
