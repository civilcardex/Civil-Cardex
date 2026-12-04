import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import Navbar from '../components/Navbar.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import EstadoPago from '../components/subscriptions/EstadoPago.tsx';
import { leerPagoPendiente, limpiarPagoPendiente } from '../lib/subscriptions/pendingPayment.ts';

/** Pantalla de vuelta del checkout (successUrl de Paddle con ?ref=): muestra el MISMO banner
 *  de estado que /pricing (EstadoPago) para que la activación se vea aquí mismo — el webhook
 *  puede tardar y antes el usuario tenía que saltar a /pricing para enterarse. Sin ?ref= es
 *  la bienvenida genérica con enlace al perfil. Ej: /welcome?ref=REF-42 → «Verificando tu
 *  pago… Referencia: REF-42» y, al aprobarse, «¡Pago aprobado! … Activo hasta …». */
export default function WelcomePage() {
  usePageMeta('Gracias por tu compra', 'Consulta el estado de tu compra en CivilCardex.', true);
  const [params] = useSearchParams();
  const referencia = params.get('ref');
  // Orden guardada localmente al abrir el checkout: nombra los módulos en el mensaje
  // aprobado. Si la referencia llegó de otro navegador, el banner funciona igual sin ella.
  const ordenGuardada = useMemo(() => {
    if (!referencia) return null;
    const p = leerPagoPendiente();
    return p?.referencia === referencia ? p : null;
  }, [referencia]);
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
                referencia={referencia}
                orden={ordenGuardada}
                onResuelta={limpiarPagoPendiente}
                onDescartar={limpiarPagoPendiente}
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
