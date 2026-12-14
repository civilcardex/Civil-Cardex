import { Link } from 'react-router';
import LegalShell from './LegalShell.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { metaDeRuta } from '../seo/routeMeta.ts';

/** Política de Reembolsos (Refund Policy) — página pública y accesible. Desarrolla el
 *  numeral 4.5 de Términos con el procedimiento concreto: qué cubre, plazos, cómo
 *  solicitarlo y qué pasa con un contracargo. Canal: soporte@civilcardex.com. */

function RefundPage() {
  usePageMeta(metaDeRuta('/reembolsos')?.title, metaDeRuta('/reembolsos')?.description);
  return (
    <LegalShell
      titulo="Política de Reembolsos"
      subtitulo={<>Vigente desde 12 de diciembre de 2026 · CivilCardex</>}
    >
      <h2 className="legal-h2">1. Principio general</h2>
      <p className="legal-p">
        Las suscripciones de CivilCardex son prepago con activación inmediata y renovación manual
        (no hay cobro automático). Por eso, una vez entregado el acceso al módulo contratado, no hay
        reembolso del período ya iniciado ni de períodos consumidos. Esta política no limita los
        derechos irrenunciables del consumidor conforme a la ley colombiana.
      </p>

      <h2 className="legal-h2">2. Cuándo hay reembolso o crédito</h2>
      <p className="legal-p">
        2.1. Si el servicio no estuvo disponible por un fallo atribuible a CivilCardex durante más
        de <strong>72 horas continuas</strong> dentro del período pagado, se prorratea un crédito o
        reembolso por el tiempo afectado, contado desde el inicio de la incidencia registrado y
        confirmado por soporte.
      </p>
      <p className="legal-p">
        2.2. Si el cobro se realizó en duplicado por un error de la pasarela o de CivilCardex, se
        devuelve el valor del cobro duplicado previa verificación de las referencias de pago.
      </p>
      <p className="legal-p">
        2.3. Los reembolsos se pagan al mismo medio de pago usado en la compra, por Paddle Billing,
        una vez validada la solicitud. No se entregan en efectivo ni a cuentas distintas.
      </p>

      <h2 className="legal-h2">3. Cómo solicitarlo</h2>
      <p className="legal-p">
        Escriba a <strong>soporte@civilcardex.com</strong> con el asunto «Solicitud de reembolso»,
        indicando el correo de la cuenta, la referencia de pago y la fecha de la transacción.
        Soporte confirma la recepción y responde en un término máximo de diez (10) días hábiles.
        Solicitudes de otros temas (acceso, facturación, cupos) se atienden por el mismo canal.
      </p>

      <h2 className="legal-h2">4. Contracargos y reclamaciones bancarias</h2>
      <p className="legal-p">
        Antes de iniciar un contracargo o una reclamación con su banco, escríbanos: casi siempre
        podemos resolver el caso con un crédito o una corrección de la suscripción. Una reclamación
        bancaria sin contacto previo puede suspender la licencia mientras se investiga. Al ganarse
        la disputa a favor de CivilCardex se restaura el acceso pagado; cuando la disputa termina a
        favor del cliente, se procesa el reembolso según lo resuelto por la pasarela.
      </p>

      <h2 className="legal-h2">5. Retracto legal</h2>
      <p className="legal-p">
        Cuando la ley colombiana aplicable otorgue derecho de retracto, el usuario podrá ejercerlo
        en los términos y plazos legales escribiendo a <strong>soporte@civilcardex.com</strong>. Lo
        anterior es independiente de la política comercial descrita arriba.
      </p>

      <div className="legal-footer px-6 py-5 border-t mt-12 text-center">
        <p className="text-xs legal-muted">
          Ver también{' '}
          <Link to="/terminos" className="legal-link font-bold hover:underline">
            Términos y Condiciones
          </Link>{' '}
          ·{' '}
          <Link to="/privacidad" className="legal-link hover:underline">
            Privacidad
          </Link>{' '}
          ·{' '}
          <Link to="/" className="legal-link font-bold hover:underline">
            inicio
          </Link>
        </p>
      </div>
    </LegalShell>
  );
}

export default RefundPage;
