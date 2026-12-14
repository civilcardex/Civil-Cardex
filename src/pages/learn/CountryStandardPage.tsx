import { Link } from 'react-router';
import ArticlePage from './ArticlePage.tsx';

// Detalle: recorrido en 5 pasos para no aplicar la norma equivocada; la norma vigente de cada país es la autoridad, los valores citados son los perfiles de referencia de la app.
/** Artículo editorial de /aprender/verificar-norma-por-pais: jurisdicción, norma citada, selector de país y chequeos por red.
 *  Ej: Perú separa P mín de red 10 m.c.a. de P mín en aparato 2 m.c.a.; Colombia usa v 0,50–2,50 m/s en AF (Agua Fría). */
function CountryStandardPage() {
  return (
    <ArticlePage
      data={{
        path: '/aprender/verificar-norma-por-pais',
        kicker: 'Aprende · Normativa',
        titulo: 'Antes de diseñar: verifica el criterio de tu país',
        bajada:
          'Un mismo tramo pasa en un país y no en otro. Este recorrido en 5 pasos evita aplicar la norma equivocada a tu proyecto.',
        fecha: '12 de diciembre de 2026',
        autor: 'Equipo CivilCardex',
        secciones: [
          {
            titulo: 'El problema: un mismo tramo, dos veredictos',
            cuerpo: (
              <>
                <p>
                  Los rangos con los que se verifica una red{' '}
                  <strong>cambian por jurisdicción</strong>: la velocidad máxima permitida en agua
                  fría, el llenado máximo de un tubo sanitario, la presión mínima que debe llegar al
                  aparato más desfavorable o la pérdida de presión acumulada admisible en gas no son
                  valores universales. Cada país los fija en su propia norma — y lo que en un país
                  es un diseño correcto, en otro puede ser un diseño que no cumple.
                </p>
                <p>
                  Por eso el primer error no es de cálculo sino de criterio: tomar una tabla de
                  velocidad o de presión de otro país — o de un artículo como este — y aplicarla a
                  un proyecto que se rige por otra norma. El cálculo puede estar perfecto y el
                  veredicto, equivocado.
                </p>
                <div className="nota">
                  Ninguna tabla de este sitio reemplaza la norma del proyecto:{' '}
                  <strong>la norma local manda</strong> sobre cualquier valor de referencia
                  publicado aquí. Este recorrido sirve para llegar a esa norma con el criterio
                  correcto ya identificado.
                </div>
              </>
            ),
          },
          {
            titulo: 'Pasos 1 y 2: identifica la jurisdicción y la norma citada',
            cuerpo: (
              <>
                <p>
                  <strong>Paso 1 — jurisdicción.</strong> ¿En qué país y bajo qué autoridad se
                  construye la obra? La respuesta no es un dato administrativo: define qué código
                  hidrosanitario aplica, qué rangos se verifican y qué cita debe llevar la memoria
                  de cálculo.
                </p>
                <p>
                  <strong>Paso 2 — norma citada.</strong> Nombra el documento exacto que rige cada
                  red. Ejemplos reales de los perfiles que maneja la app: la{' '}
                  <strong>NTC (Norma Técnica Colombiana) 1500</strong> para las instalaciones
                  interiores en Colombia y el{' '}
                  <strong>RNE (Reglamento Nacional de Edificaciones) IS.010</strong> en Perú. Cada
                  red puede citar su propio documento — agua, sanitaria, lluvias y gas no siempre
                  comparten norma dentro de un país.
                </p>
                <p>
                  Con jurisdicción y norma identificadas, recién ahí tiene sentido hablar de
                  números: cada valor de chequeo se lee contra el rango que esa norma — o el perfil
                  de referencia declarado para ese país — establece.
                </p>
              </>
            ),
          },
          {
            titulo: 'Paso 3: el país del proyecto en la app',
            cuerpo: (
              <>
                <p>
                  En la app, el criterio se fija en{' '}
                  <strong>IDENTIFICACIÓN DEL PROYECTO → País</strong> (lista única). Cada país trae
                  sus propios rangos de velocidad, presión, llenado, fuerza tractiva y pérdida en
                  gas, y los chequeos de las tablas de diseño y de los informes usan los valores del
                  país seleccionado — no un rango genérico.
                </p>
                <div className="nota">
                  <strong>Vacío = Colombia por defecto.</strong> Si el campo País queda vacío, el
                  proyecto se verifica con los rangos de Colombia. Es el comportamiento correcto
                  para un proyecto colombiano, pero ten cuidado si diseñas fuera de Colombia: un
                  proyecto en otro país con el campo vacío pasa todos los chequeos con la norma
                  equivocada, sin ninguna alarma.
                </div>
                <p>
                  La regla práctica es simple: antes del primer cálculo, confirma que el país del
                  proyecto es el país donde se construye la obra. Todo lo que sigue — Paso 4 y Paso
                  5 — depende de esa única selección.
                </p>
              </>
            ),
          },
          {
            titulo: 'Paso 4: qué chequea el perfil, red por red',
            cuerpo: (
              <>
                <p>
                  <strong>Paso 4 — revisa el perfil por red.</strong> Cada país trae un perfil
                  completo, y cada red se verifica contra parámetros distintos:
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Red</th>
                      <th scope="col">Qué chequea el perfil del país</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>AF (Agua Fría) / AC (Agua Caliente)</td>
                      <td>
                        Velocidad mínima y máxima; presión mínima de red en entrega, presión mínima
                        en el aparato más desfavorable y presión máxima del sistema
                      </td>
                    </tr>
                    <tr>
                      <td>Sanitaria y lluvias (gravedad)</td>
                      <td>
                        Velocidad mínima y máxima, llenado máximo y/D (tirante sobre diámetro) y
                        fuerza tractiva mínima y recomendada
                      </td>
                    </tr>
                    <tr>
                      <td>Gas</td>
                      <td>&Delta;P (pérdida de presión) acumulada máxima y velocidad máxima</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  Un matiz que vale oro:{' '}
                  <strong>
                    la presión mínima de red y la presión mínima en el aparato son conceptos
                    distintos
                  </strong>
                  . La primera es lo que la red pública debe entregar; la segunda, lo que debe
                  quedar en el punto más desfavorable después de todas las pérdidas. Perú lo ilustra
                  con dos cifras que no deben mezclarse:{' '}
                  <strong>
                    10 m.c.a. (metros de columna de agua) en red frente a 2 m.c.a. en el aparato
                  </strong>
                  . Usar el 10 como si fuera el mínimo en la ducha — o el 2 como mínimo de entrega —
                  cambia por completo el veredicto.
                </p>
                <p>
                  Valores reales de tres países, tomados de los perfiles de la app (la tabla
                  completa y viva está en la documentación de normativa por país):
                </p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">País (norma citada AF/AC)</th>
                      <th scope="col">V mín–máx (m/s)</th>
                      <th scope="col">P mín red (m.c.a.)</th>
                      <th scope="col">P mín aparato (m.c.a.)</th>
                      <th scope="col">P máx (m.c.a.)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Colombia — NTC 1500:2023</td>
                      <td>0,50–2,50</td>
                      <td>5</td>
                      <td>3</td>
                      <td>50</td>
                    </tr>
                    <tr>
                      <td>Perú — RNE IS.010 2.3.f*</td>
                      <td>0,60–3,00*</td>
                      <td>10</td>
                      <td>2</td>
                      <td>50</td>
                    </tr>
                    <tr>
                      <td>Chile — RIDAA D.S.50/2002 Art. 52</td>
                      <td>0,60–2,00</td>
                      <td>15</td>
                      <td>4</td>
                      <td>45</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  En sanitaria y lluvias, los mismos tres perfiles comparten llenado máximo y/D ≤
                  0,75 y fuerza tractiva mínima 0,10 kg/m² (recomendada 0,15), pero la velocidad
                  mínima cambia:{' '}
                  <strong>0,45 m/s en Colombia frente a 0,60 m/s en Perú y Chile</strong> — un tramo
                  a 0,50 m/s pasa en un país y no en los otros. En gas, el tope de perfil de los
                  tres es &Delta;P acumulada ≤ 9,81 mbar y V ≤ 10 m/s.
                </p>
                <div className="nota">
                  * En Perú la velocidad máxima de AF/AC depende del diámetro nominal (tabla por DN
                  de IS.010 2.3.f: 1,90 m/s en 15 mm hasta 3,00 m/s desde 40 mm); el 3,00 es el
                  techo de esa tabla, no un valor plano para todo diámetro. Donde la norma fija el
                  método pero no el valor numérico del chequeo, el perfil lo declara como{' '}
                  <strong>criterio de verificación de la app</strong>, con su fuente en la tabla de
                  fuentes de la documentación.
                </div>
              </>
            ),
          },
          {
            titulo: 'Paso 5: deja el criterio escrito en la memoria',
            cuerpo: (
              <>
                <p>
                  <strong>Paso 5 — documenta el criterio.</strong> La memoria del proyecto debe
                  poder leerse sin adivinar qué norma gobernó cada chequeo. Registra, como mínimo:
                  la <strong>norma citada por red</strong>, el <strong>país</strong> seleccionado en
                  el proyecto y el <strong>rango usado</strong> en cada verificación (velocidades,
                  presiones, llenado, fuerza tractiva, &Delta;P en gas).
                </p>
                <p>
                  Esa trazabilidad también protege al diseñador: si un revisor cuestiona un tramo,
                  la respuesta no es «la app lo marcó O.K.», sino la norma, el artículo y el rango
                  contra el que se verificó. Los tooltips de la app acompañan esa lectura: citan la
                  norma local del país del proyecto (por ejemplo, «RNE IS.010» en Perú) junto a cada
                  rango.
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
                    <strong>País vacío diseñando fuera de Colombia.</strong> Vacío = Colombia: el
                    proyecto se verifica con rangos colombianos en silencio. Confirma el campo País
                    antes del primer cálculo.
                  </li>
                  <li>
                    <strong>Confundir la P mín de red con la P mín en el aparato.</strong> Son dos
                    pisos distintos en dos puntos distintos de la red — Perú: 10 en entrega, 2 en el
                    aparato. Mezclarlos aprueba entregas imposibles o exige presiones absurdas en la
                    ducha.
                  </li>
                  <li>
                    <strong>Diseñar con el criterio de otro país «porque es más fácil».</strong> Un
                    rango más permisivo ajeno no vuelve cumplido el diseño: la autoridad de revisión
                    aplicará su norma, no la tabla que te convenía.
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
              Los valores citados son los perfiles de referencia de la app, registrados en la{' '}
              <Link to="/docs/flow-normativa-por-pais" className="text-primary hover:underline">
                documentación de normativa por país
              </Link>
              , con la fuente declarada de cada valor por red (artículo nacional o criterio de
              verificación de la app, cuando la norma fija el método pero no el número). La
              autoridad final sigue siendo la <strong>norma vigente del país del proyecto</strong>:
              confirma la edición y el artículo aplicables antes de diseñar.
            </p>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Verifica cada país con su propio perfil
            </h2>
            <p>
              CivilFlow selecciona el perfil normativo desde IDENTIFICACIÓN DEL PROYECTO → País y
              aplica sus rangos en las tablas de diseño y los informes: velocidades y presiones en
              AF/AC, velocidad, llenado y fuerza tractiva en sanitaria y lluvias, y &Delta;P
              acumulada en gas — cada chequeo con la cita de la norma local.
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

export default CountryStandardPage;
