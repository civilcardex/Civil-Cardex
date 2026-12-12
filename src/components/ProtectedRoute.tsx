import { Navigate, Outlet } from 'react-router';
import { useAuth } from '../context/AuthContext.tsx';
import { CargandoProyecto } from '../modules/civilflow/components/shared/LoadingProject';

/** Puerta de rutas con sesión: mientras carga muestra pantalla (nunca null, evita página
 *  en blanco); sin sesión redirige a /login y con sesión deja pasar al Outlet.
 *  Ej: loading=true → «Comprobando sesión…»; sin user → /login. */
export function ProtectedRoute() {
  const { user, loading } = useAuth();

  if (loading) return <CargandoProyecto texto="Comprobando sesión…" />;
  if (!user) return <Navigate to="/login" replace />;
  return <Outlet />;
}
