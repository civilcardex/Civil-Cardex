import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { CATALOGO, SUSCRIPCIONES_ACTIVAS } from '../lib/subscriptions/catalog.ts';
import {
  asignarPuestoEquipo,
  leerEquipo,
  type CambioEquipo,
  type EquipoSuscripcion,
  type MiembroEquipo,
} from '../lib/subscriptions/companyService.ts';
import {
  cambiarPermisoMiembro,
  EV_SUSCRIPCIONES,
  fechaVencimiento,
  quitarPuesto,
  type SuscripcionRow,
} from '../lib/subscriptions/subscriptionsService.ts';
import { useSuscripciones } from '../hooks/useSubscriptions.ts';
import { devError } from '../utils/devError.ts';

const MSG_ERROR: Record<string, string> = {
  usuario_no_encontrado:
    'No existe una cuenta con ese correo. El usuario debe registrarse primero.',
  sin_puestos_disponibles: 'No hay puestos libres. Puedes ampliar el cupo de este módulo.',
  ya_es_miembro: 'Ese correo ya es miembro del equipo.',
  no_puedes_asignarte: 'Ya tienes el puesto del titular.',
  suscripcion_vencida: 'Tu suscripción está vencida. Renuévala para asignar puestos.',
  no_autenticado: 'Tu sesión expiró. Vuelve a entrar e intenta de nuevo.',
  miembro_no_encontrado: 'Ese miembro ya no está en el equipo. Actualiza la lista.',
  email_invalido: 'Correo inválido.',
  permiso_requerido: 'Elige un rol para el miembro del equipo.',
  no_autorizado: 'Solo el titular puede administrar este equipo.',
};

const nombreRol = (edita: boolean | null) => (edita ? 'Editor' : 'Solo lectura');
const formatoHistorial = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  dateStyle: 'short',
  timeStyle: 'short',
});

/** Historial de cambios de puestos (asignación, retiro y cambio de rol) con fecha en hora de Bogotá: el correo sale del estado actual si el cambio no guardó el suyo (miembro ya retirado). */
function HistorialEquipo({ equipo, titular }: { equipo: EquipoSuscripcion; titular?: string }) {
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

/** Panel del titular para UNA suscripción: muestra el cupo efectivo (el titular ocupa 1 puesto), la vigencia (`fecha_fin` y `proximo_cambio`) y qué miembros tienen asiento hoy frente a los excedentes por cupo.
 *  El rol de cada miembro (solo lectura/editor) es el permiso de edición y es distinto de tener asiento: sin asiento no hay acceso aunque el rol sea editor.
 *  Ej: cupo 5 con titular + 3 miembros con asiento → «4 de 5 puestos en uso · 1 libre». */
function PanelSuscripcion({
  sus,
  titular,
  ejemplo,
}: {
  sus: SuscripcionRow;
  titular?: string;
  ejemplo?: EquipoSuscripcion;
}) {
  const [equipo, setEquipo] = useState<EquipoSuscripcion | null>(ejemplo ?? null);
  const [errorCarga, setErrorCarga] = useState(false);
  const [email, setEmail] = useState('');
  const [permiso, setPermiso] = useState<'lectura' | 'edicion'>('lectura');
  const [aviso, setAviso] = useState<{ texto: string; ok: boolean } | null>(null);
  const [operacion, setOperacion] = useState<string | null>(null);
  const carga = useRef(0);
  const ocupada = useRef(false);
  const alcanceId = useId();
  const correoId = useId();

  const recargar = useCallback(async () => {
    if (ejemplo) return;
    const intento = ++carga.current;
    try {
      const { data, error } = await leerEquipo(sus.id);
      if (intento !== carga.current) return;
      if (!data || error) throw new Error(error?.message ?? 'equipo_sin_datos');
      setEquipo(data);
      setErrorCarga(false);
    } catch (error) {
      if (intento !== carga.current) return;
      devError('equipo_suscripcion:', error);
      setErrorCarga(true);
    }
  }, [ejemplo, sus.id]);

  useEffect(() => {
    if (ejemplo) return;
    let vigente = true;
    queueMicrotask(() => {
      if (vigente) void recargar();
    });
    window.addEventListener('focus', recargar);
    window.addEventListener(EV_SUSCRIPCIONES, recargar);
    return () => {
      vigente = false;
      carga.current += 1;
      window.removeEventListener('focus', recargar);
      window.removeEventListener(EV_SUSCRIPCIONES, recargar);
    };
  }, [ejemplo, recargar, sus.fecha_fin, sus.puestos, sus.estado]);

  const proximoCambio = equipo?.proximo_cambio ?? equipo?.fecha_fin;
  useEffect(() => {
    if (ejemplo || !proximoCambio) return;
    const fecha = Date.parse(proximoCambio);
    let timer: number;
    function programar() {
      const espera = fecha - Date.now();
      if (espera <= 0) {
        void recargar();
        return;
      }
      timer = window.setTimeout(programar, Math.min(espera, 2_147_483_647));
    }
    if (fecha > Date.now()) programar();
    return () => window.clearTimeout(timer);
  }, [ejemplo, proximoCambio, recargar]);

  const nombre = CATALOGO.find((m) => m.id === sus.modulo)?.nombre ?? sus.modulo;
  const miembros = equipo?.miembros ?? [];
  const cupo = equipo?.cupo ?? 0;
  const activos = miembros.filter((m) => m.tiene_asiento).length;
  const excedentes = miembros.length - activos;
  const enUso = Number(cupo > 0) + activos;
  const libres = Math.max(0, cupo - enUso);
  const proximosExcedentes = Math.max(
    0,
    activos - Math.max(0, (equipo?.cupo_siguiente ?? cupo) - 1),
  );
  const miembrosSinPuesto =
    proximosExcedentes === 1
      ? 'El miembro asignado más recientemente perderá el puesto.'
      : `Los ${proximosExcedentes} miembros asignados más recientemente perderán el puesto.`;
  const bloqueado = Boolean(ejemplo) || operacion !== null || errorCarga;

  /** Ejecuta UNA operación de equipo a la vez (guard `ocupada`): ante error muestra el mensaje mapeado de MSG_ERROR; tras éxito o fallo incierto recarga el equipo para pintar el estado real del servidor. */
  async function modificar(
    clave: string,
    solicitud: () => Promise<{ error: { message: string } | null }>,
    exito: string,
    alConfirmar?: () => void,
  ) {
    if (bloqueado || ocupada.current) return;
    ocupada.current = true;
    setOperacion(clave);
    setAviso(null);
    try {
      const { error } = await solicitud();
      if (error) {
        setAviso({
          texto: MSG_ERROR[error.message] ?? 'No se pudo completar la operación. Intenta de nuevo.',
          ok: false,
        });
        return;
      }
      alConfirmar?.();
      setAviso({ texto: exito, ok: true });
      await recargar();
    } catch (error) {
      devError('equipo: cambio de puesto:', error);
      setAviso({
        texto: 'No se pudo confirmar la operación. Actualiza el equipo y vuelve a intentarlo.',
        ok: false,
      });
      await recargar();
    } finally {
      ocupada.current = false;
      setOperacion(null);
    }
  }

  /** Asigna un puesto por correo (solo cuentas ya registradas) con el rol elegido — solo lectura por defecto — y solo si hay puestos libres; la validación final la hace el servidor. */
  function asignar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const correo = email.trim();
    if (!correo || libres === 0) return;
    const edita = permiso === 'edicion';
    void modificar(
      'asignar',
      () => asignarPuestoEquipo(sus.id, correo, edita),
      `Puesto asignado con rol ${nombreRol(edita).toLowerCase()}.`,
      () => {
        setEmail('');
        setPermiso('lectura');
      },
    );
  }

  function cambiarRol(miembro: MiembroEquipo) {
    const edita = !miembro.puede_editar;
    void modificar(
      `rol:${miembro.user_id}`,
      () => cambiarPermisoMiembro(sus.id, miembro.user_id, edita),
      `Rol de ${miembro.email} actualizado a ${nombreRol(edita).toLowerCase()}.`,
    );
  }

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
      {miembros.length > 0 && (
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
                  <label className="company-check-label inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={m.puede_editar}
                      onChange={() => cambiarRol(m)}
                      disabled={bloqueado}
                      aria-label={`Puede editar — ${m.email}`}
                    />
                    {operacion === `rol:${m.user_id}` ? 'Actualizando…' : nombreRol(m.puede_editar)}
                  </label>
                </td>
                <td className="company-td-right">
                  <button
                    type="button"
                    onClick={() =>
                      void modificar(
                        `retiro:${m.user_id}`,
                        () => quitarPuesto(sus.id, m.user_id),
                        `Puesto de ${m.email} retirado.`,
                      )
                    }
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
      )}
      {equipo && <HistorialEquipo equipo={equipo} titular={titular} />}
    </section>
  );
}

function miembroEjemplo(user_id: string, email: string, puede_editar: boolean): MiembroEquipo {
  return { user_id, email, puede_editar, asignado_en: '', tiene_asiento: true };
}

const fechaEjemplo = new Date(Date.now() + 86_400_000 * 300).toISOString();
const EJEMPLOS: { sus: SuscripcionRow; equipo: EquipoSuscripcion }[] = [
  {
    sus: { id: -1, modulo: 'flow', periodo: 'anual', estado: 'activa', fecha_fin: fechaEjemplo },
    equipo: {
      cupo: 5,
      fecha_fin: fechaEjemplo,
      fin_ampliacion: null,
      miembros: [
        miembroEjemplo('u1', 'ana@constructora.com', true),
        miembroEjemplo('u2', 'luis@constructora.com', false),
      ],
    },
  },
  {
    sus: {
      id: -2,
      modulo: 'manage',
      periodo: 'semestral',
      estado: 'activa',
      fecha_fin: fechaEjemplo,
    },
    equipo: {
      cupo: 2,
      fecha_fin: fechaEjemplo,
      fin_ampliacion: null,
      miembros: [miembroEjemplo('u3', 'maria@constructora.com', true)],
    },
  },
];

/** Gestiona los puestos por módulo. Ej: un titular asigna un puesto de Civil Flow en solo lectura. */
export default function CompanyPage() {
  usePageMeta(
    'Equipo',
    'Administra los puestos y permisos de tus planes empresariales CivilCardex.',
  );
  const { user } = useAuth();
  const { rows, loading, errorFilas, reintentar } = useSuscripciones();
  const planes = user ? rows.filter((r) => r.user_id === user.id) : [];

  return (
    <div className="container mx-auto px-6 py-10 company-wrap">
      <h1 className="company-title">Equipo</h1>
      <p className="company-lead company-lead-real">
        Asigna puestos por correo a personas con cuenta registrada y elige quién puede editar.
      </p>
      {!SUSCRIPCIONES_ACTIVAS ? (
        <>
          <p role="status" className="company-aviso-box">
            Vista de ejemplo · Suscripciones desactivadas
          </p>
          <div className="company-grid">
            {EJEMPLOS.map(({ sus, equipo }) => (
              <PanelSuscripcion key={sus.id} sus={sus} ejemplo={equipo} />
            ))}
          </div>
        </>
      ) : loading ? (
        <p role="status" className="company-muted">
          Cargando suscripciones…
        </p>
      ) : errorFilas ? (
        <div className="company-empty-box">
          <p role="alert" className="company-aviso" data-ok="false">
            No pudimos cargar tus suscripciones.
          </p>
          <button type="button" onClick={reintentar} className="company-btn company-cta">
            Reintentar
          </button>
        </div>
      ) : planes.length === 0 ? (
        <div className="company-empty-box">
          <p className="company-muted">Tus suscripciones aparecerán aquí cuando compres un plan.</p>
          <Link to="/pricing" className="company-btn company-cta">
            Ver planes
          </Link>
        </div>
      ) : (
        <div className="company-grid">
          {planes.map((sus) => (
            <PanelSuscripcion
              key={`${user?.id}:${sus.id}`}
              sus={sus}
              titular={user?.email ?? undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}
