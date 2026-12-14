import { Link } from 'react-router';
import ArticlePage from './ArticlePage.tsx';

// Detalle: agua caliente (ac, Agua Caliente) con la misma cadena de la fría; lo propio es el calentador, los materiales por temperatura y la recirculación.
function HotWaterPage() {
  return (
    <ArticlePage
      data={{
        path: '/aprender/agua-caliente',
        titulo: 'Agua caliente: misma demanda simultánea, otra presión de entrada',
        bajada:
          'La red de ac usa la misma curva de Hunter que la fría; lo que cambia es quién fija la presión de entrada —el calentador— y cuánto tarda en llegar el agua caliente a la ducha lejana.',
        fecha: '12 de diciembre de 2026',
        autor: 'Equipo CivilCardex',
        secciones: [
          {
            titulo: 'El problema: abrir la ducha lejana y esperar',
            cuerpo: (
              <>
                <p>
                  Abres la ducha del baño del fondo y tarda en salir agua caliente: mientras tanto,
                  el agua que sí fluye es la que quedó fría dentro de la tubería desde el último
                  uso. Sin una <strong>línea de retorno</strong> (recirculación), cada apertura paga
                  ese enfriamiento en tiempo de espera y agua desperdiciada, y la espera crece con
                  la distancia al calentador.
                </p>
                <p>
                  El segundo problema es menos visible: la red de{' '}
                  <strong>ac (Agua Caliente)</strong> no recibe la presión de la calle tal cual.
                  Entre la acometida de <strong>af (Agua Fría)</strong> y tu ducha está el{' '}
                  <strong>calentador</strong>, que también pierde presión al paso del agua. Diseñar
                  la tubería caliente como si fuera fría —ignorando el equipo— deja el ramal
                  calculado con una presión de entrada que en la obra no existe.
                </p>
              </>
            ),
          },
          {
            titulo: 'La misma cadena: UC de la columna AC, Hunter y Hazen-Williams',
            cuerpo: (
              <>
                <p>
                  Lo que <strong>no</strong> cambia es la estimación de la demanda. Cada aparato
                  aporta sus <strong>UC (Unidades de Consumo)</strong> de la columna de agua
                  caliente del catálogo (solo cuentan los que usan agua caliente: ducha, lavamanos,
                  lavaplatos…), la suma del tramo entra a la{' '}
                  <Link to="/aprender/metodo-hunter" className="text-primary hover:underline">
                    curva de Hunter
                  </Link>{' '}
                  y el caudal de diseño resultante se usa en <strong>Hazen-Williams</strong> para
                  las pérdidas por fricción, igual que en la red fría.
                </p>
                <p>En símbolos, la cadena de la red caliente es la misma de la fría:</p>
                <div className="formula">
                  UC (columna AC) → Q (Caudal) de Hunter → diámetro → pérdidas Hazen-Williams →
                  presión en el aparato
                </div>
                <div className="nota">
                  La diferencia práctica no está en el Q (Caudal) sino en los extremos: el diámetro
                  interior ahora lo dan materiales aptos para temperatura (CPVC, PP-R, cobre…), con
                  series propias, y la presión de entrada la fija el calentador, no la red pública.
                  El detalle de las pérdidas está en{' '}
                  <Link
                    to="/aprender/perdidas-hazen-williams"
                    className="text-primary hover:underline"
                  >
                    Pérdidas por fricción con Hazen-Williams
                  </Link>
                  .
                </div>
              </>
            ),
          },
          {
            titulo: 'La presión la fija el calentador',
            cuerpo: (
              <>
                <p>
                  El agua caliente nace en el equipo, así que la presión disponible arranca
                  descontada:
                </p>
                <div className="formula">
                  P<sub>disponible tras el calentador</sub> = P
                  <sub>af en la entrada del equipo</sub> − &Delta;P<sub>calentador</sub>{' '}
                  &nbsp;&nbsp;[m.c.a.]
                </div>
                <p>
                  donde{' '}
                  <strong>
                    P<sub>af</sub>
                  </strong>{' '}
                  es la presión que la red de agua fría entrega en la entrada del aparato y{' '}
                  <strong>
                    &Delta;P<sub>calentador</sub>
                  </strong>{' '}
                  es su pérdida de carga al caudal de diseño (dato de la ficha del equipo
                  seleccionado, no un valor universal). Desde ahí, la cadena sigue como siempre:
                  tramo a tramo se restan las pérdidas por fricción y la cota, y al aparato más
                  desfavorable debe llegarle su mínimo.
                </p>
                <p>
                  Como referencia de trabajo de la app, la <strong>ducha pide 1.02 m.c.a.</strong>{' '}
                  como piso de presión. La verificación correcta es en cadena: presión tras el
                  calentador − pérdidas de la red caliente ≥ mínimo del aparato crítico. Si el
                  calentador elegido pierde mucha presión, el ramal puede quedar corto aunque todos
                  los diámetros "cumplan" velocidad.
                </p>
              </>
            ),
          },
          {
            titulo: 'Materiales por temperatura: la tubería también envejece con el calor',
            cuerpo: (
              <>
                <p>
                  En agua fría el material se elige por presión y fricción; en caliente hay un
                  tercer criterio: la <strong>temperatura máxima de servicio</strong>. La
                  temperatura de servicio de referencia en la app es de <strong>55–60 °C</strong> y
                  estos son los materiales comunes con su tope, tal como los lista la documentación
                  de CivilFlow:
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Material</th>
                      <th scope="col">Temperatura máxima</th>
                      <th scope="col">Serie / tipo de referencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>CPVC (cloruro de polivinilo clorado)</td>
                      <td>82 °C</td>
                      <td>RDE 11 (Relación Diámetro/Espesor 11)</td>
                    </tr>
                    <tr>
                      <td>Cobre</td>
                      <td>100 °C</td>
                      <td>Soldable</td>
                    </tr>
                    <tr>
                      <td>PP-R (polipropileno copolímero random)</td>
                      <td>70–90 °C</td>
                      <td>Tipo 3</td>
                    </tr>
                    <tr>
                      <td>PEX (polietileno reticulado)</td>
                      <td>60–80 °C</td>
                      <td>Tipo A/B/C</td>
                    </tr>
                  </tbody>
                </table>
                <div className="nota">
                  El tope de la tabla es la temperatura <strong>nominal de la familia</strong>:
                  confirme en la ficha del fabricante que el tubo concreto admite la presión de
                  trabajo <strong>a esa temperatura</strong>, porque en plásticos la presión
                  admisible baja al subir la temperatura.
                </div>
                <p>
                  Dos efectos acompañan al material caliente. La <strong>expansión térmica</strong>:
                  los tubos se dilatan con la temperatura —en plásticos, mucho más que el cobre— y
                  hay que dejar que esa dilatación se resuelva con el trazado en lugar de
                  encadenarla contra codos y tapones. Y el <strong>aislamiento térmico</strong>:
                  aislar la tubería reduce la pérdida de calor por el camino, acorta la espera de la
                  primera ducha y baja la carga del sistema de recirculación.
                </p>
              </>
            ),
          },
          {
            titulo: 'Recirculación: dimensionar el retorno con la pérdida de calor',
            cuerpo: (
              <>
                <p>
                  Sin retorno, el agua se enfría en la tubería esperando el próximo uso. Con
                  recirculación, una bomba pequeña mantiene el ramal caliente moviendo el caudal
                  justo para compensar lo que el tubo pierde hacia el ambiente. La pérdida de calor
                  de un tramo se estima con:
                </p>
                <div className="formula">
                  Q<sub>perd</sub> = U · A · (T<sub>m</sub> − T<sub>a</sub>) &nbsp;&nbsp;[kcal/h]
                  <br />Q<sub>rec</sub> = Q<sub>perd</sub> / (c<sub>p</sub> · &Delta;T)
                  &nbsp;&nbsp;[kg/h]
                </div>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Variable</th>
                      <th scope="col">Significado</th>
                      <th scope="col">Unidad</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        Q<sub>perd</sub>
                      </td>
                      <td>Pérdida de calor del tramo</td>
                      <td>kcal/h</td>
                    </tr>
                    <tr>
                      <td>U</td>
                      <td>Coeficiente global de transferencia de calor del tubo aislado</td>
                      <td>kcal/(h·m²·°C)</td>
                    </tr>
                    <tr>
                      <td>A</td>
                      <td>Área superficial del tubo</td>
                      <td>m²</td>
                    </tr>
                    <tr>
                      <td>
                        T<sub>m</sub> / T<sub>a</sub>
                      </td>
                      <td>Temperatura media del agua / temperatura ambiente</td>
                      <td>°C</td>
                    </tr>
                    <tr>
                      <td>
                        Q<sub>rec</sub>
                      </td>
                      <td>Caudal de recirculación (en masa)</td>
                      <td>kg/h</td>
                    </tr>
                    <tr>
                      <td>
                        c<sub>p</sub> · &Delta;T
                      </td>
                      <td>
                        Calor específico del agua (1 kcal/(kg·°C)) × salto térmico del retorno (5–10
                        °C de referencia)
                      </td>
                      <td>kcal/kg</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  El criterio de la app:{' '}
                  <strong>recirculación cuando el recorrido supera 15 m</strong>. Por debajo de eso,
                  la espera suele ser aceptable; por encima, el retorno se dimensiona con Q
                  <sub>perd</sub> del recorrido completo.
                </p>
                <p>
                  <strong>Ejemplo didáctico (entradas hipotéticas, no norma).</strong> Suponga un
                  tramo con U = 0.90 kcal/(h·m²·°C), A = 1.76 m², agua a T<sub>m</sub> = 55 °C y
                  ambiente T<sub>a</sub> = 20 °C:
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Paso</th>
                      <th scope="col">Cuenta</th>
                      <th scope="col">Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Pérdida de calor</td>
                      <td>0.90 · 1.76 · (55 − 20)</td>
                      <td>
                        Q<sub>perd</sub> ≈ 55.44 kcal/h
                      </td>
                    </tr>
                    <tr>
                      <td>Recirculación con &Delta;T = 5 °C</td>
                      <td>55.44 / (1 · 5)</td>
                      <td>
                        Q<sub>rec</sub> ≈ 11.09 kg/h (≈ 0.18 L/min)
                      </td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  Esos ≈ 11.09 kg/h son el caudal que debe mover la bomba de recirculación para
                  reponer ese tramo: con ellos se dimensionan la línea de retorno y el equipo. El
                  aislamiento entra por U: a menor U, menor Q<sub>perd</sub> y menor bomba.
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
                    <strong>Diseñar el agua caliente como agua fría.</strong> Mismo método de
                    demanda, sí; misma presión de entrada, no: hay que restar la pérdida del
                    calentador antes de repartir.
                  </li>
                  <li>
                    <strong>Sin retorno en recorridos largos.</strong> Pasados los 15 m de
                    recorrido, la espera en la ducha lejana deja de ser un detalle: el agua se
                    enfría en la tubería en cada pausa de uso.
                  </li>
                  <li>
                    <strong>Material sin temperatura nominal suficiente.</strong> Un tubo apto para
                    fría puede no serlo a 55–60 °C de servicio sostenido; verifique el tope de la
                    familia (CPVC 82 °C, cobre 100 °C, PP-R 70–90 °C, PEX 60–80 °C) y la ficha del
                    fabricante.
                  </li>
                  <li>
                    <strong>No aislar.</strong> Sin aislamiento crece Q<sub>perd</sub>, sube el
                    caudal de recirculación necesario y la primera agua sigue llegando fría aunque
                    exista retorno.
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
              Materiales, temperatura de servicio (55–60 °C), criterio de recirculación (recorrido
              mayor que 15 m) y fórmulas de pérdida de calor según la documentación de CivilFlow.
              Son valores de referencia de diseño: confirme los criterios del código local de
              fontanería aplicable al proyecto (temperaturas, materiales admitidos y mínimos de
              presión) antes de diseñar.
            </p>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Calcula esto automáticamente
            </h2>
            <p>
              CivilFlow arma la red de ac (Agua Caliente) con la columna UC (Unidades de Consumo)
              propia del agua caliente, aplica Hunter y Hazen-Williams, descuenta la presión que
              fija el calentador seleccionado y verifica la presión de cada aparato — sobre tu plano
              PDF, sin fórmulas a mano. La teoría completa está en la{' '}
              <Link to="/docs/flow-agua-caliente" className="text-primary hover:underline">
                documentación de agua caliente
              </Link>
              .
            </p>
            <p>
              <Link
                to="/civilflow"
                className="inline-block text-primary font-semibold border border-outline-variant rounded-md px-4 py-2 mt-1 hover:bg-surface-container-low transition-colors"
              >
                Conoce Civil Flow →
              </Link>
            </p>
          </>
        ),
      }}
    />
  );
}

export default HotWaterPage;
