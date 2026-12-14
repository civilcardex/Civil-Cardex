import { Link } from 'react-router';
import LegalShell from './LegalShell.tsx';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { metaDeRuta } from '../seo/routeMeta.ts';

/** Página pública de Términos y Condiciones. Contenido legal inline (ponytail: sin CMS ni
 *  MDX); el canal de contacto vigente es soporte@civilcardex.com. */

function TermsPage() {
  usePageMeta(metaDeRuta('/terminos')?.title, metaDeRuta('/terminos')?.description);
  return (
    <LegalShell
      titulo="Términos y Condiciones"
      subtitulo={<>Fecha de entrada en vigencia: 12 de diciembre de 2026</>}
    >
      <h2 className="legal-h2">1. Identificación del titular</h2>
      <p className="legal-p">
        CivilCardex (&laquo;la Plataforma&raquo;) es un servicio de software como servicio (SaaS)
        titularidad de <strong>CivilCardex</strong>, con presencia en <strong>Colombia</strong> y
        correo electrónico de contacto <strong>soporte@civilcardex.com</strong> (en adelante,
        &laquo;el Titular&raquo;).
      </p>

      <h2 className="legal-h2">2. Objeto y aceptación</h2>
      <p className="legal-p">
        Estos Términos y Condiciones regulan el acceso y uso de la Plataforma, que comprende: (i)
        herramientas de diseño y cálculo de redes hidrosanitarias sobre planos digitalizados
        (CivilFlow) y (ii) herramientas de análisis de precios unitarios y presupuestos
        (CivilManager), así como toda funcionalidad asociada.
      </p>
      <p className="legal-p">
        Al crear una cuenta, marcar la casilla de aceptación en el registro o utilizar la Plataforma
        en cualquier modalidad, el usuario (&laquo;el Usuario&raquo;) declara haber leído, entendido
        y aceptado plenamente estos Términos y la{' '}
        <Link to="/privacidad" className="legal-link hover:underline">
          Política de Tratamiento de Datos Personales
        </Link>
        .
      </p>
      <p className="legal-p">
        Si el Usuario actúa en nombre de una persona jurídica, declara contar con facultades para
        vincularla.
      </p>

      <h2 className="legal-h2">3. Cuenta de usuario</h2>
      <p className="legal-p">
        3.1. El acceso a las funcionalidades de diseño requiere una cuenta registrada con correo
        electrónico y contraseña. El Usuario es el único responsable de la confidencialidad de sus
        credenciales y de toda actividad ocurrida bajo su cuenta.
      </p>
      <p className="legal-p">
        3.2. El Usuario se compromete a suministrar información veraz y a mantenerla actualizada.
        Una misma cuenta es de uso personal e intransferible; la explotación simultánea por varios
        usuarios requiere las licencias correspondientes.
      </p>
      <p className="legal-p">
        3.3. El Usuario podrá eliminar su cuenta en cualquier momento desde su perfil. La
        eliminación implica la supresión de los contenidos asociados, sin perjuicio de los datos que
        deban conservarse por ley.
      </p>

      <h2 className="legal-h2">4. Suscripciones, pagos y vigencia</h2>
      <p className="legal-p">
        4.1. Las funcionalidades de trabajo se habilitan por módulos (CivilFlow, CivilManager)
        mediante suscripciones con vigencia determinada: mensual, semestral o anual. El precio de
        cada módulo y periodo es el publicado en la sección de Precios al momento de la compra.
      </p>
      <p className="legal-p">
        4.2. <strong>La renovación es manual.</strong> La suscripción NO se renueva ni se cobra
        automáticamente: al vencer la vigencia el Usuario decide si paga un nuevo periodo. El tiempo
        restante de una suscripción vigente no se pierde: al renovar antes del vencimiento, el nuevo
        periodo se acumula a la vigencia actual.
      </p>
      <p className="legal-p">
        4.3. Los pagos se procesan a través de una pasarela de pagos electrónica autorizada. El
        Titular no almacena datos de tarjetas de crédito, débito u otros instrumentos de pago:
        dichos datos son tratados exclusivamente por la pasarela bajo su propia certificación de
        seguridad.
      </p>
      <p className="legal-p">
        4.4. La suscripción se activa una vez la pasarela confirma el pago. El comprobante es la
        referencia de pago emitida al momento de la transacción.
      </p>
      <p className="legal-p">
        4.5. <strong>Reembolsos:</strong> al ser un prepago con activación inmediata, no hay
        reembolso por el período ya iniciado. Si el servicio no estuvo disponible por un fallo
        atribuible a CivilCardex durante más de 72 horas continuas del período pagado, se prorratea
        un crédito o reembolso por el tiempo afectado. Un contracargo o reclamación bancaria
        iniciada sin contacto previo con soporte puede suspender la licencia hasta resolverlo. Lo
        anterior sin perjuicio de las facultades de la Superintendencia de Industria y Comercio y
        del régimen de retracto legal cuando aplique conforme a la ley colombiana.
      </p>
      <p className="legal-p">
        4.6. El Titular podrá modificar los precios publicados. La modificación no afecta
        suscripciones ya pagadas: rige para compras posteriores.
      </p>
      <p className="legal-p">
        4.7. <strong>Puestos, equipo y cambio de plan.</strong> 4.7.1. Cada puesto corresponde a un
        usuario; el titular de la suscripción empresarial ocupa el primero. 4.7.2. El titular puede
        asignar puestos a cuentas ya registradas, con rol de editor o de solo lectura; el acceso del
        miembro se limita a los módulos contratados y a los proyectos del titular. 4.7.3. La
        renovación se acumula a la vigencia actual (numeral 4.2); la ampliación de puestos cobra
        solo los puestos adicionales, prorrateados hasta el fin del tramo vigente. 4.7.4. En el
        cambio de plan (individual a empresarial o viceversa), el nuevo plan comienza al aprobarse
        el pago, por el período completo contratado, y reemplaza al anterior; los días restantes del
        plan reemplazado no se suman. 4.7.5. Si se reduce el cupo, los miembros asignados más
        recientemente pierden el acceso primero. 4.7.6. Para 25 o más puestos, la venta es manual y
        negociada.
      </p>

      <h2 className="legal-h2">5. Uso de la Plataforma</h2>
      <p className="legal-p">
        El Usuario se compromete a: (i) usar la Plataforma conforme a su objeto (proyectos de
        ingeniería); (ii) no introducir código malicioso, intentar vulnerar la seguridad, realizar
        ingeniería inversa, ni extraer contenidos mediante medios no previstos; (iii) no revender ni
        sublicenciar el servicio sin autorización; (iv) no utilizar la Plataforma para actividades
        ilícitas.
      </p>
      <p className="legal-p">
        El Titular podrá suspender cuentas que incumplan estos Términos, con notificación razonable
        salvo que la ley o la seguridad del servicio exijan suspensión inmediata.
      </p>

      <h2 className="legal-h2">6. Contenidos del Usuario y propiedad intelectual</h2>
      <p className="legal-p">
        6.1. Los planos, trazados, memorias de cálculo, presupuestos y demás documentos que el
        Usuario cargue o genere son propiedad exclusiva del Usuario o de quien este represente. El
        Titular no los comercializa ni los comparte con terceros; solo los trata para prestar el
        servicio (almacenamiento, cálculo y visualización).
      </p>
      <p className="legal-p">
        6.2. El software, interfaz, marca, catálogos técnicos, fórmulas implementadas y demás
        elementos de la Plataforma son propiedad del Titular y están protegidos por el régimen de
        derechos de autor y propiedad industrial colombiano (Ley 23 de 1982, Decisión 486 de la
        CAN). Estos Términos otorgan una licencia de uso personal, no exclusiva e intransferible,
        limitada a la vigencia de la suscripción.
      </p>
      <p className="legal-p">
        6.3. El Usuario conserva la responsabilidad profesional de los resultados: las herramientas
        de cálculo son ayudas al diseño y no sustituyen el juicio del ingeniero responsable ni la
        revisión conforme a las normas técnicas aplicables (RAS, NSR-10, NTC y demás que resulten
        obligatorias).
      </p>

      <h2 className="legal-h2">7. Disponibilidad y soporte</h2>
      <p className="legal-p">
        El Titular procurará la disponibilidad continua del servicio, sin garantizarla de forma
        absoluta. Podrá realizar mantenimiento programado y suspensiones temporales por causas
        técnicas o de fuerza mayor. Soporte técnico: <strong>soporte@civilcardex.com</strong>.
      </p>

      <h2 className="legal-h2">8. Limitación de responsabilidad</h2>
      <p className="legal-p">
        8.1. La Plataforma se suministra &laquo;tal cual&raquo;. El Titular no responde por
        decisiones de diseño, construcción o contractuales adoptadas por el Usuario con base en los
        resultados de las herramientas: los cálculos deben ser verificados por el profesional
        responsable (ver numeral 6.3).
      </p>
      <p className="legal-p">
        8.2. En la máxima medida permitida por la ley, la responsabilidad total del Titular frente
        al Usuario se limita al valor pagado por la suscripción vigente al momento del hecho
        generador. No se responde por lucro cesante, pérdida de datos no atribuible a la Plataforma
        ni daños indirectos.
      </p>
      <p className="legal-p">
        8.3. Nada en estos Términos limita responsabilidades que la ley prohíba limitar.
      </p>

      <h2 className="legal-h2">9. Modificaciones</h2>
      <p className="legal-p">
        El Titular podrá modificar estos Términos. Publicará la versión vigente en esta página con
        nueva fecha de entrada. Los cambios sustanciales se comunicarán a los usuarios con
        suscripción activa por correo o aviso dentro de la Plataforma con razonable antelación. El
        uso continuado tras la entrada en vigencia implica aceptación.
      </p>

      <h2 className="legal-h2">10. Ley aplicable y jurisdicción</h2>
      <p className="legal-p">
        Estos Términos se rigen por las leyes de la República de Colombia. Cualquier controversia se
        someterá a los jueces competentes del domicilio del Titular en Colombia, salvo la
        competencia del régimen de protección al consumidor aplicable.
      </p>

      <div className="legal-footer px-6 py-5 border-t mt-12 text-center">
        <p className="text-xs legal-muted">
          Volver al{' '}
          <Link to="/" className="legal-link font-bold hover:underline">
            inicio
          </Link>
        </p>
      </div>
    </LegalShell>
  );
}

export default TermsPage;
