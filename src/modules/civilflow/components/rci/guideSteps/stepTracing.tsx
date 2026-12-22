/** Pasos 2 y 3 de la Guía de diseño RCI (Red Contra Incendio): distribuir rociadores y organizar
 *  ramales y tramos, ilustrativos con ROC_GUIA. Ej: <PasoRociadores /> pinta el plano con las cotas "S", "L" y "≤". */
import { BLOQUE, BLOQUE_COMPACTO, GPAIR, TXT, UL, type PropsPasoGuia } from './shared.ts';

/* 2 · Distribuye los rociadores */
export function PasoRociadores(_props: PropsPasoGuia) {
  return (
    <>
      <div style={BLOQUE_COMPACTO}>
        <img
          src="/iconos_civilflow/diseno_redes/rci/sprinklerLayout.webp"
          alt="Distribución de rociadores y separaciones S y L"
          style={{
            display: 'block',
            width: '100%',
            height: 'auto',
            maxWidth: '100%',
            margin: '0 auto',
          }}
        />
      </div>
      <p style={TXT}>
        Sobre el plano arquitectónico ubica los rociadores en una cuadrícula regular. La separación
        S va a lo largo del ramal; la separación L, entre ramales.
      </p>
      <ul style={UL}>
        <li>
          <b>S</b> entre 1,80 m y el máximo de tu riesgo (en riesgo leve, 4,60 m); <b>L</b> solo
          hasta el máximo de tu riesgo. El mínimo de 1,80 m se mide entre rociadores en el plano.
        </li>
        <li>
          <b>S × L</b> efectiva no mayor que la cobertura máxima del riesgo (225 ft² en riesgo leve
          sin obstrucción). Cada lado efectivo es max(separación, 2 × distancia a muro).
        </li>
        <li>
          <b>Distancia a muro</b> no mayor que la mitad de la separación máxima (S máx ÷ 2) ni menor
          que 0,10 m, <b>en las dos direcciones</b>: a lo largo del ramal y perpendicular a él.
        </li>
        <li>Usa la misma S y la misma L en toda el área: así el cálculo representa el plano.</li>
      </ul>
    </>
  );
}

/* 3 · Organiza ramales y tramos */
export function PasoRamales(_props: PropsPasoGuia) {
  return (
    <>
      {/* Los DOS esquemas en UNA fila (.gpair del HTML): planta y corte lado a lado; si no
       * caben el grid auto-fit baja uno debajo del otro. */}
      <div style={GPAIR}>
        <div style={BLOQUE}>
          <img
            src="/iconos_civilflow/diseno_redes/rci/ramalLayout.webp"
            alt="Ramales y troncal de distribución en planta"
            style={{
              display: 'block',
              width: '100%',
              height: 'auto',
              maxWidth: '100%',
              margin: '0 auto',
            }}
          />
        </div>
        {/* mont del ejemplo: CorteSvg usa sus defaults internos. */}
        <div style={{ ...BLOQUE, display: 'flex', alignItems: 'center' }}>
          <img
            src="/iconos_civilflow/diseno_redes/rci/tramoLayout.webp"
            alt="Tramos desde el montante hasta los ramales en corte"
            style={{
              display: 'block',
              width: '100%',
              height: 'auto',
              maxWidth: '100%',
              margin: '0 auto',
            }}
          />
        </div>
      </div>
      <p style={TXT}>
        Los rociadores de una misma línea forman un <b>ramal</b>. Cada ramal entrega su agua en un{' '}
        <b>nudo</b>; los <b>tramos</b> son las tuberías que unen un nudo con el siguiente hasta la{' '}
        <b>derivación del montante</b> del piso. Ahí termina el cálculo del piso. El tramo que llega
        a la derivación sube desde ella hasta la cota de los ramales: su L es la longitud de planta
        más la <b>bajada</b>, con dos codos (abajo y arriba de la bajada), y en él van la válvula de
        control del piso, el detector de flujo y la conexión de prueba y drenaje, a altura accesible
        y del mismo diámetro del tramo (ver corte).
      </p>
      <ul style={UL}>
        <li>
          Traza los ramales paralelos al lado más largo del recinto: el área de diseño se alinea con
          ellos.
        </li>
        <li>
          Los nudos llevan letras desde la <b>A</b>, en lo más remoto, hasta la derivación del
          montante, que es la última letra.
        </li>
        <li>
          Un tramo <b>alimenta</b> a los ramales que se conectan en sus nudos, y un ramal puede
          alimentar a otro ramal. Si un ramal alimenta a otro a mitad de su longitud, el pedazo que
          lleva los dos caudales es un tramo.
        </li>
        <li>
          Prefiere ramales cortos y tramos que lleguen cerca del centro de gravedad de los
          rociadores: reduce presión y diámetros.
        </li>
      </ul>
    </>
  );
}
