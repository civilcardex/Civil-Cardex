import { useEffect, useState, type KeyboardEvent } from 'react';
import { supabase } from '../../lib/supabase';
import { devError } from '../../utils/devError.ts';
import { fetchPerfil as traerPerfil, savePerfil } from '../../lib/profile/profileService.ts';

/** Forma del perfil editable (los mismos 5 campos que guarda el RPC (Remote Procedure Call, función de la BD que se invoca por nombre) save_perfil). */
export type PerfilState = {
  nombre: string;
  apellido: string;
  profesion: string;
  matricula: string;
  telefono: string;
};

/** Subconjunto del usuario de Supabase Auth que el hook necesita. Ej: { id: 'uuid', email: 'ana@x.com' }. */
export type ProfileUser = {
  id: string;
  email?: string;
};

interface UseProfileDataArgs {
  user: ProfileUser | null;
}

/**
 * Datos personales del perfil + la edición inline de cada campo: trae el perfil de la BD
 * al montar (con reintento si el JWT (JSON Web Token, la sesión firmada) venció) y guarda
 * campo a campo. Ej: handleEditStart('telefono') abre el editor con el valor actual.
 */
export function useProfileData({ user }: UseProfileDataArgs) {
  const [perfil, setPerfil] = useState<PerfilState>({
    nombre: '',
    apellido: '',
    profesion: '',
    matricula: '',
    telefono: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [editField, setEditField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  /** Error del guardado inline: con error se mantiene el editor abierto para no perder el borrador. */
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    async function fetchPerfil() {
      if (!supabase || !user) {
        setLoading(false);
        return;
      }
      try {
        // 401 con JWT vencido/futuro (reloj desfasado o token justo expirado): un refresh
        // de sesión + un reintento lo resuelve sin mostrar error (orig. usuario consola).
        const queryPerfil = () => traerPerfil(user.id);
        let { data, error } = await queryPerfil();
        if (error && (error as unknown as { status?: number }).status === 401) {
          try {
            await supabase.auth.refreshSession();
          } catch {
            /* ignore */
          }
          ({ data, error } = await queryPerfil());
        }
        if (ignore) return;
        if (error) {
          devError('Error cargando perfil:', error.message);
          return;
        }
        if (data) {
          setPerfil({
            nombre: data.nombre || '',
            apellido: data.apellido || '',
            profesion: data.profesion || '',
            matricula: data.matricula || '',
            telefono: data.telefono || '',
          });
        }
      } catch (err) {
        if (!ignore) devError('Error:', err);
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    fetchPerfil();
    return () => {
      ignore = true;
    };
  }, [user]);

  function handleEditStart(field: string) {
    setEditError(null);
    setEditField(field);
    setEditValue((perfil as Record<string, string>)[field] || '');
  }

  function handleEditCancel() {
    setEditField(null);
    setEditValue('');
    setEditError(null);
  }

  /** Guarda el campo en edición mandando el perfil COMPLETO: save_perfil (RPC: llamada a procedimiento remoto en Supabase) hace upsert del conjunto y un campo omitido se rescribiría a NULL. Si falla, el editor queda abierto con el borrador intacto. */
  async function handleEditSave(field: string) {
    if (editValue === (perfil as Record<string, string>)[field]) {
      handleEditCancel();
      return;
    }
    setSaving(field);
    setEditError(null);
    let guardado = false;
    try {
      // save_perfil (RPC SECURITY DEFINER) hace upsert del CONJUNTO editable completo —
      // hay que mandar el perfil entero o los campos omitidos se rescriben a NULL.
      const { error } = await savePerfil({
        ...perfil,
        email: user?.email,
        [field]: editValue,
      });
      if (error) {
        devError('Error guardando:', error.message);
        setEditError(error.message || 'No se pudo guardar. Intenta de nuevo.');
        return;
      }
      setPerfil((prev) => ({ ...prev, [field]: editValue }));
      guardado = true;
    } catch (err) {
      devError('Error:', err);
      setEditError('No se pudo guardar. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setSaving(null);
      if (guardado) {
        setEditField(null);
        setEditValue('');
      }
    }
  }

  function handleEditKeyDown(e: KeyboardEvent, field: string) {
    if (e.key === 'Enter') handleEditSave(field);
    if (e.key === 'Escape') handleEditCancel();
  }

  const nombreCompleto = [perfil.nombre, perfil.apellido].filter(Boolean).join(' ');

  return {
    perfil,
    loading,
    saving,
    editField,
    editValue,
    setEditValue,
    editError,
    nombreCompleto,
    handleEditStart,
    handleEditCancel,
    handleEditSave,
    handleEditKeyDown,
  };
}
