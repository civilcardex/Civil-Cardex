// Estado y acciones del equipo de una suscripción: lectura, recarga, asignación, rol y retiro.
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CATALOGO } from '../../lib/subscriptions/catalog.ts';
import {
  asignarPuestoEquipo,
  leerEquipo,
  type EquipoSuscripcion,
  type MiembroEquipo,
} from '../../lib/subscriptions/companyService.ts';
import {
  cambiarPermisoMiembro,
  EV_SUSCRIPCIONES,
  quitarPuesto as quitarPuestoEquipo,
  type SuscripcionRow,
} from '../../lib/subscriptions/subscriptionsService.ts';
import { devError } from '../../utils/devError.ts';
import { useTeamMembers } from '../useTeamMembers.ts';

/** Nombre visible de un permiso de equipo: `true` = Editor, `false`/`null` = Solo lectura.
 *  Ej: `nombreRol(false)` → «Solo lectura». */
export const nombreRol = (edita: boolean | null) => (edita ? 'Editor' : 'Solo lectura');

/** Orquesta el equipo de UNA suscripción: lee, recarga, asigna, cambia rol y retira puestos usando `useTeamMembers`.
 *  Reacciona al foco de la ventana y a `EV_SUSCRIPCIONES`, y recalcula la vigencia al llegar el próximo cambio.
 *  Ej: cupo 5 con titular + 2 miembros con asiento → `libres = 2`. */
export function useTeamManagement({
  sus,
  ejemplo,
}: {
  sus: SuscripcionRow;
  ejemplo?: EquipoSuscripcion;
}) {
  const [equipo, setEquipo] = useState<EquipoSuscripcion | null>(ejemplo ?? null);
  const [errorCarga, setErrorCarga] = useState(false);
  const [email, setEmail] = useState('');
  const [permiso, setPermiso] = useState<'lectura' | 'edicion'>('lectura');
  const carga = useRef(0);
  const alcanceId = useId();
  const correoId = useId();

  /** Relee el equipo de la suscripción si la petición sigue siendo la última lanzada. Ej: un fallo marca `errorCarga` para mostrar reintento. */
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
  const { operacion, aviso, modificar, bloqueado } = useTeamMembers({
    bloqueadoBase: Boolean(ejemplo) || errorCarga,
    recargar,
  });

  /** Asigna un puesto por correo (solo cuentas ya registradas) con el rol elegido —solo lectura por defecto— y solo si hay puestos libres.
   *  La validación final la hace el servidor, así la pantalla no da por asignado algo que él rechazó.
   *  Ej: con el cupo lleno no envía nada aunque haya un correo válido escrito. */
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

  /** Cambia el rol del miembro al opuesto (lectura ↔ edición). Ej: un Editor pasa a Solo lectura. */
  function cambiarRol(miembro: MiembroEquipo) {
    const edita = !miembro.puede_editar;
    void modificar(
      `rol:${miembro.user_id}`,
      () => cambiarPermisoMiembro(sus.id, miembro.user_id, edita),
      `Rol de ${miembro.email} actualizado a ${nombreRol(edita).toLowerCase()}.`,
    );
  }

  /** Retira el puesto de un miembro del equipo. Ej: quitar a ana@constructora.com libera su asiento. */
  function quitarPuesto(miembro: MiembroEquipo) {
    void modificar(
      `retiro:${miembro.user_id}`,
      () => quitarPuestoEquipo(sus.id, miembro.user_id),
      `Puesto de ${miembro.email} retirado.`,
    );
  }

  return {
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
  };
}
