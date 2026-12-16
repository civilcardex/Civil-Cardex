import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { verificarAccesoModulo } from '../../lib/subscriptions/subscriptionsService.ts';
import type { ModuloId } from '../../lib/subscriptions/catalog.ts';

interface Props {
  bloqueando: boolean;
  onAbrir: (modulo: ModuloId) => void;
}

/** Retoma la creación desde www en la sesión de app. Ej: /proyectos?crear=manage abre el diálogo sin crear registros. */
export function ProjectCreationIntent({ bloqueando, onAbrir }: Props) {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);
  const modulo = new URLSearchParams(search).get('crear');

  useEffect(() => {
    if (modulo !== 'flow' && modulo !== 'manage') return;
    let activo = true;
    async function comprobar(id: ModuloId) {
      const acceso = await (bloqueando ? verificarAccesoModulo(id).catch(() => null) : true);
      if (!activo) return;
      if (acceso === null) {
        setError(true);
        return;
      }
      if (!acceso) {
        navigate(`/pricing?modulo=${id}`, { replace: true });
        return;
      }
      const params = new URLSearchParams(search);
      params.delete('crear');
      navigate({ pathname, search: params.toString(), hash }, { replace: true });
      onAbrir(id);
    }
    void comprobar(modulo);
    return () => {
      activo = false;
    };
  }, [bloqueando, intento, modulo, navigate, onAbrir, pathname, search, hash]);

  if (!error || (modulo !== 'flow' && modulo !== 'manage')) return null;
  return (
    <p role="alert">
      No pudimos comprobar tu suscripción.{' '}
      <button
        type="button"
        className="underline"
        onClick={() => {
          setError(false);
          setIntento((n) => n + 1);
        }}
      >
        Reintentar
      </button>
    </p>
  );
}
