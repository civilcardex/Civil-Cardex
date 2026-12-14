import { Link } from 'react-router';
import ArticlePage from './ArticlePage.tsx';

// Detalle (pedido usuario 2026-12-12): método racional pluvial con los coeficientes C y el chequeo
// de bajante por Wyly-Eaton (fórmula de ventilación sanitaria aplicada a pluvial) de /docs.
/** Artículo editorial de /aprender/metodo-racional-lluvias: el Q (Caudal) pluvial de una cubierta con Q = C·I·A.
 *  Ej: 96 m² con C = 0.95 e I = 120 mm/h dan Q ≈ 3.04 L/s, el ≈ 41% de un bajante de 4". */
function RationalRainMethodPage() {
  return (
    <ArticlePage
      data={{
        path: '/aprender/metodo-racional-lluvias',
        titulo: 'Método racional en aguas lluvias: Q = C·I·A sobre tu cubierta',
        bajada:
          'Cuánta agua cae sobre el área que drena a cada bajante y por qué el coeficiente C y la intensidad local deciden el diámetro.',
        fecha: '12 de diciembre de 2026',
        autor: 'Equipo CivilCardex',
        secciones: [
          {
            titulo: 'El problema: la lluvia no es un aparato',
            cuerpo: (
              <>
                <p>
                  El caudal de aguas lluvias no sale de una tabla de aparatos:{' '}
                  <strong>cae del cielo</strong> sobre cada porción de cubierta y hay que repartirlo
                  entre los bajantes y canales que la drenan. El punto de partida no es «cuántos
                  aparatos hay», sino <strong>cuánta área le toca a cada bajante</strong> — y de ahí
                  sale el Q (Caudal) de diseño de cada bajante.
                </p>
                <p>
                  Esa es la lógica del <strong>método racional</strong>: multiplicar el área que
                  aporta a un punto por la lluvia que cae sobre ella, corregida por cuánto de esa
                  agua efectivamente escurre. Tres factores — coeficiente de escorrentía C,
                  intensidad de lluvia I y área A — y todo el dimensionamiento pluvial de cubierta
                  cuelga de ellos.
                </p>
              </>
            ),
          },
          {
            titulo: 'La fórmula y la trampa de unidades: 3600 frente a 360',
            cuerpo: (
              <>
                <p>
                  En la práctica de edificaciones, con I en mm/h y A en m², el resultado sale
                  directo en L/s:
                </p>
                <div className="formula">Q = C · I · A / 3600 &nbsp;&nbsp;[L/s]</div>
                <p>
                  El 3600 no es mágico: 1 mm de lluvia sobre 1 m² es 1 litro de agua, y dividir
                  entre los 3600 segundos de una hora convierte el caudal horario a L/s. C es el
                  coeficiente de escorrentía, adimensional. El RAS 2000 expresa el mismo método en
                  m³/s con divisor 360:
                </p>
                <div className="formula">
                  Q = C · I · A / 360 &nbsp;&nbsp;[m³/s]
                  <br />Q [L/s] = C · I · A / 3600
                </div>
                <div className="nota">
                  <strong>La trampa:</strong> mezclar el 360 con unidades de L/s — o el 3600 con
                  m³/s — introduce un error de <strong>factor 1000</strong> en el caudal. Escribe
                  siempre en qué unidades está Q y en qué entran I y A antes de dividir.
                </div>
              </>
            ),
          },
          {
            titulo: 'C: el coeficiente de escorrentía según la superficie',
            cuerpo: (
              <>
                <p>
                  C resume qué fracción de la lluvia llega realmente a escurrir: una cubierta
                  metálica casi no absorbe nada y una zona verde absorbe buena parte. Los valores de
                  la documentación de la app:
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Tipo de superficie</th>
                      <th scope="col">C (escorrentía)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Cubierta impermeable</td>
                      <td>0.95–1.00</td>
                    </tr>
                    <tr>
                      <td>Cubierta metálica</td>
                      <td>0.95–1.00</td>
                    </tr>
                    <tr>
                      <td>Teja / placa de concreto</td>
                      <td>0.85–0.95</td>
                    </tr>
                    <tr>
                      <td>Zonas pavimentadas</td>
                      <td>0.70–0.95</td>
                    </tr>
                    <tr>
                      <td>Jardines / áreas verdes</td>
                      <td>0.10–0.25</td>
                    </tr>
                    <tr>
                      <td>Césped / suelo arenoso</td>
                      <td>0.05–0.10</td>
                    </tr>
                    <tr>
                      <td>Césped / suelo arcilloso</td>
                      <td>0.15–0.25</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  Dentro de cada fila el valor concreto lo fija el código o la especificación del
                  proyecto; lo que no es negociable es la familia: aplicar un C de jardín
                  (0.10–0.25) a una cubierta impermeable subestima el caudal por un factor de cuatro
                  a nueve. En la práctica, una cubierta impermeable o metálica trabaja con C ≈
                  0.95–1.00 — por eso el ejemplo usa C = 0.95.
                </p>
              </>
            ),
          },
          {
            titulo: 'I y A: la intensidad local y el área que realmente aporta',
            cuerpo: (
              <>
                <p>
                  La intensidad I no se inventa ni se copia de un texto genérico: sale de las{' '}
                  <strong>curvas IDF (Intensidad-Duración-Frecuencia)</strong> locales — en
                  Colombia, las del IDEAM — para el período de retorno que exija el código local.{' '}
                  <strong>No existe una I universal</strong>: la misma cubierta en dos ciudades
                  puede pedir bajantes de diámetro distinto solo por la lluvia de cada sitio.
                </p>
                <div className="nota">
                  Si tu I no tiene ciudad ni período de retorno declarados, no es un dato de diseño:
                  es una suposición. Declara de dónde salió y confírmala con la curva local del
                  proyecto antes de dimensionar.
                </div>
                <p>
                  A es el área aportante de cada bajante o canal, delimitada sobre el plano de
                  cubierta según pendientes y cumbreras, más el{' '}
                  <strong>50% de los muros verticales que descargan sobre la cubierta</strong>{' '}
                  (criterio de la app): un muro alto que vierte su lluvia al techo aporta área
                  aunque no figure como superficie horizontal.
                </p>
              </>
            ),
          },
          {
            titulo: 'Ejemplo verificado: una cubierta de 96 m² y su bajante',
            cuerpo: (
              <>
                <p>
                  Cubierta de 12 × 8 m drenando a un solo bajante: A = 96 m², C = 0.95 (impermeable)
                  e I = 120 mm/h <strong>ilustrativa</strong> — a reemplazar por la I local de las
                  curvas IDF:
                </p>
                <ol>
                  <li>
                    <strong>Área:</strong> 12 m × 8 m = <strong>96 m²</strong>.
                  </li>
                  <li>
                    <strong>Método racional:</strong> Q = 0.95 · 120 · 96 / 3600 ≈{' '}
                    <strong>3.04 L/s</strong>.
                  </li>
                  <li>
                    <strong>Bajante:</strong> 4" con Wyly-Eaton (fórmula de ventilación sanitaria
                    aplicada a pluvial; n = 0.011, r = 7/24) → Q<sub>cap</sub> ≈ 7.4 L/s, referencia
                    de la documentación de la app.
                  </li>
                  <li>
                    <strong>Chequeo:</strong> Q / Q<sub>cap</sub> = 3.04 / 7.4 ≈{' '}
                    <strong>41%</strong> ≤ 100% → cumple con margen.
                  </li>
                </ol>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Dato</th>
                      <th scope="col">Valor</th>
                      <th scope="col">Origen</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Área aportante A</td>
                      <td>96 m² (12 × 8 m)</td>
                      <td>Plano de cubierta</td>
                    </tr>
                    <tr>
                      <td>Coeficiente C</td>
                      <td>0.95</td>
                      <td>Cubierta impermeable</td>
                    </tr>
                    <tr>
                      <td>Intensidad I</td>
                      <td>120 mm/h (ilustrativa)</td>
                      <td>A reemplazar por la curva IDF local</td>
                    </tr>
                    <tr>
                      <td>Q de diseño</td>
                      <td>≈ 3.04 L/s</td>
                      <td>0.95 · 120 · 96 / 3600</td>
                    </tr>
                    <tr>
                      <td>
                        Q<sub>cap</sub> bajante 4"
                      </td>
                      <td>≈ 7.4 L/s</td>
                      <td>Wyly-Eaton, n = 0.011, r = 7/24</td>
                    </tr>
                    <tr>
                      <td>
                        Q / Q<sub>cap</sub>
                      </td>
                      <td>≈ 41% → cumple</td>
                      <td>Chequeo ≤ 100%</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  Si la I local fuera el doble, el bajante iría al ≈ 82% y quedaría al borde; con el
                  triple, incumpliría. El diámetro no lo decide la fórmula: lo decide la lluvia
                  declarada del sitio.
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
                    <strong>Mezclar el 360 con el 3600.</strong> Error clásico de factor 1000:
                    verifica en qué unidades está Q antes de dividir.
                  </li>
                  <li>
                    <strong>C de zona verde en cubierta impermeable.</strong> La superficie manda:
                    0.10–0.25 es para jardines; un techo impermeable o metálico va con 0.95–1.00.
                  </li>
                  <li>
                    <strong>I copiada de otra ciudad o sin período de retorno.</strong> No hay I
                    universal: curvas IDF (Intensidad-Duración-Frecuencia) locales (IDEAM en
                    Colombia), con el período que exija la norma local.
                  </li>
                  <li>
                    <strong>Olvidar los muros verticales.</strong> El área incluye el 50% de los
                    muros que descargan sobre la cubierta; omitirlos resta caudal sin justificación.
                  </li>
                  <li>
                    <strong>Delimitar mal el área por bajante.</strong> Un reparto equivocado
                    sobrecarga un bajante y deja otro ocioso, ambos «cumpliendo» sobre el papel.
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
              El método racional se presenta en la forma del RAS 2000 y de la norma local de lluvias
              aplicable: los coeficientes C son los de la documentación de la app y la intensidad I
              debe confirmarse siempre con la curva IDF local vigente. La I de 120 mm/h del ejemplo
              es ilustrativa y no sustituye ese dato.
            </p>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Calcula esto automáticamente
            </h2>
            <p>
              CivilFlow delimita el área aportante de cada bajante y canal, aplica el método
              racional con el C de cada superficie y la I local que declares, y chequea la capacidad
              contra Q<sub>cap</sub> — sobre tu plano PDF, sin hojas de cálculo paralelas.
            </p>
            <p>
              <Link
                to="/civilflow"
                className="inline-block text-primary font-semibold border border-outline-variant rounded-md px-4 py-2 mt-1 hover:bg-surface-container-low transition-colors"
              >
                Conoce Civil Flow →
              </Link>{' '}
              <Link
                to="/docs/flow-aguas-lluvias"
                className="inline-block text-primary font-semibold border border-outline-variant rounded-md px-4 py-2 mt-1 hover:bg-surface-container-low transition-colors"
              >
                Ver la documentación de aguas lluvias →
              </Link>
            </p>
          </>
        ),
      }}
    />
  );
}

export default RationalRainMethodPage;
