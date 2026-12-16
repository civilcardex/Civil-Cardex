import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from '../context/AuthContext.tsx';
import { CargandoProyecto } from '../modules/civilflow/components/shared/LoadingProject';
import { guardarIntencionNavegacion } from '../lib/siteOrigins.ts';

/** Puerta de rutas con sesión: mientras carga muestra pantalla (nunca null, evita página
 *  en blanco); sin sesión guarda la intención (ruta+query+hash validada) y va a /login.
 *  Ej: loading=true → «Comprobando sesión…»; sin user → /login con retorno a la vista pedida. */
export function ProtectedRoute() {
  const { user, loading } = useAuth();
  const { pathname, search, hash } = useLocation();

  if (loading) return <CargandoProyecto texto="Comprobando sesión…" />;
  if (!user) {
    guardarIntencionNavegacion(`${pathname}${search}${hash}`);
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}
