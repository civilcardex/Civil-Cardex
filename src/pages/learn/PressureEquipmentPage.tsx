import { Link } from 'react-router';
import ArticlePage from './ArticlePage.tsx';

// Detalle: presión por tanque elevado o bombeo, punto de operación y potencia; ejemplo didáctico verificado con Python (Qdis 2 L/s, Hm 28 m, η 0.6).
/** Artículo editorial de /aprender/equipos-presion-bombeo: altura manométrica, punto de operación sobre la curva del fabricante y potencia de la bomba.
 *  Ej: Qdis 2 L/s → Qbombeo 2.5 L/s; con Hm 28 m y η 0.6 resultan ≈687 W hidráulicos y ≈1.53 HP, así que el motor comercial es 2 HP. */
function PressureEquipmentPage() {
  return (
    <ArticlePage
      data={{
        path: '/aprender/equipos-presion-bombeo',
        titulo: 'Tanque elevado o bombeo: el punto de operación manda',
        bajada:
          'La presión no aparece por deseo: o la da la gravedad desde un tanque elevado, o la da una bomba trabajando sobre su curva — y ambas se verifican contra la red.',
        fecha: '12 de diciembre de 2026',
        autor: 'Equipo CivilCardex',
        secciones: [
          {
            titulo: 'El problema: caudal correcto con presión insuficiente',
            cuerpo: (
              <>
                <p>
                  Una red puede transportar el <strong>Q (Caudal)</strong> de diseño exacto y aun
                  así dejar sin funcionar el aparato más desfavorable: la ducha del último piso
                  abre, pero chorrea. Dimensionaste el caudal y olvidaste la segunda verificación:
                  la de <strong>presión</strong>.
                </p>
                <p>
                  Subir pisos y vencer la fricción consume presión antes de llegar al aparato.
                  Alguien debe <strong>aportarla</strong>: la gravedad desde un tanque elevado o una
                  bomba. Ninguna se elige solo por caudal.
                </p>
              </>
            ),
          },
          {
            titulo: 'Dos caminos: tanque elevado o equipo de bombeo',
            cuerpo: (
              <>
                <p>
                  Con <strong>tanque elevado</strong>, la presión disponible en un aparato es
                  aproximadamente la cota del espejo de agua sobre él: cada metro de altura suma
                  cerca de un metro de columna de agua. No consume energía y trae reserva incluida,
                  a cambio de estructura, peso y espacio en cubierta.
                </p>
                <p>
                  Con un <strong>equipo de bombeo</strong> —la red ep (Equipo de Presión), también
                  hidroneumática con tanque a presión— la presión es <strong>regulable</strong>: la
                  fijan su curva y el punto de operación. Depende de energía y mantenimiento.
                </p>
              </>
            ),
          },
          {
            titulo: 'Altura manométrica: lo que la bomba debe vencer',
            cuerpo: (
              <>
                <p>
                  La bomba trabaja contra la <strong>altura manométrica</strong> Hm: la altura
                  geométrica total más las pérdidas por fricción de succión e impulsión.
                </p>
                <div className="formula">
                  Hm = Hs + Hi + hf,s + hf,i &nbsp;&nbsp;[m]
                  <br />
                  Qbombeo = 1.25 · Qdiseño &nbsp;&nbsp;(reserva del 25 %)
                </div>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Término</th>
                      <th scope="col">Significado</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Hs</td>
                      <td>Altura de succión: desnivel desde la fuente hasta la bomba</td>
                    </tr>
                    <tr>
                      <td>Hi</td>
                      <td>
                        Altura de impulsión: desnivel desde la bomba hasta el punto más desfavorable
                      </td>
                    </tr>
                    <tr>
                      <td>hf,s</td>
                      <td>Pérdidas por fricción en el tramo de succión</td>
                    </tr>
                    <tr>
                      <td>hf,i</td>
                      <td>Pérdidas por fricción en el tramo de impulsión</td>
                    </tr>
                  </tbody>
                </table>
                <p>
                  Las pérdidas hf se calculan por <strong>Hazen-Williams</strong> sobre la longitud
                  equivalente (tubería más accesorios); el detalle está en{' '}
                  <Link
                    to="/aprender/perdidas-hazen-williams"
                    className="text-primary hover:underline"
                  >
                    Pérdidas por fricción con Hazen-Williams
                  </Link>
                  . Y el caudal de la bomba no es el de diseño pelado:{' '}
                  <strong>Qbombeo = 1.25 · Qdiseño</strong> deja una reserva del 25 % para picos y
                  pérdidas no previstas.
                </p>
                <div className="nota">
                  En catálogo el caudal suele pedirse en GPM (galones por minuto): L/s × 15.8503.
                  Ej.: 2.5 L/s ≈ 39.63 GPM.
                </div>
              </>
            ),
          },
          {
            titulo: 'Punto de operación: donde se cruzan las dos curvas',
            cuerpo: (
              <>
                <p>
                  La bomba entrega lo que marca su <strong>curva del fabricante</strong> (H frente a
                  Q). La red pide una altura creciente con el caudal: la estática más pérdidas ≈ Q².
                </p>
                <div className="formula">
                  H<sub>sistema</sub>(Q) = H<sub>estática</sub> + pérdidas(Q) &nbsp;&nbsp;, pérdidas
                  ∝ Q²
                </div>
                <p>
                  El <strong>punto de operación</strong> es la intersección de ambas curvas: ahí la
                  bomba entrega exactamente la altura que la red necesita para ese caudal. Si subes
                  el diámetro de la red, las pérdidas bajan, la curva del sistema desciende y el
                  punto se mueve hacia más caudal con menos altura — la misma bomba rinde más.
                </p>
                <div className="nota">
                  Elegir «por caudal» salta el cruce: a 28 m, la misma bomba entrega mucho menos que
                  a 10 m.
                </div>
              </>
            ),
          },
          {
            titulo: 'Potencia: de la hidráulica al motor comercial',
            cuerpo: (
              <>
                <p>
                  Con el punto de operación fijado, la potencia hidráulica es la energía que el agua
                  gana por segundo; el motor debe entregar más porque la bomba no es perfecta:
                </p>
                <div className="formula">
                  Phid = ρ · g · Q · Hm &nbsp;&nbsp;[W]
                  <br />
                  Peje = Phid / η &nbsp;&nbsp;;&nbsp;&nbsp; HP = Peje / 746
                </div>
                <p>
                  ρ (densidad del agua) ≈ 1000 kg/m³, g ≈ 9.81 m/s², Q en m³/s, η (rendimiento)
                  adimensional; 746 W = 1 HP (caballo de fuerza). Motor comercial: el inmediatamente
                  superior a la potencia al eje.
                </p>
                <p>Ejemplo didáctico verificado: Qdiseño = 2 L/s, Hm = 28 m, η = 0.6.</p>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Paso</th>
                      <th scope="col">Cálculo</th>
                      <th scope="col">Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>1. Caudal de bombeo</td>
                      <td>1.25 × 2 L/s</td>
                      <td>2.5 L/s (0.0025 m³/s)</td>
                    </tr>
                    <tr>
                      <td>2. Potencia hidráulica</td>
                      <td>1000 × 9.81 × 0.0025 × 28</td>
                      <td>≈ 687 W</td>
                    </tr>
                    <tr>
                      <td>3. Potencia al eje</td>
                      <td>687 / 0.6</td>
                      <td>≈ 1145 W</td>
                    </tr>
                    <tr>
                      <td>4. En HP</td>
                      <td>1145 / 746</td>
                      <td>≈ 1.53 HP</td>
                    </tr>
                    <tr>
                      <td>5. Motor comercial</td>
                      <td>Inmediatamente superior a 1.53 HP</td>
                      <td>2 HP</td>
                    </tr>
                  </tbody>
                </table>
              </>
            ),
          },
          {
            titulo: 'NPSH: la succión también puede cavitar',
            cuerpo: (
              <>
                <p>
                  La NPSH (Net Positive Suction Head) disponible compara la presión en la succión
                  con la de vapor del agua. Si no alcanza, la bomba <strong>cavita</strong>:
                  burbujas de vapor que colapsan en el impelente.
                </p>
                <div className="formula">
                  NPSH<sub>disp</sub> = (Patm − Pv) / (ρ·g) ± hz − hf,s &nbsp;&nbsp;[m]
                </div>
                <p>
                  Patm: presión atmosférica; Pv: presión de vapor a la temperatura del agua; hz:
                  altura del líquido sobre la bomba (suma por encima, resta por debajo); hf,s:
                  pérdidas de succión. Debe superar la NPSHreq (requerida) del fabricante.
                </p>
                <ul>
                  <li>
                    <strong>Si NPSHdisp ≤ NPSHreq, la bomba cavita.</strong> No es un detalle de
                    catálogo: es la diferencia entre años de servicio y un impelente picado.
                  </li>
                  <li>
                    <strong>Baja la bomba</strong> hacia la fuente (o sube el nivel del líquido):
                    cada metro de hz favorable suma un metro de NPSH disponible.
                  </li>
                  <li>
                    <strong>Achica las pérdidas de succión:</strong> tramo más corto y más ancho,
                    menos accesorios. La succión pide diámetro generoso, no el mínimo que pasa el
                    caudal.
                  </li>
                </ul>
              </>
            ),
          },
          {
            titulo: 'Errores comunes (y cómo evitarlos)',
            cuerpo: (
              <>
                <ul>
                  <li>
                    <strong>Elegir la bomba solo por caudal.</strong> Sin la Hm y el punto de
                    operación, la ficha de «2.5 L/s» no dice nada a 28 m de altura.
                  </li>
                  <li>
                    <strong>Ignorar la altura manométrica.</strong> Hs + Hi ya pueden comer más
                    presión que toda la fricción: subir pisos cuesta, y hay que sumarlo.
                  </li>
                  <li>
                    <strong>Succión con pérdidas altas.</strong> Tubo largo y lleno de codos: baja
                    la NPSH (Net Positive Suction Head) disponible y la bomba cavita.
                  </li>
                  <li>
                    <strong>Tanque elevado sin cota para el aparato crítico.</strong> Manda el
                    espejo sobre el aparato más desfavorable: si no está bastante alto, esa ducha
                    nunca tendrá presión, haya o no reserva.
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
              La curva del fabricante manda: el punto de operación y la NPSHreq (requerida) salen de
              su catálogo, y la reserva, presiones mínimas y eficiencias se confirman con la norma
              local. Aquí van el método y los valores de referencia de CivilFlow.
            </p>
            <h2 className="text-[18px] font-bold text-on-surface leading-snug mb-1">
              Calcula esto automáticamente
            </h2>
            <p>
              CivilFlow encadena la presión de la red tramo por tramo y te deja verificar contra qué
              altura y caudal debe trabajar el equipo — o qué cota necesita el tanque elevado para
              el aparato crítico — sin fórmulas a mano. La teoría completa está en la{' '}
              <Link
                to="/docs/flow-bombas-tanques-y-equipos"
                className="text-primary hover:underline"
              >
                documentación de bombas y tanques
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

export default PressureEquipmentPage;
