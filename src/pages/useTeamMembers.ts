import { useRef, useState } from 'react';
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

/** Gestiona las operaciones del equipo (asignar, cambiar rol, retirar) para que la pantalla refleje la respuesta del servidor.
 *  Una a la vez (guard `ocupada`), aviso mapeado por código de error y recarga tras éxito o fallo incierto.
 *  Ej: si cambiar el rol es rechazado, el miembro conserva su rol anterior y se muestra el mensaje. */
export function useTeamMembers(params: { bloqueadoBase: boolean; recargar: () => Promise<void> }): {
  operacion: string | null;
  aviso: { texto: string; ok: boolean } | null;
  bloqueado: boolean;
  modificar: (
    clave: string,
    solicitud: () => Promise<{ error: { message: string } | null }>,
    exito: string,
    alConfirmar?: () => void,
  ) => Promise<void>;
} {
  const { bloqueadoBase, recargar } = params;
  const [aviso, setAviso] = useState<{ texto: string; ok: boolean } | null>(null);
  const [operacion, setOperacion] = useState<string | null>(null);
  const ocupada = useRef(false);
  const bloqueado = bloqueadoBase || operacion !== null;

  /** Ejecuta una operación de equipo a la vez (guard `ocupada`): si ya hay otra en curso o la pantalla está bloqueada, no hace nada.
   *  Ante un error devuelto muestra el mensaje mapeado por código; tras éxito o fallo incierto recarga el equipo para pintar el estado real del servidor.
   *  Ej: llamar `modificar` dos veces seguidas ejecuta solo la primera solicitud. */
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

  return { operacion, aviso, bloqueado, modificar };
}
