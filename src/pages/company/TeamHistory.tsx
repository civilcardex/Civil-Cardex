// Historial de cambios de puestos del equipo, con fecha en hora de Bogotá.
import type { CambioEquipo, EquipoSuscripcion } from '../../lib/subscriptions/companyService.ts';
import { nombreRol } from './useTeamManagement.ts';

const formatoHistorial = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  dateStyle: 'short',
  timeStyle: 'short',
});

/** Muestra el historial de cambios de puestos (asignación, retiro y cambio de rol) con fecha en hora de Bogotá, para que el titular pueda revisar qué pasó y cuándo.
 *  Ej: un retiro sin correo guardado, con la persona ya fuera de la lista actual, se muestra como «Miembro retirado». */
export function HistorialEquipo({
  equipo,
  titular,
}: {
  equipo: EquipoSuscripcion;
  titular?: string;
}) {
  if (!equipo.historial?.length) return null;
  const emails = new Map(equipo.miembros.map((m) => [m.user_id, m.email]));
  const acciones: Record<CambioEquipo['evento'], string> = {
    asignacion: 'Puesto asignado',
    retiro: 'Puesto retirado',
    cambio_rol: 'Rol actualizado',
  };
  return (
    <details className="mt-4">
      <summary className="cursor-pointer">Historial de cambios</summary>
      <ol className="mt-2 space-y-2">
        {equipo.historial.map((cambio) => (
          <li key={cambio.id}>
            {acciones[cambio.evento]} ·{' '}
            {cambio.miembro_email ?? emails.get(cambio.miembro_id) ?? 'Miembro retirado'}
            {cambio.evento !== 'asignacion' && ` · ${nombreRol(cambio.rol_anterior)}`}
            {cambio.evento === 'cambio_rol' && ' → '}
            {cambio.evento === 'asignacion' && ' · '}
            {cambio.evento !== 'retiro' && nombreRol(cambio.rol_nuevo)}
            <br />
            <span className="company-muted">
              {titular ?? 'Titular'} ·{' '}
              <time dateTime={cambio.creado_en}>
                {formatoHistorial.format(new Date(cambio.creado_en))}
              </time>{' '}
              (hora de Bogotá)
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}
