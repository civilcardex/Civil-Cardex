import { useState } from 'react';
import { useNavigate } from 'react-router';
import { createCmProyecto } from '../../services/cmProjectsService.ts';
import { devError } from '../../../../utils/devError.ts';
import { rutaManager } from '../../../../lib/workspaceRoutes.ts';
import { useSuscripciones } from '../../../../hooks/useSubscriptions.ts';
import {
  esCodigoPais,
  NOMBRES_PAIS,
  PAISES_ADMITIDOS,
  type PaisCodigo,
} from '../../../civilflow/constants/jurisdiction.ts';
import { NombreProyectoDialog } from '../../../../components/shared/NombreProyectoDialog.tsx';
import SuscripcionInactivaModal, {
  codigoProyecto,
  VerificacionSuscripcionModal,
} from '../../../../components/shared/SubscriptionInactiveModal';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** Diálogo "Nuevo proyecto" del módulo CM (Civil Manager): nombre -> createCmProyecto y navegación al área de trabajo. Con suscripciones apagadas (VITE_SUSCRIPCIONES) entra directo, sin candado. */
export default function ProjectCreateDialogCM({ open, onClose }: Props) {
  const [creating, setCreating] = useState(false);
  const [pais, setPais] = useState<PaisCodigo | ''>('');
  const navigate = useNavigate();
  const { activos, bloqueando: subsBloqueando, estadoAcceso, reintentar } = useSuscripciones();

  /** Crea el proyecto con el país elegido, lo deja como activo en localStorage y navega al área de trabajo; el guard `creating` evita el doble alta por doble clic. */
  async function handleCreate(name: string) {
    if (!name || creating || !esCodigoPais(pais)) return;
    setCreating(true);
    try {
      const codigo = codigoProyecto('CM');
      const proyecto = await createCmProyecto(codigo, name, pais);
      if (!proyecto) {
        devError('Error creando proyecto CM');
        return;
      }
      localStorage.setItem('cm_proyecto_activo_id', proyecto.id);
      localStorage.setItem('cm_proyecto_activo_nombre', proyecto.nombre);
      onClose();
      requestAnimationFrame(() => navigate(rutaManager(proyecto.id, undefined)));
    } catch (err) {
      devError('Error creando proyecto CM:', err);
    } finally {
      setCreating(false);
    }
  }

  if (!open) return null;

  if (subsBloqueando && (estadoAcceso === 'comprobando' || estadoAcceso === 'no_disponible')) {
    return (
      <VerificacionSuscripcionModal
        pendiente={estadoAcceso === 'comprobando'}
        onClose={onClose}
        reintentar={reintentar}
      />
    );
  }
  if (subsBloqueando && !activos.has('manage')) {
    return <SuscripcionInactivaModal modulo="CivilManager" onClose={onClose} />;
  }

  return (
    <NombreProyectoDialog
      open={open}
      titulo="Nuevo proyecto — Civil Manager"
      ariaLabel="Nuevo proyecto — Civil Manager"
      creating={creating}
      onCreate={(n) => void handleCreate(n)}
      extraValid={esCodigoPais(pais)}
      extra={
        <label htmlFor="cm-new-country">
          País del proyecto
          <select
            id="cm-new-country"
            className="project-create-dialog-select"
            value={pais}
            onChange={(e) => setPais(e.target.value as PaisCodigo | '')}
            disabled={creating}
          >
            <option value="">Selecciona un país</option>
            {PAISES_ADMITIDOS.map((c) => (
              <option key={c} value={c}>
                {NOMBRES_PAIS[c]}
              </option>
            ))}
          </select>
        </label>
      }
      onClose={onClose}
    />
  );
}
