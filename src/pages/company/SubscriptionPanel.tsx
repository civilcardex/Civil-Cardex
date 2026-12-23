// Panel de una suscripción empresarial: cupo, vigencia, asignación de puestos y miembros.
import { Link } from 'react-router';
import type { EquipoSuscripcion } from '../../lib/subscriptions/companyService.ts';
import {
  fechaVencimiento,
  type SuscripcionRow,
} from '../../lib/subscriptions/subscriptionsService.ts';
import { HistorialEquipo } from './TeamHistory.tsx';
import { TeamMemberTable } from './TeamMemberTable.tsx';
import { useTeamManagement } from './useTeamManagement.ts';

/** Panel del titular para UNA suscripción: muestra el cupo efectivo (el titular ocupa 1 puesto), la vigencia (`fecha_fin` y `proximo_cambio`) y qué miembros tienen asiento hoy frente a los excedentes por cupo.
 *  El rol de cada miembro (solo lectura/editor) es el permiso de edición y es distinto de tener asiento: sin asiento no hay acceso aunque el rol sea editor.
 *  Ej: cupo 5 con titular + 3 miembros con asiento → «4 de 5 puestos en uso · 1 libre». */
export function PanelSuscripcion({
  sus,
  titular,
  ejemplo,
}: {
  sus: SuscripcionRow;
  titular?: string;
  ejemplo?: EquipoSuscripcion;
}) {
  const {
    equipo,
    errorCarga,
    email,
    setEmail,
    permiso,
    setPermiso,
    alcanceId,
    correoId,
    recargar,
    operacion,
    aviso,
    bloqueado,
    nombre,
    miembros,
    cupo,
    excedentes,
    enUso,
    libres,
    proximosExcedentes,
    miembrosSinPuesto,
    asignar,
    cambiarRol,
    quitarPuesto,
  } = useTeamManagement({ sus, ejemplo });

  return (
    <section className="company-panel">
      <header className="flex items-center justify-between flex-wrap gap-2 mb-4">
        <div>
          <h2 className="company-panel-title">{nombre}</h2>
          {equipo && (
            <p className="company-panel-meta">
              {cupo > 0
                ? `${enUso} de ${cupo} puestos en uso · ${libres} libres · El titular ocupa 1`
                : 'Suscripción sin vigencia'}
              {equipo.fecha_fin &&
                ` · ${cupo > 0 ? 'Activo hasta' : 'Fecha de vencimiento'} ${fechaVencimiento(equipo.fecha_fin)}`}
            </p>
          )}
        </div>
        {!ejemplo && equipo && !errorCarga && (
          <Link
            to={`/pricing?modulo=${sus.modulo}&tipo=${cupo > 0 ? 'ampliacion' : 'renovacion'}`}
            className="company-btn company-btn-ghost company-btn-small"
          >
            {cupo > 0 ? 'Ampliar puestos' : 'Renovar suscripción'}
          </Link>
        )}
      </header>

      {equipo && (
        <>
          {excedentes > 0 && (
            <p role="status" className="company-aviso-box">
              {excedentes === 1
                ? '1 miembro quedó sin acceso'
                : `${excedentes} miembros quedaron sin acceso`}
              {cupo > 0 ? ' por cupo' : ''}
              {equipo.excedentes_desde
                ? ` desde el ${fechaVencimiento(equipo.excedentes_desde)}`
                : ''}
              .
            </p>
          )}
          {proximosExcedentes > 0 && equipo.proximo_cambio && (
            <p role="status" className="company-aviso-box">
              {equipo.cupo_siguiente === 0
                ? `El acceso del equipo vence el ${fechaVencimiento(equipo.proximo_cambio)}.`
                : `El cupo baja a ${equipo.cupo_siguiente} el ${fechaVencimiento(equipo.proximo_cambio)}. ${miembrosSinPuesto}`}
            </p>
          )}
          <form method="post" onSubmit={asignar} aria-describedby={alcanceId}>
            <p id={alcanceId} className="company-muted mb-2">
              El puesto da acceso a todos tus proyectos de {nombre}, incluidos los nuevos.
            </p>
            <fieldset className="company-form" disabled={bloqueado || libres === 0}>
              <legend className="sr-only">Asignar puesto en {nombre}</legend>
              <div className="company-email">
                <label htmlFor={correoId}>Correo del miembro</label>
                <input
                  id={correoId}
                  name="correo"
                  type="email"
                  autoComplete="off"
                  required
                  maxLength={200}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="company-input"
                />
              </div>
              <fieldset className="company-role-options">
                <legend>Rol del miembro</legend>
                <label>
                  <input
                    name="rol"
                    type="radio"
                    value="lectura"
                    checked={permiso === 'lectura'}
                    onChange={() => setPermiso('lectura')}
                  />
                  Solo lectura
                </label>
                <label>
                  <input
                    name="rol"
                    type="radio"
                    value="edicion"
                    checked={permiso === 'edicion'}
                    onChange={() => setPermiso('edicion')}
                  />
                  Editor
                </label>
              </fieldset>
              <button type="submit" className="company-btn">
                {operacion === 'asignar' ? 'Asignando…' : 'Asignar puesto'}
              </button>
            </fieldset>
          </form>
        </>
      )}
      {aviso && (
        <p role={aviso.ok ? 'status' : 'alert'} data-ok={aviso.ok} className="company-aviso">
          {aviso.texto}
        </p>
      )}
      {errorCarga && (
        <div className="mt-3">
          <p role="alert" className="company-aviso" data-ok="false">
            No pudimos cargar el equipo.
          </p>
          <button
            type="button"
            onClick={() => void recargar()}
            disabled={operacion !== null}
            className="company-btn company-btn-ghost mt-2"
          >
            Reintentar
          </button>
        </div>
      )}

      {!equipo && !errorCarga && (
        <p role="status" className="company-muted mt-3">
          Cargando miembros…
        </p>
      )}
      {equipo && !errorCarga && miembros.length === 0 && (
        <p className="company-muted mt-3">Aún no hay miembros asignados.</p>
      )}
      <TeamMemberTable
        miembros={miembros}
        cupo={cupo}
        operacion={operacion}
        bloqueado={bloqueado}
        onCambiarRol={cambiarRol}
        onQuitar={quitarPuesto}
      />
      {equipo && <HistorialEquipo equipo={equipo} titular={titular} />}
    </section>
  );
}
