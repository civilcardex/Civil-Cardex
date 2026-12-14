import { Link } from 'react-router';
import ArticlePage from './ArticlePage.tsx';

// Detalle: tabla UC/UD del catálogo real de la app (APARATOS_DEF); valores editables por proyecto.
/** Artículo editorial de /aprender/ud-vs-uc: por qué suministro (UC) y desagüe (UD) usan tablas distintas.
 *  Ej: el mismo baño suma 3.7 UC de suministro y 8 UD de desagüe. */
function DrainageUnitsPage() {
  return (
    <ArticlePage
      data={{
        path: '/aprender/ud-vs-uc',
        titulo: 'UC vs UD: la tabla de suministro no es la tabla de desagüe',
        bajada:
          'UC (Unidades de Consumo) dimensiona el suministro a presión y UD (Unidades de Desagüe) dimensiona el desagüe por gravedad: confundirlas cambia el diseño de forma sistemática.',
        fecha: '12 de diciembre de 2026',
        autor: 'Equipo CivilCardex',
        secciones: [
          {
            titulo: 'Dos preguntas distintas',
            cuerpo: (
              <>
                <p>
                  Cada aparato sanitario participa en dos redes que van en{' '}
                  <strong>sentidos opuestos</strong>: la de suministro, que le lleva agua a presión
                  desde la acometida, y la de desagüe, que se lleva el agua ya usada hacia el
                  alcantarillado. Son dos diseños distintos, con hidráulica distinta, y cada uno
                  tiene su propia unidad de medida.
                </p>
                <p>
                  La pregunta del suministro es <strong>cuánto pide el aparato</strong>: cuánto
                  caudal necesita ver pasar para funcionar, ponderado por la probabilidad de que
                  esté abierto a la vez que los demás. Esa carga se mide en{' '}
                  <strong>UC (Unidades de Consumo)</strong>.
                </p>
                <p>
                  La pregunta del desagüe es otra: <strong>cuánto descarga el aparato</strong>
                  cuando se usa, y con qué instantaneidad lo hace. Esa descarga se mide en{' '}
                  <strong>UD (Unidades de Desagüe)</strong>. Un aparato puede pedir poco y descargar
                  mucho — o al revés —, y por eso las dos tablas no coinciden.
                </p>
                <div className="nota">
                  Piensa en dos fluidos distintos: el suministro es una red{' '}
                  <strong>presurizada y a demanda</strong> (el agua llega cuando se abre la llave);
                  el desagüe es una red <strong>de gravedad</strong> (el agua sale cuando el aparato
                  se vacía y baja por pendiente). Dos físicas, dos tablas.
                </div>
              </>
            ),
          },
          {
            titulo: 'UC: la probabilidad de uso simultáneo en la red a presión',
            cuerpo: (
              <>
                <p>
                  Las <strong>UC (Unidades de Consumo)</strong> no son caudales: son pesos
                  adimensionales que representan cuánto aporta cada aparato a la{' '}
                  <strong>probabilidad de uso simultáneo</strong> de la red. El método de Hunter las
                  suma por tramo y las convierte en el caudal probable de diseño mediante su curva
                  probabilística; cuanto más grande el tramo, menos probable es que todo esté
                  abierto a la vez, y el caudal crece más despacio que la suma de aparatos. Si
                  quieres el detalle de esa curva, lo desarrollamos en el artículo sobre el{' '}
                  <Link to="/aprender/metodo-hunter" className="text-primary hover:underline">
                    método de Hunter
                  </Link>
                  .
                </p>
                <p>
                  Como la red de suministro va a presión, las UC se asignan por{' '}
                  <strong>tipo de alimentación</strong>: un aparato puede tener UC de agua fría, de
                  agua caliente o de ambas, porque cada red se dimensiona por separado. El{' '}
                  <strong>Q (Caudal)</strong> probable de cada una sale de su propia suma de UC.
                </p>
              </>
            ),
          },
          {
            titulo: 'UD: la descarga instantánea que baja por gravedad',
            cuerpo: (
              <>
                <p>
                  Las <strong>UD (Unidades de Desagüe)</strong> representan la descarga instantánea
                  de cada aparato: el volumen que entrega de golpe a la red cuando se acciona. Un
                  inodoro no "pide" 4 nada en el desagüe: descarga su tanque entero en segundos, y
                  ese golpe es el que el ramal, el colector y el bajante tienen que absorber sin
                  obstruirse.
                </p>
                <p>
                  Por eso las UD se <strong>acumulan en cascada</strong>: el ramal suma las UD de
                  sus aparatos, el colector suma los ramales que recibe y el bajante suma todo lo
                  que baja por él. De ese total acumulado sale el{' '}
                  <strong>caudal de diseño sanitario</strong> con su propia curva de conversión —
                  distinta de la del suministro, porque el fenómeno es otro: descargas breves e
                  intensas en una red de gravedad y flujo parcial, no consumo simultáneo en una red
                  presurizada.
                </p>
                <div className="nota">
                  En el desagüe no hay "demanda" que optimizar: el agua{' '}
                  <strong>ya está en el aparato</strong> y hay que evacuarla. Por eso la UD de un
                  aparato pesado pesa mucho aunque su consumo de suministro sea modesto.
                </div>
              </>
            ),
          },
          {
            titulo: 'La tabla comparativa: mismos aparatos, dos números',
            cuerpo: (
              <>
                <p>
                  Estos son los valores de referencia del catálogo de la app (
                  <strong>UC (Unidades de Consumo)</strong> por red de suministro y{' '}
                  <strong>UD (Unidades de Desagüe)</strong> de descarga), editables por proyecto en
                  los parámetros de diseño:
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Aparato</th>
                      <th scope="col">UC agua fría</th>
                      <th scope="col">UC agua caliente</th>
                      <th scope="col">UD</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Inodoro con tanque</td>
                      <td>2.2</td>
                      <td>—</td>
                      <td>4</td>
                    </tr>
                    <tr>
                      <td>Lavamanos</td>
                      <td>0.5</td>
                      <td>0.5</td>
                      <td>2</td>
                    </tr>
                    <tr>
                      <td>Ducha</td>
                      <td>1.0</td>
                      <td>1.0</td>
                      <td>2</td>
                    </tr>
                    <tr>
                      <td>Lavaplatos</td>
                      <td>1.0</td>
                      <td>1.0</td>
                      <td>2</td>
                    </tr>
                    <tr>
                      <td>Tina</td>
                      <td>1.0</td>
                      <td>1.0</td>
                      <td>2</td>
                    </tr>
                    <tr>
                      <td>Lavadora</td>
                      <td>1.0</td>
                      <td>1.0</td>
                      <td>4</td>
                    </tr>
                    <tr>
                      <td>Lavadero</td>
                      <td>0.75</td>
                      <td>0.75</td>
                      <td>2</td>
                    </tr>
                    <tr>
                      <td>Orinal</td>
                      <td>2.2</td>
                      <td>—</td>
                      <td>5</td>
                    </tr>
                    <tr>
                      <td>Sanitario fluxómetro</td>
                      <td>6.0</td>
                      <td>—</td>
                      <td>6</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  Léela en columnas: el inodoro con tanque pide <strong>2.2 UC</strong> de agua fría
                  pero descarga <strong>4 UD</strong>; el fluxómetro, el aparato más "glotón" del
                  suministro (6.0 UC), descarga 6 UD. Ninguna columna es un múltiplo de la otra.
                </p>
                <div className="nota">
                  Dos casos borde que revelan la lógica de cada tabla: el <strong>sifón</strong>{' '}
                  vale <strong>0 UC</strong> (no consume suministro) pero <strong>2 UD</strong> (sí
                  descarga a la red); la <strong>nevera</strong> consume suministro (0.5 UC de agua
                  fría) pero descarga <strong>0 UD</strong>. Sin consumo puede haber descarga, y sin
                  descarga puede haber consumo.
                </div>
              </>
            ),
          },
          {
            titulo: 'Ejemplo del baño: 3.7 UC frente a 8 UD',
            cuerpo: (
              <>
                <p>
                  El mismo baño de siempre — lavamanos, inodoro con tanque y ducha — se dimensiona
                  dos veces, una por red:
                </p>
                <ol>
                  <li>
                    <strong>Suministro:</strong> 0.5 + 2.2 + 1.0 ={' '}
                    <strong>3.7 UC (Unidades de Consumo)</strong>. Ese total entra a la curva de
                    Hunter y da el caudal probable de agua fría (≈ 0.29 L/s), con el que se escogen
                    diámetros y se verifican pérdidas y presión.
                  </li>
                  <li>
                    <strong>Desagüe:</strong> 2 + 4 + 2 ={' '}
                    <strong>8 UD (Unidades de Desagüe)</strong>. Ese total alimenta la curva de
                    diseño sanitario del ramal y del bajante que lo recoge.
                  </li>
                </ol>
                <p>
                  <strong>El mismo baño, dos números, dos redes.</strong> Si usaras las 8 UD como si
                  fueran UC, el suministro saldría sobredimensionado; si usaras las 3.7 UC como UD,
                  el desagüe quedaría corto ante la descarga del inodoro. Cada red pide su tabla
                  porque cada red resuelve un problema físico distinto.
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
                    <strong>Usar la tabla equivocada para la red.</strong> Dimensionar el suministro
                    con UD (o el desagüe con UC) no produce un error aleatorio: produce un error{' '}
                    <em>sistemático</em>, que se repite en cada tramo del proyecto.
                  </li>
                  <li>
                    <strong>Creer que un aparato sin consumo no descarga.</strong> El sifón es el
                    contraejemplo clásico: 0 UC de suministro y 2 UD de descarga. Lo que no entra
                    por la llave puede entrar igual a la red de desagüe.
                  </li>
                  <li>
                    <strong>Sumar UD como si fueran UC en la curva de suministro.</strong> Las{' '}
                    <strong>UD (Unidades de Desagüe)</strong> no representan probabilidad de uso
                    simultáneo a presión; meterlas en la curva de Hunter infla el{' '}
                    <strong>Q (Caudal)</strong> probable y sobredimensiona tuberías de agua fría y
                    caliente.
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
              La tabla de este artículo reproduce los valores de referencia del catálogo de la app,
              editables por proyecto. Son valores de trabajo habituales en fontanería de
              edificaciones: confirme siempre la tabla de UC y UD que exija el código local
              aplicable a su proyecto antes de diseñar. Para profundizar en el criterio de
              autolimpieza del desagüe, consulte el artículo sobre{' '}
              <Link
                to="/aprender/fuerza-tractiva-sanitaria"
                className="text-primary hover:underline"
              >
                fuerza tractiva sanitaria
              </Link>{' '}
              y la{' '}
              <Link to="/docs/flow-redes-sanitarias" className="text-primary hover:underline">
                documentación de redes sanitarias
              </Link>
              .
            </p>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Calcula esto automáticamente
            </h2>
            <p>
              CivilFlow mantiene las dos tablas separadas en tu plano: acumula las UC (Unidades de
              Consumo) de cada tramo para el suministro con la curva de Hunter, y las UD (Unidades
              de Desagüe) para ramales, colectores y bajantes con su curva propia — cada red con su
              número, sin mezclarlos.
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

export default DrainageUnitsPage;
