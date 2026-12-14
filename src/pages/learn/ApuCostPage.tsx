import { Link } from 'react-router';
import ArticlePage from './ArticlePage.tsx';

// Detalle: el APU como receta por unidad de obra; porcentajes y factores los define cada país o contrato; ejemplos ilustrativos verificables a mano.
/** Artículo editorial de /aprender/apu-costo-directo: actividad, unidad, consumo, rendimiento y paso del costo directo al precio.
 *  Ej: insumo a 20 u.m./kg × 3 kg/m³ = 60 u.m./m³; cuadrilla 300 u.m./día ÷ 15 m³/día = 20 u.m./m³. */
function ApuCostPage() {
  return (
    <ArticlePage
      data={{
        path: '/aprender/apu-costo-directo',
        kicker: 'Aprende · Civil Manager',
        titulo: 'El APU sin misterios: costo directo, rendimiento e imprevistos',
        bajada:
          'Un análisis de precios unitarios es una receta: cada recurso con su consumo por unidad de obra. Si el rendimiento está mal puesto, el precio sale mal aunque los precios estén bien.',
        fecha: '12 de diciembre de 2026',
        autor: 'Equipo CivilCardex',
        secciones: [
          {
            titulo: 'Qué es un APU y por qué la unidad manda',
            cuerpo: (
              <>
                <p>
                  Un <strong>APU (Análisis de Precios Unitarios)</strong> responde una pregunta muy
                  concreta: <strong>¿cuánto cuesta producir una unidad de obra?</strong> No el total
                  de la partida, sino el costo de un metro cúbico, un metro cuadrado o una unidad
                  ejecutada. Esa unidad es el denominador de todo lo demás: define qué significa
                  cada consumo.
                </p>
                <p>
                  La actividad se define con <strong>código, nombre y unidad</strong>: por ejemplo,
                  «Concreto para zapata, colocado», unidad m³. Si la actividad se mide en m³, todos
                  los recursos se asignan por un m³ ejecutado; las cantidades totales del
                  presupuesto se calculan después, multiplicando este costo unitario por la cantidad
                  de obra.
                </p>
                <p>
                  De ahí la primera regla:{' '}
                  <strong>no agrupes tareas con rendimientos distintos</strong> en una sola
                  actividad. Excavar a mano y excavar con máquina producen el mismo m³ de
                  excavación, pero con cuadrillas, equipos y ritmos completamente diferentes.
                  Mezclarlos en un solo APU da un promedio que no describe ninguna de las dos tareas
                  — y nadie puede revisarlo.
                </p>
                <div className="nota">
                  La unidad manda porque es la que convierte consumos en costo: un recurso consumido
                  «por unidad» solo tiene sentido si sabes cuál es esa unidad. Cambiar la unidad de
                  la actividad sin rehacer los consumos invalida el análisis completo, aunque los
                  precios sigan siendo los mismos.
                </div>
              </>
            ),
          },
          {
            titulo: 'El costo directo: el precio viene del recurso, el consumo describe el uso',
            cuerpo: (
              <>
                <p>
                  El costo directo separa cuatro grupos —{' '}
                  <strong>mano de obra, equipos, insumos y transporte</strong> — más los{' '}
                  <strong>cargos directos configurados</strong> en el análisis:
                </p>
                <div className="formula">
                  Costo directo unitario = mano de obra + equipos + insumos + transporte + cargos
                  directos configurados
                </div>
                <p>
                  La clave del reparto es esta: <strong>el precio proviene del recurso</strong>{' '}
                  (cuánto cuesta el insumo, la hora de equipo o el día de cuadrilla) y{' '}
                  <strong>el consumo describe cómo se usa en esta actividad</strong> (cuántos kg por
                  m³, cuántas horas por m²). Cambiar de actividad no cambia el precio del recurso;
                  cambia el consumo.
                </p>
                <p>
                  El ejemplo más simple posible, con cifras redondas: un insumo cuesta{' '}
                  <strong>20 u.m. (unidades monetarias) por kg</strong> y se consumen{' '}
                  <strong>3 kg por cada m³</strong> de actividad. Su aporte al costo directo es:
                </p>
                <div className="formula">20 u.m./kg × 3 kg/m³ = 60 u.m./m³</div>
                <p>
                  Sesenta por metro cúbico, <strong>antes del desperdicio configurado</strong>.
                  Fíjate en las unidades: los kg del precio y los kg del consumo se cancelan y queda
                  u.m. por m³ — el costo por unidad de la actividad. Si al multiplicar las unidades
                  no se cancelan así, algo está mal planteado (lo vemos en la sección siguiente).
                </p>
              </>
            ),
          },
          {
            titulo: 'Rendimiento: donde se gana o se pierde el APU',
            cuerpo: (
              <>
                <p>
                  El <strong>rendimiento</strong> es la cantidad de obra que se produce por unidad
                  de tiempo: m³/día, m²/día, kg/día. Para la mano de obra y los equipos, el consumo
                  no se escribe directo: se deriva del costo por día dividido entre el rendimiento.
                </p>
                <div className="formula">
                  Costo por unidad = costo del recurso por día ÷ rendimiento por día
                </div>
                <p>
                  Ejemplo verificado, otra vez con números redondos: una cuadrilla cuesta{' '}
                  <strong>300 u.m. por día</strong> y rinde <strong>15 m³/día</strong>. Su aporte es
                  300 ÷ 15 = <strong>20 u.m./m³</strong>. Una mezcladora de{' '}
                  <strong>75 u.m./día</strong> al mismo rendimiento aporta 75 ÷ 15 ={' '}
                  <strong>5 u.m./m³</strong>.
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Recurso</th>
                      <th scope="col">Costo por día</th>
                      <th scope="col">Rendimiento</th>
                      <th scope="col">Aporte por m³</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Mano de obra (cuadrilla)</td>
                      <td>300 u.m./día</td>
                      <td>15 m³/día</td>
                      <td>20 u.m./m³</td>
                    </tr>
                    <tr>
                      <td>Equipo (mezcladora)</td>
                      <td>75 u.m./día</td>
                      <td>15 m³/día</td>
                      <td>5 u.m./m³</td>
                    </tr>
                    <tr>
                      <td>Insumo (ejemplo anterior)</td>
                      <td>20 u.m./kg</td>
                      <td>3 kg/m³ consumidos</td>
                      <td>60 u.m./m³</td>
                    </tr>
                    <tr>
                      <td>Transporte (tarifa fija prorrateada: 600 u.m. ÷ 40 m³)</td>
                      <td>—</td>
                      <td>—</td>
                      <td>15 u.m./m³</td>
                    </tr>
                    <tr>
                      <td>
                        <strong>Costo directo del ejemplo</strong>
                      </td>
                      <td>—</td>
                      <td>—</td>
                      <td>
                        <strong>100 u.m./m³</strong>
                      </td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  Ahora el riesgo: si el rendimiento real de la cuadrilla es{' '}
                  <strong>10 m³/día</strong> y no 15, el aporte de mano de obra pasa de 20 a{' '}
                  <strong>30 u.m./m³</strong> (300 ÷ 10) — un 50 % más, sin que ningún precio haya
                  cambiado. Y si el rendimiento quedó expresado en otra unidad (por ejemplo, m²/día
                  para una actividad medida en m³), el error es de otro orden de magnitud.
                </p>
                <div className="nota">
                  Antes de cerrar un APU, verifica dos compatibilidades: la{' '}
                  <strong>unidad del recurso</strong> frente a la{' '}
                  <strong>unidad de la actividad</strong> (el consumo debe conectar ambas) y el{' '}
                  <strong>rendimiento frente a la composición de la cuadrilla</strong>: una
                  cuadrilla más grande que rinde igual no baja el costo, lo sube.
                </div>
              </>
            ),
          },
          {
            titulo: 'Herramienta menor, desperdicio y transporte',
            cuerpo: (
              <>
                <p>
                  La <strong>herramienta menor</strong> y el <strong>desperdicio</strong> se
                  calculan con <strong>porcentajes configurables por análisis</strong>: se revisan
                  actividad por actividad, porque no todas pierden material igual ni gastan
                  herramienta igual. Siguiendo el ejemplo: un desperdicio configurado del 5 % sobre
                  el insumo de 60 u.m./m³ suma 3 u.m./m³ y el aporte pasa a{' '}
                  <strong>63 u.m./m³</strong> (60 × 1.05).
                </p>
                <div className="nota">
                  El error clásico es el <strong>doble conteo</strong>: sumar el desperdicio como
                  porcentaje <em>y además</em> agregar el mismo importe como línea de insumo. El
                  costo se cobra dos veces y el APU queda inflado sin que ninguna línea individual
                  parezca sospechosa. Lo mismo aplica a la herramienta menor si ya va dentro del
                  porcentaje configurado.
                </div>
                <p>
                  El <strong>transporte</strong> tiene su propia sección justamente para no mezclar
                  dos lógicas distintas: una <strong>tarifa fija</strong> (por viaje o por unidad
                  cargada, como los 15 u.m./m³ del ejemplo, que salen de prorratear 600 u.m. entre
                  40 m³) y una <strong>tarifa por distancia</strong>, donde el costo crece con los
                  kilómetros recorridos. Confundir la base — cobrar distancia sobre un flete ya
                  cerrado por viaje — es otra forma silenciosa de inflar el precio.
                </p>
              </>
            ),
          },
          {
            titulo: 'Del costo directo al precio: lo que vive en el presupuesto',
            cuerpo: (
              <>
                <p>
                  El APU termina en el <strong>costo directo</strong>. Lo demás — los{' '}
                  <strong>imprevistos</strong> y el{' '}
                  <strong>AIU (Administración, Imprevistos y Utilidad)</strong> — vive en el{' '}
                  <strong>presupuesto</strong>, no dentro del análisis. Así, el mismo APU sirve para
                  presupuestar, comparar ofertas o valorizar, y cada contrato aplica sus propios
                  porcentajes sobre el costo directo sin rehacer la receta de recursos.
                </p>
                <p>
                  Hay una segunda consecuencia práctica:{' '}
                  <strong>un presupuesto abierto refleja los cambios del catálogo</strong>. Si
                  mañana sube el precio de un insumo en el catálogo, todos los APU que lo usan — y
                  los presupuestos abiertos que los consumen — se mueven con él. Para una{' '}
                  <strong>oferta cerrada</strong>, en cambio, se{' '}
                  <strong>congela la versión de precios aprobada</strong>: se revisa y se cierra el
                  presupuesto con los valores que se cotizaron, para que la oferta no cambie sola
                  después de presentada.
                </p>
              </>
            ),
          },
          {
            titulo: 'Errores comunes (y cómo evitarlos)',
            cuerpo: (
              <>
                <ul>
                  <li>
                    <strong>Unidad incompatible.</strong> Un consumo en kg/m³ para una actividad en
                    m², o un rendimiento en m²/día para una actividad en m³: la multiplicación deja
                    de cancelar unidades y el costo sale disparado o hundido sin alarma visible.
                  </li>
                  <li>
                    <strong>Desperdicio duplicado.</strong> El porcentaje configurado y la línea de
                    insumo por el mismo concepto: el clásico doble conteo de la sección anterior.
                  </li>
                  <li>
                    <strong>Precio sin fecha de cotización.</strong> Un precio sin fecha es un
                    precio que nadie puede defender meses después: al reutilizar el APU, revisa
                    código, unidad, precios y fecha de cotización de cada recurso.
                  </li>
                  <li>
                    <strong>APU reutilizado sin revisar.</strong> Copiar un análisis de otra obra
                    arrastra cuadrilla, rendimiento y consumos de un contexto que no es el tuyo.
                    Reutilizar ahorra tiempo solo si se revalidan los supuestos que dominan el
                    costo.
                  </li>
                </ul>
              </>
            ),
          },
        ],
        cierre: (
          <>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Fuente y alcance
            </h2>
            <p>
              Los conceptos y el ejemplo del insumo siguen la{' '}
              <Link
                to="/docs/manager-analisis-de-precios-unitarios"
                className="text-primary hover:underline"
              >
                documentación de análisis de precios unitarios
              </Link>{' '}
              de Civil Manager. Los porcentajes de herramienta menor, desperdicio, imprevistos y
              demás factores prestacionales los define cada país y cada contrato; las cifras de los
              ejemplos (300 u.m./día, 15 m³/día, 20 u.m./kg) son ilustrativas y solo buscan que
              puedas verificar la aritmética a mano.
            </p>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Arma y revisa tus APU en la app
            </h2>
            <p>
              Civil Manager separa mano de obra, equipos, insumos y transporte, verifica la
              compatibilidad de unidades, aplica los porcentajes configurados de cada análisis y
              alimenta el presupuesto con el costo directo — para que el AIU se aplique donde
              corresponde y la oferta se cierre con la versión de precios que aprobaste.
            </p>
            <p>
              <Link
                to="/civilmanager"
                className="inline-block text-primary font-semibold border border-outline-variant rounded-md px-4 py-2 mt-1 hover:bg-surface-container-low transition-colors"
              >
                Conoce Civil Manager →
              </Link>
            </p>
          </>
        ),
      }}
    />
  );
}

export default ApuCostPage;
