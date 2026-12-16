import { useEffect, useMemo } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { SITE_TARGET, enlaceAbsoluto } from '../lib/siteOrigins.ts';
import Navbar from '../components/Navbar.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import EstadoPago from '../components/subscriptions/EstadoPago.tsx';
import { leerPagoPendiente, limpiarPagoPendiente } from '../lib/subscriptions/pendingPayment.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { rutaPerfil } from '../lib/workspaceRoutes.ts';

/** Destino tras la bienvenida (ruta relativa, sin dominio): funciona igual en www y en app porque cada origen resuelve su propio /pricing y /perfil. Con `?ref=` sigue la orden; sin ella va al perfil. Ej: destinoBienvenida('REF-42') → `/pricing?ref=REF-42`. */
export function destinoBienvenida(referencia?: string): string {
  return referencia ? `/pricing?${new URLSearchParams({ ref: referencia })}` : rutaPerfil();
}

/** Vuelta del checkout de Paddle con ?ref=: muestra el mismo banner EstadoPago que /pricing, para ver la activación aquí aunque el webhook tarde.
 *  Sin ?ref= es bienvenida genérica al perfil. Ej: /welcome?ref=REF-42 → «Verificando tu pago… Referencia: REF-42». */
export default function WelcomePage() {
  usePageMeta('Gracias por tu compra', 'Consulta el estado de tu compra en CivilCardex.', true);
  const [params] = useSearchParams();
  const { search, hash } = useLocation();
  const { user, loading } = useAuth();
  const userId = user?.id ?? null;
  // Orden guardada localmente al abrir el checkout: nombra los módulos en el mensaje
  // aprobado. Si la referencia llegó de otro navegador, el banner funciona igual sin ella.
  // Se lee por cuenta (A-03): al hidratar la sesión cambia userId y el memo relee.
  const pendiente = useMemo(
    () => (loading ? null : leerPagoPendiente(undefined, userId)),
    [loading, userId],
  );
  const referencia = params.get('ref') || (SITE_TARGET === 'www' ? pendiente?.referencia : null);
  const ordenGuardada = pendiente?.referencia === referencia ? pendiente : null;
  const trasladar = SITE_TARGET === 'www' && !loading && !referencia;
  useEffect(() => {
    if (trasladar) window.location.replace(enlaceAbsoluto('app', '/welcome' + search + hash));
  }, [trasladar, search, hash]);
  if (trasladar || loading) return <p role="status">Consultando tu compra…</p>;
  // Solo si la guardada sigue siendo ESTA referencia: otra pestaña pudo guardar B mientras
  // esta página resuelve o descarta A (y ?ref=A debe mostrarse aunque B ya estuviera guardada).
  const limpiarOrden = () => {
    if (referencia) limpiarPagoPendiente(userId, referencia);
  };
  const destino = destinoBienvenida(referencia ?? undefined);

  return (
    <div className="landing-root pricing-root">
      <Navbar />
      <main className="container mx-auto px-6 py-28 text-center">
        <h1 className="pricing-title text-primary">Gracias por tu compra</h1>
        {referencia ? (
          <>
            <div className="mt-8">
              <EstadoPago
                /* key por referencia (F3): remontar limpio al cambiar de orden. */
                key={referencia}
                referencia={referencia}
                orden={ordenGuardada}
                onResuelta={limpiarOrden}
                onDescartar={limpiarOrden}
                mostrarEnlacePerfil
              />
            </div>
            <p className="mx-auto mt-4 max-w-md text-on-surface-variant text-[13px]">
              También puedes seguir el estado desde /pricing o en la sección «Mis pagos» de tu
              perfil.
            </p>
          </>
        ) : (
          <>
            <p className="mx-auto mt-4 max-w-md text-on-surface-variant">
              Puedes consultar el estado de la activación de tus módulos en CivilCardex.
            </p>
            <Link
              to={destino}
              data-destacado="true"
              className="pricing-plan-cta mt-8 inline-block px-6 py-3 font-bold"
            >
              Ir a mi perfil
            </Link>
          </>
        )}
      </main>
    </div>
  );
}
