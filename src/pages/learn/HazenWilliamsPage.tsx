import { Link } from 'react-router';
import ArticlePage from './ArticlePage.tsx';

// Detalle: pérdidas por fricción con Hazen-Williams en SI; ejemplo numérico del baño del artículo de Hunter (Q≈0.29 L/s).
/** Artículo editorial de /aprender/perdidas-hazen-williams: de caudal probable a presión en el aparato con Hazen-Williams.
 *  Ej: mismo Q con D interior 20.9 mm → hf≈0.42 m; con 15.8 mm → hf≈1.66 m. */
function HazenWilliamsPage() {
  return (
    <ArticlePage
      data={{
        path: '/aprender/perdidas-hazen-williams',
        titulo:
          'Pérdidas por fricción con Hazen-Williams: del caudal probable a la presión del aparato',
        bajada:
          'Calcular bien el caudal probable no basta: si el diámetro es chico, la fricción se come la presión antes de que el agua llegue al aparato más desfavorable.',
        fecha: '12 de diciembre de 2026',
        autor: 'Equipo CivilCardex',
        secciones: [
          {
            titulo: 'El problema: caudal correcto no es presión suficiente',
            cuerpo: (
              <>
                <p>
                  Dimensionar una red presurizada exige dos verificaciones: la de{' '}
                  <strong>caudal</strong> (que la tubería transporte el <strong>Q (Caudal)</strong>{' '}
                  probable) y la de <strong>presión</strong> (que al aparato más desfavorable le
                  llegue su mínimo de funcionamiento).
                </p>
                <p>
                  Un tramo puede cumplir el caudal y dejar sin presión la ducha del último piso,
                  porque tubería y accesorios <strong>consumen presión por fricción</strong>. La
                  cadena completa es:{' '}
                  <strong>
                    UC (Unidades de Consumo) → Q (método de Hunter) → diámetro → pérdidas → presión
                    en el aparato
                  </strong>
                  ; para las pérdidas se usa <strong>Hazen-Williams</strong>.
                </p>
              </>
            ),
          },
          {
            titulo: 'La fórmula de Hazen-Williams en unidades SI',
            cuerpo: (
              <>
                <p>
                  En el Sistema Internacional, la pérdida por fricción (h<sub>f</sub>) de un tramo
                  se calcula como:
                </p>
                <div className="formula">
                  h<sub>f</sub> = 10.67 · L · Q<sup>1.852</sup> / (C<sup>1.852</sup> · D
                  <sup>4.87</sup>) &nbsp;&nbsp;[m]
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
                      <td>L</td>
                      <td>
                        Longitud total, con la{' '}
                        <strong>longitud equivalente de los accesorios</strong> (codos, tees,
                        válvulas)
                      </td>
                      <td>m</td>
                    </tr>
                    <tr>
                      <td>Q (Caudal)</td>
                      <td>Caudal probable de diseño del tramo</td>
                      <td>m³/s</td>
                    </tr>
                    <tr>
                      <td>C</td>
                      <td>Coeficiente según el material de la tubería</td>
                      <td>Adimensional</td>
                    </tr>
                    <tr>
                      <td>D</td>
                      <td>
                        Diámetro <strong>interior</strong> de la tubería
                      </td>
                      <td>m</td>
                    </tr>
                  </tbody>
                </table>
                <div className="nota">
                  Q (Caudal) va en <strong>m³/s</strong> y D en <strong>metros</strong>: meter L/s o
                  mm sin convertir produce pérdidas absurdas. La longitud equivalente también suma:
                  ignorarla subestima L y toda la pérdida.
                </div>
              </>
            ),
          },
          {
            titulo: 'Valores de C que usa la app según el material',
            cuerpo: (
              <>
                <p>
                  El coeficiente C resume qué tan lisa es la pared interior: mayor C, menor
                  fricción. Valores de referencia de la app para tubería nueva:
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Material</th>
                      <th scope="col">C</th>
                      <th scope="col">Lectura práctica</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>PVC (policloruro de vinilo)</td>
                      <td>150</td>
                      <td>El más liso: menor pérdida a igual diámetro</td>
                    </tr>
                    <tr>
                      <td>PE (polietileno)</td>
                      <td>140</td>
                      <td>Liso, con algo más de fricción que el PVC</td>
                    </tr>
                    <tr>
                      <td>Cobre</td>
                      <td>130–140</td>
                      <td>Rango intermedio según el acabado interior</td>
                    </tr>
                    <tr>
                      <td>Acero galvanizado</td>
                      <td>120</td>
                      <td>El más rugoso de los cuatro</td>
                    </tr>
                  </tbody>
                </table>
              </>
            ),
          },
          {
            titulo: 'Qué mandan los exponentes',
            cuerpo: (
              <>
                <p>
                  El caudal va elevado a 1.852:{' '}
                  <strong>
                    duplicar Q (Caudal) multiplica h<sub>f</sub> por 2<sup>1.852</sup> ≈ 3.6
                  </strong>
                  . Un error pequeño en la estimación del caudal probable se amplifica en la
                  pérdida.
                </p>
                <p>
                  El exponente que manda es el del diámetro,{' '}
                  <strong>
                    D<sup>4.87</sup>
                  </strong>
                  : reducir D a la mitad multiplica la pérdida por casi 29. Por eso el ejemplo
                  siguiente, con dos interiores cercanos, casi la cuadruplica.
                </p>
                <p>
                  Por eso{' '}
                  <strong>
                    el diámetro que entra en la fórmula es el interior, no el comercial
                  </strong>
                  : dos tuberías con igual designación nominal pueden tener espesores distintos
                  (series <strong>RDE (Relación Diámetro/Espesor)</strong> o <em>schedule</em>) e
                  interiores distintos, y con exponente 4.87 esa pared pesa más que muchos ajustes
                  finos. <strong>Manda el diámetro interior real</strong>.
                </p>
              </>
            ),
          },
          {
            titulo: 'Ejemplo numérico verificado: el baño de una vivienda',
            cuerpo: (
              <>
                <p>
                  El baño del artículo de Hunter suma <strong>3.7 UC (Unidades de Consumo)</strong>{' '}
                  → <strong>Q (Caudal)</strong> ≈ 0.29 L/s. En <strong>L = 10 m</strong> de PVC (C =
                  150), dos diámetros interiores:
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Diámetro interior D</th>
                      <th scope="col">Velocidad V</th>
                      <th scope="col">
                        Pérdida h<sub>f</sub> en 10 m
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>20.9 mm</td>
                      <td>≈ 0.85 m/s</td>
                      <td>≈ 0.42 m</td>
                    </tr>
                    <tr>
                      <td>15.8 mm</td>
                      <td>≈ 1.48 m/s</td>
                      <td>≈ 1.66 m</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  Mismo caudal y longitud: solo cambia el diámetro interior, y la pérdida pasa de ≈
                  0.42 m a ≈ 1.66 m — <strong>casi cuatro veces más</strong> — con la velocidad
                  subiendo de 0.85 a 1.48 m/s. Es el exponente 4.87:{' '}
                  <strong>achicar el diámetro dispara la pérdida</strong>, y esa presión es la que
                  falta luego en el aparato más desfavorable.
                </p>
              </>
            ),
          },
          {
            titulo: 'Presión final en el aparato y errores comunes',
            cuerpo: (
              <>
                <div className="formula">
                  P<sub>fin</sub> = P<sub>ini</sub> − h<sub>f</sub> ± &Delta;Z &nbsp;&nbsp;[m.c.a.]
                </div>
                <p>
                  donde{' '}
                  <strong>
                    &Delta;Z (diferencia de cota, en m.c.a. o metros de columna de agua)
                  </strong>{' '}
                  resta al subir y suma al bajar. Encadenada desde la acometida, la presión final
                  debe superar el mínimo de cada aparato:
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Aparato</th>
                      <th scope="col">Presión mínima de referencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Ducha</td>
                      <td>1.02 m.c.a.</td>
                    </tr>
                    <tr>
                      <td>Lavamanos</td>
                      <td>0.51 m.c.a.</td>
                    </tr>
                    <tr>
                      <td>Inodoro con tanque</td>
                      <td>0.71 m.c.a.</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  La velocidad recomendable es <strong>0.60–3.00 m/s</strong>; en el ejemplo ambos
                  diámetros la cumplen, así que verificar solo velocidad o caudal no detecta el
                  problema de presión.
                </p>
                <ul>
                  <li>
                    <strong>Usar el diámetro nominal en vez del interior:</strong> con exponente
                    4.87, es el resultado, no un detalle.
                  </li>
                  <li>
                    <strong>Olvidar la longitud equivalente:</strong> sin ella, L queda corta y la
                    pérdida subestimada.
                  </li>
                  <li>
                    <strong>Olvidar la cota &Delta;Z:</strong> en varios pisos, subir resta presión
                    al aparato.
                  </li>
                  <li>
                    <strong>Verificar solo el caudal:</strong> que el Q (Caudal) alcance no dice
                    nada de la presión final.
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
              Fórmula general en unidades del SI para pérdidas por fricción en tuberías a presión.
              Confirme el coeficiente C del material instalado y las presiones mínimas del código
              local aplicable; aquí van los valores de referencia con los que trabaja Civil Flow.
            </p>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Calcula esto automáticamente
            </h2>
            <p>
              CivilFlow encadena el cálculo tramo por tramo: acumula las UC (Unidades de Consumo),
              aplica Hunter, escoge el diámetro por su interior real, suma la longitud equivalente,
              calcula las pérdidas por Hazen-Williams y verifica la presión de cada aparato — sobre
              tu plano PDF, sin fórmulas a mano. La teoría completa está en la{' '}
              <Link to="/docs/flow-agua-fria" className="text-primary hover:underline">
                documentación de agua fría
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

export default HazenWilliamsPage;
