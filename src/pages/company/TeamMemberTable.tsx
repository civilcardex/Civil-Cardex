// Tabla de miembros de un equipo: estado del asiento, permiso editable y retiro del puesto.
import type { MiembroEquipo } from '../../lib/subscriptions/companyService.ts';

/** Pinta la tabla de miembros con su estado de asiento, permiso (solo lectura/editor) y botón para quitar el puesto.
 *  Ej: un miembro sin asiento con cupo positivo muestra «Sin acceso por cupo»; vacío no renderiza nada. */
export function TeamMemberTable({
  miembros,
  cupo,
  operacion,
  bloqueado,
  onCambiarRol,
  onQuitar,
}: {
  miembros: MiembroEquipo[];
  cupo: number;
  operacion: string | null;
  bloqueado: boolean;
  onCambiarRol: (miembro: MiembroEquipo) => void;
  onQuitar: (miembro: MiembroEquipo) => void;
}) {
  if (miembros.length === 0) return null;
  return (
    <table className="company-table">
      <thead>
        <tr>
          <th scope="col">Miembro</th>
          <th scope="col">Permiso</th>
          <th scope="col">
            <span className="sr-only">Acciones</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {miembros.map((m) => (
          <tr key={m.user_id}>
            <td>
              {m.email}
              {!m.tiene_asiento && (
                <span className="company-seat-lost">
                  {cupo > 0 ? 'Sin acceso por cupo' : 'Sin suscripción vigente'}
                </span>
              )}
            </td>
            <td>
              {operacion === `rol:${m.user_id}` ? (
                <span className="company-check-label">Actualizando…</span>
              ) : (
                <fieldset className="company-role-options" disabled={bloqueado}>
                  <legend className="sr-only">Permiso de {m.email}</legend>
                  <label>
                    <input
                      type="radio"
                      name={`rol-${m.user_id}`}
                      value="lectura"
                      checked={!m.puede_editar}
                      onChange={() => onCambiarRol(m)}
                    />
                    Solo lectura
                  </label>
                  <label>
                    <input
                      type="radio"
                      name={`rol-${m.user_id}`}
                      value="edicion"
                      checked={m.puede_editar}
                      onChange={() => onCambiarRol(m)}
                    />
                    Editor
                  </label>
                </fieldset>
              )}
            </td>
            <td className="company-td-right">
              <button
                type="button"
                onClick={() => onQuitar(m)}
                disabled={bloqueado}
                aria-label={`Quitar puesto de ${m.email}`}
                className="company-btn company-btn-ghost company-btn-small"
              >
                {operacion === `retiro:${m.user_id}` ? 'Retirando…' : 'Quitar'}
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
