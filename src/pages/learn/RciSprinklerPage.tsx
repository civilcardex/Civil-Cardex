import { Link } from 'react-router';
import ArticlePage from './ArticlePage.tsx';

// Detalle: verificación densidad/área de rociadores con los valores HZ del motor RCI y el ejemplo de la documentación de contra incendios.
/** Artículo editorial de /aprender/rociadores-densidad-area: método densidad/área de NFPA (National Fire Protection Association) 13 para rociadores de la RCI (Red Contra Incendio).
 *  Ej: riesgo leve con S máx. 4.60 m deja una DMR (distancia máxima del rociador al muro) de 2.30 m. */
function RciSprinklerPage() {
  return (
    <ArticlePage
      data={{
        path: '/aprender/rociadores-densidad-area',
        titulo: 'Rociadores por densidad/área: qué son S y L y de dónde sale «Requeridos»',
        bajada:
          'La franja del visor pide S y L en metros; detrás de esos dos números está toda la verificación NFPA 13 de cobertura por riesgo.',
        fecha: '12 de diciembre de 2026',
        autor: 'Equipo CivilCardex',
        secciones: [
          {
            titulo: 'El problema: repartir rociadores en el plano no basta',
            cuerpo: (
              <>
                <p>
                  Dibujar rociadores bien repartidos sobre el piso no demuestra nada: cada uno debe
                  cubrir su área con una <strong>densidad mínima de agua</strong> (litros por minuto
                  por metro cuadrado) según el <strong>riesgo</strong> de ese piso. Un rociador
                  lejos de sus vecinos deja huecos sin agua; uno demasiado cerca encarece el sistema
                  sin mejorar la cobertura.
                </p>
                <p>
                  Por eso el diseño de la RCI (Red Contra Incendio) no se verifica contando símbolos
                  en el dibujo, sino comparando dos cosas: la{' '}
                  <strong>densidad que exige el riesgo</strong> y el <strong>área de diseño</strong>{' '}
                  que debe quedar cubierta desde el rociador más remoto. Esa comparación es el
                  método de <strong>densidad/área</strong> de la NFPA (National Fire Protection
                  Association) 13.
                </p>
              </>
            ),
          },
          {
            titulo: 'El método densidad/área: caudal por rociador',
            cuerpo: (
              <>
                <p>
                  Cada rociador debe entregar el caudal que resulta de aplicar la densidad del
                  riesgo sobre el área efectiva que cubre:
                </p>
                <div className="formula">
                  q = densidad × S<sub>ef</sub> × L<sub>ef</sub> &nbsp;&nbsp;[L/min]
                  <br />S<sub>ef</sub> × L<sub>ef</sub> = max(S, 2·Dmuro) × max(L, 2·Dmuro)
                  &nbsp;&nbsp;[m²]
                </div>
                <p>
                  S (separación entre rociadores de un ramal) y L (separación entre ramales) son los
                  dos lados de la retícula que forma el piso. El área <strong>efectiva</strong> usa
                  por cada lado el mayor valor entre la separación y el doble de Dmuro (distancia
                  del rociador al muro): el rociador junto al muro cubre también hasta el muro.
                </p>
                <p>
                  En el motor, la densidad de cada riesgo está guardada en gpm/ft² (gpm, galones por
                  minuto; ft², pies cuadrados): 0.10 en riesgo leve, 0.15 y 0.20 en ordinario G1 y
                  G2, 0.30 y 0.40 en extra G1 y G2. La tabla la presenta convertida a L/min·m²
                  multiplicando por 40.746 (1 gpm/ft² = 40.746 L/min·m²). La DMR (distancia máxima
                  del rociador al muro) de cada riesgo es la mitad de su S máx.
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Riesgo</th>
                      <th scope="col">Densidad (L/min·m²)</th>
                      <th scope="col">Área de diseño (ft²)</th>
                      <th scope="col">S máx. (m)</th>
                      <th scope="col">DMR (m)</th>
                      <th scope="col">Gabinetes (gpm)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Riesgo leve</td>
                      <td>4.07</td>
                      <td>1500</td>
                      <td>4.60</td>
                      <td>2.30</td>
                      <td>100</td>
                    </tr>
                    <tr>
                      <td>Riesgo ordinario G1</td>
                      <td>6.11</td>
                      <td>1500</td>
                      <td>4.60</td>
                      <td>2.30</td>
                      <td>250</td>
                    </tr>
                    <tr>
                      <td>Riesgo ordinario G2</td>
                      <td>8.15</td>
                      <td>1500</td>
                      <td>4.60</td>
                      <td>2.30</td>
                      <td>250</td>
                    </tr>
                    <tr>
                      <td>Riesgo extra G1</td>
                      <td>12.22</td>
                      <td>2500</td>
                      <td>3.70</td>
                      <td>1.85</td>
                      <td>500</td>
                    </tr>
                    <tr>
                      <td>Riesgo extra G2</td>
                      <td>16.30</td>
                      <td>2500</td>
                      <td>3.70</td>
                      <td>1.85</td>
                      <td>500</td>
                    </tr>
                  </tbody>
                </table>
                <div className="nota">
                  El área de diseño de la tabla es la base del riesgo. Según altura de techo,
                  respuesta rápida o sistema seco, el área que manda en el cálculo puede ajustarse;
                  lo que no cambia es la densidad ni la S máx. de cada fila.
                </div>
              </>
            ),
          },
          {
            titulo: 'S y L en tu proyecto: qué pasa si los superas',
            cuerpo: (
              <>
                <p>
                  En la franja del visor, S y L son <strong>editables en metros</strong>: definen la
                  retícula de rociadores de tu piso. Si S o L superan el máximo del riesgo (la
                  columna S máx. de la tabla anterior), el área efectiva por rociador crece y, a
                  igual descarga, la densidad real sobre esa superficie baja: queda una zona más
                  grande recibiendo el agua de un solo rociador.
                </p>
                <p>
                  De ahí sale el contador de <strong>«Requeridos»</strong>: los rociadores que deben
                  instalarse y quedar <strong>fluyendo</strong> para cubrir el área de diseño
                  contados desde el más remoto. En concepto es el área de diseño dividida entre el
                  área efectiva de cada rociador, ajustada por la geometría del piso — la app lo
                  cuenta sobre el dibujo, no sobre una retícula ideal.
                </p>
                <div className="nota">
                  «Requeridos» no es el total de rociadores dibujados en el edificio. Es solo los
                  que caen dentro del área de diseño: el resto existe en el plano, pero en el
                  incendio de diseño no fluye.
                </div>
              </>
            ),
          },
          {
            titulo: 'DMR: el ramal tampoco puede alejarse del muro',
            cuerpo: (
              <>
                <p>
                  La DMR (distancia máxima del rociador al muro) limita también el otro borde de la
                  cobertura: ningún ramal puede quedar más lejos del muro que la mitad de la
                  separación máxima del riesgo, porque la esquina entre el último rociador y la
                  pared quedaría sin agua suficiente.
                </p>
                <div className="formula">DMR = S máx ÷ 2</div>
                <p>
                  Con riesgo leve (S máx. 4.60 m) la DMR queda en <strong>2.30 m</strong>; con
                  riesgo extra G1 (S máx. 3.70 m) baja a <strong>1.85 m</strong>. El chequeo marca{' '}
                  <strong>CUMPLE</strong> cuando el ramal dibujado queda dentro de su DMR. Si el
                  diseñador adoptó un Dmuro más restrictivo que la norma, manda el menor de los dos.
                </p>
              </>
            ),
          },
          {
            titulo: 'Ejemplo verificado: riesgo leve, 7 rociadores fluyendo',
            cuerpo: (
              <>
                <p>El ejemplo de verificación de la documentación de contra incendios:</p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Dato del ejemplo</th>
                      <th scope="col">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Riesgo</td>
                      <td>Leve</td>
                    </tr>
                    <tr>
                      <td>Área de diseño</td>
                      <td>1,066.24 ft²</td>
                    </tr>
                    <tr>
                      <td>Rociadores fluyendo</td>
                      <td>7</td>
                    </tr>
                    <tr>
                      <td>Rociador más remoto</td>
                      <td>16.34 gpm (≈ 61.9 L/min) a 8.51 psi</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  Léelo al revés: los <strong>7 rociadores que fluyen</strong> son los «Requeridos»
                  del área de diseño, y el cálculo arranca desde el más remoto entregando{' '}
                  <strong>16.34 gpm (≈ 61.9 L/min) a 8.51 psi</strong>. De ahí hacia la fuente se
                  encadena la presión de cada ramal hasta completar la demanda de la red.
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
                    <strong>Copiar S y L de otro riesgo.</strong> Una retícula válida para riesgo
                    leve (S máx. 4.60 m) supera el máximo de un riesgo extra (3.70 m) y deja huecos
                    sin cobertura.
                  </li>
                  <li>
                    <strong>Dibujar el ramal lejos del muro.</strong> Aunque S y L cumplan, un ramal
                    fuera de la DMR deja la esquina sin agua: el chequeo de muro es independiente
                    del de separaciones.
                  </li>
                  <li>
                    <strong>Piso definido sin gabinete dibujado.</strong> Si el piso tiene su salida
                    definida en Pisos pero el gabinete de manguera no está dibujado, la franja lo
                    avisa: la demanda de gabinetes del riesgo también debe entrar al cálculo.
                  </li>
                  <li>
                    <strong>Contar los dibujados como si todos fluyeran.</strong> Solo fluyen los
                    «Requeridos» dentro del área de diseño, contados desde el más remoto. El resto
                    del piso no participa en el incendio de diseño.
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
              Criterios de densidad/área, separaciones y DMR (distancia máxima del rociador al muro)
              de la NFPA (National Fire Protection Association) 13, junto con la norma local de PCI
              (Protección Contra Incendio) del país del proyecto. CivilFlow verifica sobre tu
              dibujo; no reemplaza al diseñador de PCI.
            </p>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Calcula esto automáticamente
            </h2>
            <p>
              CivilFlow parte de tu S y L, aplica la densidad y el área de diseño del riesgo, cuenta
              los «Requeridos» desde el más remoto sobre el dibujo y chequea la DMR de cada ramal —
              sin fórmulas a mano. La teoría completa está en la{' '}
              <Link to="/docs/flow-contra-incendios" className="text-primary hover:underline">
                documentación de contra incendios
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

export default RciSprinklerPage;
