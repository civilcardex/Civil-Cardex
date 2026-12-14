import { Link } from 'react-router';
import ArticlePage from './ArticlePage.tsx';

// Detalle: red de gas (Gas) a baja presión con Renouard (fórmula de pérdida de carga en gas); el chequeo es la presión residual en el aparato más lejano.
function GasRenouardPage() {
  return (
    <ArticlePage
      data={{
        path: '/aprender/metodo-renouard-gas',
        titulo: 'Gas con Renouard: la presión se consume tramo a tramo',
        bajada:
          'En gas no manda Hazen-Williams: manda Renouard, y el chequeo real es que al aparato más lejano le quede presión para operar.',
        fecha: '12 de diciembre de 2026',
        autor: 'Equipo CivilCardex',
        secciones: [
          {
            titulo: 'El problema: gas a baja presión, un fluido compresible',
            cuerpo: (
              <>
                <p>
                  La red interna de gas trabaja a <strong>baja presión</strong> y con un fluido{' '}
                  <strong>compresible</strong>: el gas cambia de densidad a lo largo de la tubería a
                  medida que pierde presión. Por eso la fórmula de pérdidas del agua no sirve aquí
                  tal cual: usar Hazen-Williams —pensada para líquido incompresible— subestima o
                  sobrestima la caída según el tramo, y en gas una presión mal calculada no es un
                  detalle: es un aparato que no enciende o funciona mal.
                </p>
                <p>
                  Para este régimen manda la <strong>ecuación de Renouard</strong>, la que aplica la
                  tabla de diseño de gas de CivilFlow (en Colombia, la{' '}
                  <strong>NTC (Norma Técnica Colombiana) 3728</strong> en baja presión). El chequeo
                  final no es el caudal solo: es que la presión se vaya consumiendo tramo a tramo y
                  al aparato más lejano le quede presión residual para operar.
                </p>
              </>
            ),
          },
          {
            titulo: 'Las fórmulas de Renouard: ΔP y velocidad',
            cuerpo: (
              <>
                <p>
                  La pérdida de presión de un tramo y la velocidad del gas en él se calculan como:
                </p>
                <div className="formula">
                  &Delta;P = 23200 · L · q<sup>1.82</sup> · DR<sup>0.82</sup> / D<sub>i</sub>
                  <sup>4.82</sup> &nbsp;&nbsp;[mbar]
                  <br />V = (354 · q · 101.325) / (D<sub>i</sub>
                  <sup>2</sup> · P) &nbsp;&nbsp;[m/s]
                </div>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Variable</th>
                      <th scope="col">Significado</th>
                      <th scope="col">Unidad en la fórmula</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>&Delta;P</td>
                      <td>Pérdida de presión del tramo</td>
                      <td>mbar</td>
                    </tr>
                    <tr>
                      <td>L</td>
                      <td>
                        Longitud <strong>equivalente</strong> del tramo: la física más la de los
                        accesorios (codos, tees, válvulas)
                      </td>
                      <td>m</td>
                    </tr>
                    <tr>
                      <td>q</td>
                      <td>Caudal de diseño del tramo (ver sección siguiente)</td>
                      <td>m³/h</td>
                    </tr>
                    <tr>
                      <td>DR (densidad relativa)</td>
                      <td>
                        Densidad del gas respecto al aire: gas natural ≈ 0.6; GLP (Gas Licuado de
                        Petróleo) ≈ 1.5
                      </td>
                      <td>Adimensional</td>
                    </tr>
                    <tr>
                      <td>
                        D<sub>i</sub>
                      </td>
                      <td>
                        Diámetro <strong>interior</strong> del tubo
                      </td>
                      <td>mm</td>
                    </tr>
                    <tr>
                      <td>V con P</td>
                      <td>Velocidad del flujo, con P en presión absoluta</td>
                      <td>m/s con P en kPa abs</td>
                    </tr>
                  </tbody>
                </table>
                <div className="nota">
                  Dos conversiones mandan: el diámetro va en <strong>mm</strong> (no en metros como
                  en Hazen-Williams) y la velocidad usa la presión <strong>absoluta</strong> en kPa.
                  Y L es la longitud equivalente: un tramo con muchos accesorios pierde como un tubo
                  mucho más largo.
                </div>
              </>
            ),
          },
          {
            titulo: 'Caudal de diseño: simultaneidad, dos aparatos mayores y correcciones',
            cuerpo: (
              <>
                <p>
                  Cada aparato de gas aporta su consumo nominal de catálogo (m³/h; por ejemplo, la
                  estufa de 4 quemadores consume 1.35 m³/h en gas natural). El caudal del tramo no
                  suma todo instalado: los aparatos no coinciden siempre al máximo, y esa
                  simultaneidad se pondera con el factor <strong>fs</strong> según el número total
                  de aparatos del tramo:
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">N.º de aparatos</th>
                      <th scope="col">Factor fs</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>1–2</td>
                      <td>1.00</td>
                    </tr>
                    <tr>
                      <td>3–5</td>
                      <td>0.80</td>
                    </tr>
                    <tr>
                      <td>6–10</td>
                      <td>0.70</td>
                    </tr>
                    <tr>
                      <td>11–20</td>
                      <td>0.60</td>
                    </tr>
                    <tr>
                      <td>Más de 20</td>
                      <td>0.50</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  La otra ponderación clásica —la que describe la documentación de la app— pesa los
                  tipos presentes con el <strong>criterio de los 2 aparatos mayores</strong>: a los
                  dos tipos de mayor consumo se les cuenta la mitad y el resto suma completo.
                </p>
                <div className="formula">
                  q = (q<sub>1</sub>·n<sub>1</sub> + q<sub>2</sub>·n<sub>2</sub>) / 2 + Σ q
                  <sub>i</sub>·n<sub>i</sub> (resto)
                  <br />q<sub>diseño</sub> = máx( q · f<sub>alt</sub> · f<sub>temp</sub> · f
                  <sub>dens</sub>, 2.7 ) &nbsp;&nbsp;[m³/h]
                </div>
                <div className="nota">
                  Son dos maneras de ponderar la misma simultaneidad (por número total de aparatos,
                  o por tipos con los 2 mayores): se aplica una, no se multiplican ambas. Aun así
                  falta el sitio: las correcciones{' '}
                  <strong>
                    f<sub>alt</sub>
                  </strong>{' '}
                  (altitud, 101.325/P<sub>atm</sub>),{' '}
                  <strong>
                    f<sub>temp</sub>
                  </strong>{' '}
                  (temperatura del gas) y{' '}
                  <strong>
                    f<sub>dens</sub>
                  </strong>{' '}
                  (densidad relativa) ajustan el caudal a la ciudad y al gas del proyecto, con un{' '}
                  <strong>piso de 2.7 m³/h</strong> de diseño aunque la cuenta dé menos. Ojo: los
                  aparatos de gas no entran por <strong>UC (Unidades de Consumo)</strong> ni por{' '}
                  <strong>UD (Unidades de Desagüe)</strong>, sino por su consumo en m³/h — son
                  tablas distintas, como explica{' '}
                  <Link to="/aprender/ud-vs-uc" className="text-primary hover:underline">
                    UC vs. UD: dos tablas que no se mezclan
                  </Link>
                  .
                </div>
              </>
            ),
          },
          {
            titulo: 'Presión tramo a tramo: la caída se hereda aguas abajo',
            cuerpo: (
              <>
                <p>
                  La red se calcula en cadena desde la acometida: la presión final de un tramo es la
                  inicial del siguiente.
                </p>
                <div className="formula">
                  P<sub>fin</sub> = P<sub>ini</sub> − &Delta;P &nbsp;&nbsp;[mbar]
                </div>
                <p>
                  Por eso el diseño no se chequea tramo por tramo aislado: la pérdida se{' '}
                  <strong>acumula</strong> por la rama y el valor que manda es la presión que queda
                  en el aparato más lejano. La tabla de la app verifica cada tramo cuando{' '}
                  <strong>V ≤ 10 m/s</strong>, la pérdida es positiva y la{' '}
                  <strong>pérdida acumulada</strong> queda bajo el máximo que fije el código o el
                  operador aplicable (en Colombia, ΔP acumulada ≤ 9.81 mbar según la NTC 3728).
                </p>
                <p>
                  En la práctica el orden de chequeo es: caudal de diseño del tramo → ΔP de Renouard
                  → presión heredada al siguiente → presión residual en el aparato más lejano y
                  velocidad en todo el recorrido. Un primer tramo perfecto no dice nada del último
                  aparato.
                </p>
              </>
            ),
          },
          {
            titulo: 'Ejemplo numérico verificado: estufa + calentador',
            cuerpo: (
              <>
                <p>
                  Una vivienda con <strong>estufa de 4 quemadores (1.35 m³/h)</strong> y{' '}
                  <strong>calentador de paso de 11 L/min (1.88 m³/h)</strong>, consumos de gas
                  natural del catálogo de la app. Son 2 aparatos: <strong>fs = 1.00</strong>.
                </p>
                <ol>
                  <li>
                    <strong>Caudal probable:</strong> 1.00 × (1.35 + 1.88) ={' '}
                    <strong>3.23 m³/h</strong>.
                  </li>
                  <li>
                    <strong>Caudal de diseño:</strong> con correcciones de sitio = 1.00 (hipótesis
                    didáctica para aislar la cuenta), q<sub>diseño</sub> = máx(3.23, 2.7) ={' '}
                    <strong>3.23 m³/h</strong> — manda el cálculo, no el piso.
                  </li>
                  <li>
                    <strong>Tramo principal:</strong> L = 8 m (equivalente, con accesorios), D
                    <sub>i</sub> = 15 mm, DR = 0.6 (gas natural). Renouard:
                  </li>
                </ol>
                <div className="formula">
                  &Delta;P = 23200 · 8 · 3.23<sup>1.82</sup> · 0.6<sup>0.82</sup> / 15
                  <sup>4.82</sup> ≈ <strong>2.21 mbar</strong>
                  <br />V = 354 · 3.23 · 101.325 / (15<sup>2</sup> · 101.325) ≈{' '}
                  <strong>5.08 m/s</strong>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Tramo en cadena</th>
                      <th scope="col">L (m)</th>
                      <th scope="col">&Delta;P del tramo (mbar)</th>
                      <th scope="col">&Delta;P acumulada (mbar)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Principal (como arriba)</td>
                      <td>8</td>
                      <td>≈ 2.21</td>
                      <td>≈ 2.21</td>
                    </tr>
                    <tr>
                      <td>
                        Segundo tramo, mismo D<sub>i</sub> y q de diseño
                      </td>
                      <td>6</td>
                      <td>≈ 1.66</td>
                      <td>≈ 3.87</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  La velocidad (5.08 m/s) cumple el tope de 10 m/s, pero fíjate en la segunda
                  columna de la derecha: al sumar el segundo tramo, la presión ya consumida es{' '}
                  <strong>≈ 3.87 mbar</strong>. Ese acumulado es el que hay que seguir sumando hasta
                  el aparato más lejano y contrastar con su presión mínima de operación: en gas, la
                  presión se <strong>gasta por el camino</strong>.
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
                    <strong>Usar Hazen-Williams en gas.</strong> Es una fórmula de líquido
                    incompresible; en gas a baja presión el fluido es compresible y manda Renouard,
                    con D<sub>i</sub> en mm y ΔP en mbar.
                  </li>
                  <li>
                    <strong>Usar la L nominal sin equivalencias.</strong> Los accesorios suman
                    longitud equivalente: ignorarlos subestima L y toda la pérdida del tramo.
                  </li>
                  <li>
                    <strong>Olvidar las correcciones de altitud y densidad.</strong> f<sub>alt</sub>
                    , f<sub>temp</sub> y f<sub>dens</sub> mueven el caudal de diseño según la ciudad
                    y el gas (DR ≈ 0.6 en natural, ≈ 1.5 en GLP): sin ellas, el mismo tubo "cumple"
                    en el papel y falla en la altura real.
                  </li>
                  <li>
                    <strong>Verificar solo el primer tramo.</strong> La presión se consume en
                    cascada: el chequeo que manda es la presión residual en el aparato más lejano y
                    la ΔP acumulada de la rama, no el primer ΔP.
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
              Ecuación de Renouard, factor de simultaneidad fs, correcciones y piso de 2.7 m³/h
              según la documentación de CivilFlow; en Colombia rige la{' '}
              <strong>NTC (Norma Técnica Colombiana) 3728</strong>. Confirme la norma local de gas
              aplicable al proyecto (límites de velocidad y de ΔP acumulada, presiones del operador)
              antes de diseñar.
            </p>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Calcula esto automáticamente
            </h2>
            <p>
              CivilFlow encadena la red de gas tramo por tramo: acumula los consumos por aparato con
              su factor de simultaneidad, aplica las correcciones del sitio con el piso de 2.7 m³/h,
              calcula ΔP y velocidad por Renouard con la longitud equivalente y verifica la presión
              residual de cada aparato — sobre tu plano PDF, sin fórmulas a mano. La teoría completa
              está en la{' '}
              <Link to="/docs/flow-red-de-gas" className="text-primary hover:underline">
                documentación de la red de gas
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

export default GasRenouardPage;
