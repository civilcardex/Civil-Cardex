/**
 * Cierre de la página de precios: preguntas frecuentes reales (licencia por módulo con renovación
 * manual), módulos "Próximamente" y la nota final de precios en USD. La lista visible es
 * FAQ_ITEMS de pricingData.ts — la MISMA que alimenta el JSON-LD, así el texto y el dato
 * estructurado nunca divergen. Solo presentación; sin estado.
 * Ej: "¿La renovación es automática?" responde que no: el usuario paga cada período cuando quiere.
 */
import { Link } from 'react-router';
import { FAQ_ITEMS } from '../pricingData.ts';

/** Props del cierre: nombres de los módulos en camino (omitir = sin sección "Próximamente"). */
export interface PricingFaqProps {
  /** Títulos de los módulos aún no comprables (MODULES_DATA). */
  modulosProx?: string[];
}

/** Secciones de cierre de /pricing: Preguntas frecuentes + "Próximamente" + nota de precios en USD. */
export default function PricingFaq({ modulosProx = [] }: PricingFaqProps) {
  return (
    <>
      {/* Preguntas frecuentes: acordeones nativos <details> (accesibles sin JS); mismas Q&A del JSON-LD */}
      <section className="max-w-4xl mx-auto mt-12">
        <h2 className="pr-faq-title uppercase tracking-widest mb-4">Preguntas frecuentes</h2>
        <div className="space-y-2">
          {FAQ_ITEMS.map((item) => (
            <details key={item.q} className="pr-faq-chip px-4 py-3">
              <summary className="cursor-pointer text-[13px] font-bold text-on-surface-variant">
                {item.q}
              </summary>
              <p className="text-[13px] text-outline mt-2 leading-relaxed">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Próximamente (solo si hay módulos en camino; la rama marketing no pasa lista) */}
      {modulosProx.length > 0 && (
        <section className="max-w-4xl mx-auto mt-12">
          <h2 className="pr-faq-title uppercase tracking-widest mb-4">Próximamente</h2>
          <ul className="list-reset flex flex-wrap gap-2">
            {modulosProx.map((m) => (
              <li key={m} className="pr-faq-chip text-[12px] px-3 py-1.5 border">
                {m}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="pricing-footer text-center mt-16 space-y-2">
        <p className="text-[12px] text-outline">
          Precios en USD. Pago único por período elegido; la renovación es manual — la app le
          avisará al vencer.
        </p>
        <p className="text-[12px] text-outline">
          ¿Dudas sobre un plan o un pago? Escríbanos a{' '}
          <a href="mailto:soporte@civilcardex.com" className="underline">
            soporte@civilcardex.com
          </a>
          . Consulte también la{' '}
          <Link to="/reembolsos" className="underline">
            política de reembolsos
          </Link>
          .
        </p>
      </section>
    </>
  );
}
