import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { clearLocalWorkspace } from '../../modules/civilflow/services/workspaceReset.ts';

/**
 * Cierre de sesión con confirmación: borra la marca "no recordar", limpia el WORKSPACE local
 * (dibujo, proyecto activo) para que el siguiente usuario del equipo no lo lea, y firma la
 * salida en Supabase Auth. Ej: confirmarLogout() deja confirmLogout en false y navega a '/'.
 */
export function useProfileLogout(navigate: (to: string) => void) {
  const [confirmLogout, setConfirmLogout] = useState(false);

  async function confirmarLogout() {
    setConfirmLogout(false);
    if (!supabase) return;
    // Logout manual = recordar siempre la próxima (la marca solo vive si el
    // usuario desmarcó "Recordarme" al entrar y NO pasó por este botón).
    localStorage.removeItem('civilflow_no_recordar');
    // Se borra el WORKSPACE local (dibujo completo del plano, conteos, hidros,
    // proyecto activo): sin esto, el proyecto anterior queda legible en el
    // navegador para el siguiente usuario que inicie sesión en este equipo.
    // limpiarCuentaYPagos: el logout también borra la marca de login y los pagos
    // pendientes (contrato de siempre); abrir un proyecto nunca los toca.
    clearLocalWorkspace({ limpiarCuentaYPagos: true });
    try {
      await supabase.auth.signOut();
    } finally {
      navigate('/');
    }
  }

  return { confirmLogout, setConfirmLogout, confirmarLogout };
}
