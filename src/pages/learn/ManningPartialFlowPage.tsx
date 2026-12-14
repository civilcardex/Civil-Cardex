import { Link } from 'react-router';
import ArticlePage from './ArticlePage.tsx';
import { LearnTable, diameterExampleRows, slopeExampleRows } from './learnExampleTables.tsx';

/** Filas de criterios propias de esta página (la fila de τ difiere de la de fuerza tractiva). */
const criteriaRows = [
  [
    'Velocidad mínima (autolimpieza)',
    '≥ 0.45 m/s',
    'Que el arrastre mueva los sólidos en caudales bajos',
  ],
  ['Velocidad máxima', '≤ 4.00 m/s', 'Erosión y ruido; no «lavar» el tubo a costa de dañarlo'],
  ['Llenado máximo y/D', '≤ 0.75', 'Ventilación del flujo parcial y margen ante picos'],
  [
    'Fuerza tractiva τ',
    '≥ 0.10 kg/m² (mín.) · 0.15 kg/m² (recom.)',
    'Autolimpieza: que el agua «jale» los sedimentos',
  ],
] as const;

// Detalle (pedido usuario 2026-12-12): flujo parcial con Manning (formula de flujo en tuberia)
// y los mismos ejemplos numéricos ya publicados en el artículo de fuerza tractiva sanitaria.
/** Artículo editorial de /aprender/manning-flujo-parcial: del caudal de diseño al tirante, la velocidad y el régimen reales.
 *  Ej: PVC de 4" con Q (Caudal) = 2 L/s y S = 1% fluye con y/D 0.40 y V 0.68 m/s, no a tubo lleno. */
function ManningPartialFlowPage() {
  return (
    <ArticlePage
      data={{
        path: '/aprender/manning-flujo-parcial',
        titulo: 'Manning en flujo parcial: tirante, velocidad y Froude en la red sanitaria',
        bajada:
          'La red sanitaria no va a tubo lleno; con el caudal de diseño hay que averiguar a qué tirante fluye realmente y con qué velocidad.',
        fecha: '12 de diciembre de 2026',
        autor: 'Equipo CivilCardex',
        secciones: [
          {
            titulo: 'El problema: el tubo casi nunca va lleno',
            cuerpo: (
              <>
                <p>
                  Una red sanitaria de gravedad trabaja casi siempre{' '}
                  <strong>a flujo parcial</strong>: el Q (Caudal) de diseño llena solo una fracción
                  de la tubería y el resto es aire. Ese aire no es un detalle: deja espacio para los
                  picos de descarga, permite la ventilación del flujo y cambia por completo la
                  geometría hidráulica frente a la de un tubo lleno.
                </p>
                <p>
                  Diseñar «a tubo lleno» engaña: finge que el agua ocupa toda la sección y no dice a
                  qué tirante ni a qué velocidad corre realmente. La{' '}
                  <strong>velocidad de tubo lleno no es la velocidad real</strong>.
                </p>
              </>
            ),
          },
          {
            titulo: 'La fórmula: Manning a tubo lleno como punto de partida',
            cuerpo: (
              <>
                <p>
                  El caudal que una tubería puede transportar por gravedad se estima con la fórmula
                  de <strong>Manning (formula de flujo en tuberia)</strong>, aplicada primero a tubo
                  lleno: A es el área hidráulica, S la pendiente en m/m, n la rugosidad del material
                  (PVC sanitario: n ≈ 0.009 en la app) y R<sub>h</sub> el radio hidráulico, R
                  <sub>h</sub> = A / P<sub>mojado</sub>.
                </p>
                <div className="formula">
                  Q = (1/n) · A · R<sub>h</sub>
                  <sup>2/3</sup> · √S
                </div>
                <p>
                  A tubo lleno el perímetro mojado es toda la circunferencia y R<sub>h</sub> = D/4.
                  Despejando el diámetro (Q en m³/s, resultado en mm) se obtiene el punto de partida
                  clásico para escoger el diámetro comercial:
                </p>
                <div className="formula">
                  D = ((Q · n) / (1.754 · √S))
                  <sup>3/8</sup> · 1000 &nbsp;&nbsp;[mm]
                </div>
                <p>
                  Úsala solo como eso: un <strong>punto de partida, no el resultado final</strong> —
                  el tirante real se verifica después, con el diámetro ya escogido.
                </p>
              </>
            ),
          },
          {
            titulo: 'El procedimiento real: de Q lleno al tirante verdadero',
            cuerpo: (
              <>
                <p>
                  Con el diámetro escogido, el procedimiento completo es el que aplica tramo por
                  tramo la tabla sanitaria de la app:
                </p>
                <ol>
                  <li>
                    <strong>
                      Caudal a tubo lleno (Q<sub>o</sub>):
                    </strong>{' '}
                    cuanto transportaría la tubería llena, con Manning y R<sub>h</sub> = D/4.
                  </li>
                  <li>
                    <strong>
                      Razón q/Q<sub>o</sub>:
                    </strong>{' '}
                    el caudal de diseño del tramo dividido por Q<sub>o</sub>; ese cociente es la
                    puerta de entrada al flujo parcial.
                  </li>
                  <li>
                    <strong>Geometría parcialmente llena:</strong> con q/Q<sub>o</sub> se obtiene
                    y/D (el ángulo del arco mojado crece con el tirante, no linealmente).
                  </li>
                  <li>
                    <strong>Valores reales:</strong> con y/D se calculan el radio hidráulico real,
                    la velocidad real y la fuerza tractiva τ = 1000 · R<sub>h</sub> · S [kg/m²].
                  </li>
                  <li>
                    <strong>Régimen:</strong> el número de Froude (número adimensional que compara
                    inercia con gravedad) dice si el flujo es subcrítico o supercrítico.
                  </li>
                </ol>
                <div className="nota">
                  La cadena correcta es Q → Q<sub>o</sub> → q/Q<sub>o</sub> → y/D → velocidad real,
                  y recién ahí τ y Froude.
                </div>
              </>
            ),
          },
          {
            titulo: 'Ejemplos numéricos: la pendiente manda, el diámetro engaña',
            cuerpo: (
              <>
                <p>
                  Los mismos ejemplos del artículo de fuerza tractiva sanitaria, con el
                  procedimiento de arriba (PVC, n = 0.009). <strong>Caso 1 — la pendiente:</strong>{' '}
                  4" (diámetro interior ≈ 100 mm) con Q = 2 L/s:
                </p>
                <LearnTable
                  columns={['Pendiente', 'y/D', 'V real (m/s)', 'τ (kg/m²)', 'Chequeo']}
                  rows={slopeExampleRows}
                />
                <p>
                  Al aplanar la pendiente el tubo va más lleno (y/D 0.40 → 0.51), pero V baja a 0.49
                  m/s y τ cae a 0.10 kg/m²: deja de autolimpiarse, porque S pesa más que R
                  <sub>h</sub> en τ = 1000 · R<sub>h</sub> · S.
                </p>
                <p>
                  <strong>Caso 2 — el diámetro:</strong> Q = 1 L/s y S = 0.5%, 4" (100 mm) contra 6"
                  (≈ 150 mm):
                </p>
                <LearnTable
                  columns={['Tubería', 'y/D', 'V real (m/s)', 'τ (kg/m²)', 'Chequeo']}
                  rows={diameterExampleRows}
                />
                <p>
                  Subir de 4" a 6" <strong>no arregla nada</strong>: tirante superficial (y/D =
                  0.21), τ baja de 0.10 a 0.09 kg/m² y V no mejora. Sin subir la pendiente, el
                  diámetro mayor no arregla la autolimpieza.
                </p>
              </>
            ),
          },
          {
            titulo: 'Criterios de chequeo del flujo parcial',
            cuerpo: (
              <>
                <p>
                  Con tirante y velocidad reales, cada tramo se verifica contra los criterios de
                  referencia de la app (ajustables por perfil de proyecto):
                </p>
                <LearnTable
                  columns={['Criterio', 'Valor de referencia', 'Qué controla']}
                  rows={criteriaRows}
                />
                <p>
                  <strong>Profundiza en τ:</strong> qué es la fuerza tractiva, por qué depende de la
                  pendiente y cómo se verifica tramo a tramo, en el artículo de{' '}
                  <Link
                    to="/aprender/fuerza-tractiva-sanitaria"
                    className="text-primary font-semibold hover:underline"
                  >
                    fuerza tractiva sanitaria
                  </Link>
                  .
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
                    <strong>Diseñar a tubo lleno y dar el tramo por resuelto.</strong> El diámetro
                    despejado de Manning es solo el punto de partida: sin flujo parcial no se
                    conocen tirante ni velocidad reales.
                  </li>
                  <li>
                    <strong>Tomar la velocidad de tubo lleno como real.</strong> En flujo parcial el
                    área mojada es otra: la velocidad real (con el Q desde las UD (Unidades de
                    Desagüe)) es la que se chequea.
                  </li>
                  <li>
                    <strong>Cambiar el diámetro en vez de la pendiente.</strong> Si τ o V no
                    cumplen, subir de 4" a 6" no las arregla: el tirante se superficializa y τ baja.
                  </li>
                  <li>
                    <strong>Ignorar el régimen.</strong> Sin el número de Froude no se sabe si el
                    flujo es subcrítico o supercrítico.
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
              Manning es hidráulica general de flujo por gravedad; n depende del material (PVC ≈
              0.009 en la app) y los criterios deben verificarse contra el código y la
              especificación local; son los valores de referencia de la app.
            </p>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Calcula esto automáticamente
            </h2>
            <p>
              CivilFlow calcula por tramo caudal a tubo lleno, q/Q<sub>o</sub>, tirante y velocidad
              reales, Froude y τ — sobre tu plano PDF.
            </p>
            <p>
              <Link
                to="/civilflow"
                className="inline-block text-primary font-semibold border border-outline-variant rounded-md px-4 py-2 mt-1 hover:bg-surface-container-low transition-colors"
              >
                Conoce Civil Flow →
              </Link>{' '}
              <Link
                to="/docs/flow-redes-sanitarias"
                className="inline-block text-primary font-semibold border border-outline-variant rounded-md px-4 py-2 mt-1 hover:bg-surface-container-low transition-colors"
              >
                Ver la documentación de redes sanitarias →
              </Link>
            </p>
          </>
        ),
      }}
    />
  );
}

export default ManningPartialFlowPage;
