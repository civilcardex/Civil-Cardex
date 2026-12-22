/** Pasos 4 y 5 de la Guía de diseño RCI (Red Contra Incendio): ubicar el área de diseño y numerar
 *  la ruta crítica, ilustrativos con ROC_GUIA. Ej: <PasoAreaDiseno /> pinta el plano centrado y las notas debajo. */
import { n2 } from '../RCISvgSchemas.tsx';
import { BLOQUE_COMPACTO, TXT, UL, type PropsPasoGuia, ROC_GUIA } from './shared.ts';

/* 4 · Ubica el área de diseño */
export function PasoAreaDiseno(_props: PropsPasoGuia) {
  const ro = ROC_GUIA;
  return (
    <div className="guia-paso-col">
      <div className="guia-bloque-ancho" style={{ maxWidth: 620 }}>
        <img
          src="/iconos_civilflow/diseno_redes/rci/designArea.webp"
          alt="Área de diseño en el extremo remoto"
          style={{
            display: 'block',
            width: '100%',
            height: 'auto',
            maxWidth: '100%',
            margin: '0 auto',
          }}
        />
      </div>
      <div style={{ minWidth: 0 }}>
        <p style={TXT}>
          El área de diseño es el grupo de rociadores que se supone abiertos al mismo tiempo. En el
          ejemplo es un rectángulo de <b>{n2(ro.Adis * 0.092903)} m²</b> con su lado largo de{' '}
          <b>{n2(ro.Llargo)} m</b> (1,2·√A) paralelo a los ramales, ubicado en la zona{' '}
          <b>hidráulicamente más desfavorable</b>: lejos del alimentador y de la VCP.
        </p>
        <ul style={UL}>
          <li>
            En el ejemplo: rociadores por ramal dentro del área = {n2(ro.Llargo)} / {n2(ro.S)} →{' '}
            <b>{ro.Nramal}</b> (siempre hacia arriba).
          </li>
          <li>
            Rociadores en total: área de diseño / área por rociador → <b>{ro.Nreq}</b>, repartidos
            en <b>{ro.Nramales}</b> ramales
            {ro.Nultimo < ro.Nramal
              ? `; el último lleva ${ro.Nultimo}, en el extremo remoto del ramal (igual que los demás)`
              : ''}
            .
          </li>
          <li>Los rociadores fuera del área (grises) no fluyen en el cálculo.</li>
        </ul>
      </div>
    </div>
  );
}

/* 5 · Numera la ruta crítica */
export function PasoRutaCritica(_props: PropsPasoGuia) {
  const ro = ROC_GUIA;
  return (
    <>
      <div style={BLOQUE_COMPACTO}>
        <img
          src="/iconos_civilflow/diseno_redes/rci/criticalRoute.webp"
          alt="Ruta crítica con rociadores y nudos numerados"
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
        Numera los rociadores que fluyen desde el <b>más remoto</b> (1) hacia la derivación, ramal
        por ramal: 1, 2, 3 en el primer ramal; 4, 5, 6 en el siguiente, y así hasta {ro.Nreq}. El
        último número debe ser igual a los rociadores que exige el área.
      </p>
      <ul style={UL}>
        <li>
          El rociador más remoto es el que exige más presión, no siempre el más lejano en planta.
          Para identificarlo compara, ramal por ramal, la longitud hasta la derivación, el diámetro,
          los accesorios y el desnivel: gana el recorrido con más pérdidas. Ponlo de primero en la
          tabla de Ramales: los rociadores que fluyen se reparten desde el primer ramal. Si duda
          entre dos ubicaciones, prueba ambos órdenes y quédate con el que exija más presión en la
          derivación.
        </li>
        <li>
          Los nudos de conexión se nombran con letras desde la A (lo más remoto) hasta la derivación
          del montante, que lleva la última letra. La punta de cada ramal conserva la identificación
          del dibujo (la columna Inicio da su Roc N de cálculo); el revisor compara ramal por ramal
          los rociadores dibujados.
        </li>
        <li>
          El tramo entre el último rociador que fluye y su conexión es uno solo (el <b>brazo</b>
          ): sus tees son de paso y no se cuentan; sí cuentan los codos y la tee donde entrega.
        </li>
      </ul>
    </>
  );
}
