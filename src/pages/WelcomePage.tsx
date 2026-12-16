import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import Navbar from '../components/Navbar.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import EstadoPago from '../components/subscriptions/EstadoPago.tsx';
import { leerPagoPendiente, limpiarPagoPendiente } from '../lib/subscriptions/pendingPayment.ts';
import { useAuth } from '../context/AuthContext.tsx';

/** Vuelta del checkout de Paddle con ?ref=: muestra el mismo banner EstadoPago que /pricing, para ver la activación aquí aunque el webhook tarde.
 *  Sin ?ref= es bienvenida genérica al perfil. Ej: /welcome?ref=REF-42 → «Verificando tu pago… Referencia: REF-42». */
export default function WelcomePage() {
  usePageMeta('Gracias por tu compra', 'Consulta el estado de tu compra en CivilCardex.', true);
  const [params] = useSearchParams();
  const referencia = params.get('ref');
  const { user } = useAuth();
  const userId = user?.id ?? null;
  // Orden guardada localmente al abrir el checkout: nombra los módulos en el mensaje
  // aprobado. Si la referencia llegó de otro navegador, el banner funciona igual sin ella.
  // Se lee por cuenta (A-03): al hidratar la sesión cambia userId y el memo relee.
  const ordenGuardada = useMemo(() => {
    if (!referencia) return null;
    const p = leerPagoPendiente(undefined, userId);
    return p?.referencia === referencia ? p : null;
  }, [referencia, userId]);
  // Solo si la guardada sigue siendo ESTA referencia: otra pestaña pudo guardar B mientras
  // esta página resuelve o descarta A (y ?ref=A debe mostrarse aunque B ya estuviera guardada).
  const limpiarOrden = () => {
    if (referencia) limpiarPagoPendiente(userId, referencia);
  };
  const destino = referencia ? `/pricing?${new URLSearchParams({ ref: referencia })}` : '/perfil';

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
