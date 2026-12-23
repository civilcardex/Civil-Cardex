import { devError } from '../utils/devError.ts';
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import Navbar from '../components/Navbar.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { metaDeRuta } from '../seo/routeMeta.ts';
import { PAISES_PROYECTO_TEXTO } from './moduleData.ts';
import { cargarPaddle } from '../lib/subscriptions/paddleCheckout.ts';
import { SUSCRIPCIONES_ACTIVAS } from '../lib/subscriptions/catalog.ts';
import { plans, FAQ_JSONLD, PRODUCT_JSONLD } from './pricingData.ts';
import PricingFaq from './pricing/PricingFaq.tsx';
import PricingSubscriptions from './pricing/PricingSubscriptions.tsx';
import { OrderHandoff } from './pricing/OrderHandoff.tsx';
import { SITE_TARGET } from '../lib/siteOrigins.ts';

/** Página de planes y enlace de pago de Paddle. Ej: ?_ptxn=txn_… reabre una orden existente. */
function PricingPage() {
  usePageMeta(metaDeRuta('/pricing')?.title, metaDeRuta('/pricing')?.description);
  const { search, hash } = useLocation();
  const transaccion = new URLSearchParams(search).get('_ptxn');
  const [errorEnlace, setErrorEnlace] = useState<string | null>(null);
  useEffect(() => {
    if (!transaccion || !/^txn_[a-z0-9]{26}$/.test(transaccion)) return;
    let ignorar = false;
    void cargarPaddle().catch((error: unknown) => {
      devError('enlace de pago Paddle:', error);
      if (!ignorar) setErrorEnlace(transaccion);
    });
    return () => {
      ignorar = true;
    };
  }, [transaccion]);

  const avisoEnlace = errorEnlace && errorEnlace === transaccion && (
    <p role="alert" className="pricing-aviso max-w-4xl mx-auto mb-8 text-center">
      No pudimos abrir el enlace de pago de Paddle. Recarga la página para reintentar.
    </p>
  );
  if (SUSCRIPCIONES_ACTIVAS && SITE_TARGET === 'app' && !search && hash.startsWith('#pedido=')) {
    return <OrderHandoff hash={hash} />;
  }
  if (SUSCRIPCIONES_ACTIVAS) return <PricingSubscriptions avisoEnlace={avisoEnlace} />;
  return (
    <>
      <script type="application/ld+json">{JSON.stringify(FAQ_JSONLD)}</script>
      <script type="application/ld+json">{JSON.stringify(PRODUCT_JSONLD)}</script>
      <div className="landing-root pricing-root">
        <Navbar />
        <main className="container mx-auto px-6 lg:px-8 py-24 pt-28">
          {avisoEnlace}
          <section className="text-center space-y-4 mb-20">
            <h1 className="pricing-title text-primary uppercase">Planes y Precios</h1>
            <p className="text-base text-on-surface-variant max-w-xl mx-auto">
              Civil Flow y Civil Manager admiten proyectos en {PAISES_PROYECTO_TEXTO}. Los criterios
              de diseño y los perfiles de costos se configuran según el país del proyecto.
            </p>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-5xl mx-auto">
            {plans.map((plan) => (
              <div
                key={plan.id}
                data-plan={plan.id}
                data-destacado={plan.destacado ? 'true' : 'false'}
                className="pricing-plan border p-8 flex flex-col relative"
              >
                {plan.destacado && (
                  <div className="pricing-plan-ribbon absolute -top-3 left-1/2 -translate-x-1/2 px-4 py-1 text-[10px] font-bold uppercase tracking-widest">
                    Recomendado
                  </div>
                )}
                <div className="text-center mb-8">
                  <h2 className="pricing-plan-name uppercase tracking-widest mb-2">
                    {plan.nombre}
                  </h2>
                  <div className="flex items-baseline justify-center gap-1">
                    <span className="pricing-plan-price">{plan.precio}</span>
                    {plan.periodo && (
                      <span className="pricing-plan-period text-on-surface-variant">
                        {plan.periodo}
                      </span>
                    )}
                  </div>
                  <p className="pricing-plan-desc text-sm text-on-surface-variant mt-3">
                    {plan.desc}
                  </p>
                </div>
                <ul className="list-reset flex-1 space-y-3 mb-8">
                  {plan.features.map((f, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="pricing-plan-check material-symbols-outlined text-sm! mt-0.5"
                      >
                        check_circle
                      </span>
                      <span className="text-[13px] text-on-surface-variant">{f}</span>
                    </li>
                  ))}
                  {plan.missing.map((f, i) => (
                    <li key={'m' + i} className="flex items-start gap-2 opacity-40">
                      <span
                        aria-hidden="true"
                        className="pricing-plan-minus material-symbols-outlined text-sm! mt-0.5"
                      >
                        remove
                      </span>
                      <span className="text-[13px] text-on-surface-variant">{f}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to={plan.to}
                  data-destacado={plan.destacado ? 'true' : 'false'}
                  className="pricing-plan-cta block text-center py-3 uppercase tracking-widest font-bold transition-all"
                >
                  {plan.cta}
                </Link>
              </div>
            ))}
          </section>

          {/* FAQ visible: la misma lista FAQ_ITEMS que alimenta el JSON-LD de arriba */}
          <PricingFaq />
        </main>
      </div>
    </>
  );
}

export default PricingPage;
