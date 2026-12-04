import { createContext, useContext, useState, type ReactNode } from 'react';
import { usePuedeEditar } from '../../../components/shared/WriteGuard.tsx';

/** Modo edición por pestaña: false = solo lectura, true = editable. */
interface EditCtxVal {
  editing: boolean;
  setEditing: (v: boolean) => void;
}
const EditLockCtx = createContext<EditCtxVal | null>(null);

/** Provider del modo edición de una pestaña. dim: opaca el contenido en solo lectura.
 *  Con acceso de solo lectura (WriteGuard) la edición queda apagada aunque el botón
 *  EDITAR hubiera estado encendido antes de perder el permiso. */
export function EditableSection({ children, dim = true }: { children: ReactNode; dim?: boolean }) {
  const puedeEditar = usePuedeEditar();
  const [editing, setEditing] = useState(false);
  const efectivo = editing && puedeEditar;
  return (
    <EditLockCtx.Provider value={{ editing: efectivo, setEditing }}>
      {dim ? (
        <div className="cm-dim" data-on={efectivo ? 'true' : 'false'}>
          {children}
        </div>
      ) : (
        children
      )}
    </EditLockCtx.Provider>
  );
}

/** Lee el modo edición de la pestaña (true si no hay provider Y la cuenta puede editar).
 *  Ej: una celda se deshabilita cuando useEditable() es false. */
export function useEditable(): boolean {
  const puedeEditar = usePuedeEditar();
  return (useContext(EditLockCtx)?.editing ?? true) && puedeEditar;
}

/** Botón EDITAR/LISTO; vive dentro de un EditableSection (usa su estado). En solo lectura
 *  queda deshabilitado con el motivo en el título. */
function EditToggleBtn(): React.JSX.Element {
  const ctx = useContext(EditLockCtx);
  const puedeEditar = usePuedeEditar();
  if (!ctx) return <></>;
  return (
    <button
      type="button"
      className={ctx.editing ? 'cm-btn cm-btn-ok' : 'cm-btn cm-btn-primary'}
      disabled={!puedeEditar}
      title={puedeEditar ? undefined : 'Solo lectura: tu cuenta no tiene permiso de edición.'}
      onClick={(event) => {
        // Un toque no mueve el foco al botón en todos los navegadores. Confirma la
        // celda enfocada antes de desmontar los controles al volver a solo lectura.
        const focused = document.activeElement;
        if (ctx.editing && focused instanceof HTMLElement && focused !== event.currentTarget) {
          focused.blur();
        }
        ctx.setEditing(!ctx.editing);
      }}
    >
      {ctx.editing ? 'Listo' : 'Editar'}
    </button>
  );
}

/** Envoltorio que opaca su contenido en solo lectura (para sub-paneles). */
export function DimEnLectura({ children }: { children: ReactNode }) {
  const editable = useEditable();
  return (
    <div className="cm-dim" data-on={editable ? 'true' : 'false'}>
      {children}
    </div>
  );
}

/** Encabezado de tabla con icono y botón Editar/Listo. Ej.: `proyectos.svg` usa el recurso vectorial existente. */
export function TableHeader({ title, icon }: { title: string; icon?: string }) {
  return (
    <div className="cm-modal-head cm-head-row">
      <span className="cm-head-title">
        {icon && (
          <img
            src={`/iconos_civilmanager/${icon.endsWith('.svg') ? icon : `${icon}.webp`}`}
            alt=""
            width={30}
            height={30}
            className="cm-head-icon"
            loading="lazy"
          />
        )}
        {title}
      </span>
      <EditToggleBtn />
    </div>
  );
}
