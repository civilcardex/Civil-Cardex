import type { ReactNode } from 'react';
import { AYUDA_SALIDA } from './RCIFloorCells.tsx';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';

/** Columnas de la tabla de pisos (tooltip = ayuda resumida del HTML de referencia). Las que
 *  traen `ph` abren el panel PISOS_PHELP como globo popover desde su propio rótulo. */
const COLS: { l: string; tip?: string; ph?: string }[] = [
  { l: 'Piso', tip: 'Nombre y NPT: llegan del PLANO (gris 🔒).' },
  { l: 'NPT (m)', tip: 'Nivel de Piso Terminado. Necesario para el perfil de presiones.' },
  { l: 'Uso', tip: 'Uso del piso (texto libre, informativo). Se edita con EDITAR activado.' },
  {
    l: 'Nivel tipo',
    tip: 'Nombre del tipo de piso (A, OFICINAS…). Se guarda en MAYÚSCULA. El PRIMER piso que lo define es el ★ y aporta sus criterios; al asignar ese tipo a otro piso se COPIAN los criterios del ★ (editables). Cambiar el nombre en el ★ renombra a todos.',
  },
  {
    l: 'Almacenamiento',
    tip: 'Decisión por piso: elija No o Sí. Con Sí el riesgo mínimo es Riesgo ordinario G2 y se registran las zonas en la columna Zonas.',
  },
  {
    l: 'Zonas',
    tip: 'Fichas de zonas de almacenamiento del piso. El botón abre el modal sin activar EDITAR.',
  },
  {
    l: 'Riesgo',
    tip: 'Clasificación de riesgo (NFPA 13 cap. 4). "Sin rociadores" saca el piso del cálculo de red.',
  },
  { l: 'Sistema', tip: 'Húmedo o seco. Seco: área +30 %, C del acero 100, sin reducción QR.' },
  {
    l: 'H techo (m)',
    tip: 'Altura de techo del piso (m). > 9,14 m: requisitos de techos altos (revisión técnica).',
  },
  {
    l: 'Techo',
    tip: 'Construcción del techo: define la cobertura máxima en riesgo leve (la misma opción de Entradas → Clasificación).',
    ph: 'constr',
  },
  {
    l: 'Pend.',
    tip: 'Techo con pendiente mayor que 2:12: área de diseño +30 % (NFPA 13 cap. 19).',
    ph: 'techoIncl',
  },
  {
    l: 'Ocultos',
    tip: 'Espacios ocultos combustibles sin rociadores: área mínima 3000 ft² (NFPA 13 cap. 19).',
    ph: 'ocultoComb',
  },
  {
    l: 'QR',
    tip: 'Rociador de respuesta rápida en toda el área: puede reducir el área de diseño.',
  },
  {
    l: 'K',
    tip: 'Factor K del rociador del piso (gpm/psi½). Nace en 5,6 (o la global del proyecto): valor inicial editable según el rociador listado.',
  },
  {
    l: 'Pmin (psi)',
    tip: 'Presión mínima de operación del rociador del piso (psi). Nace en 7 psi (o la global del proyecto). No baje del valor del listado del rociador.',
  },
  { l: 'S (m)', tip: 'Separación entre rociadores en el ramal del piso.' },
  { l: 'L (m)', tip: 'Separación entre ramales del piso.' },
  {
    l: 'Salidas',
    tip: AYUDA_SALIDA,
    ph: 'salida',
  },
  {
    l: 'V.reg',
    tip: 'Válvula reguladora en las salidas. Auto: la incluye el motor si la residual de 1½" supera 100 psi o la estática 175 psi.',
  },
  {
    l: 'VRP',
    tip: 'Válvula reductora de presión en la derivación. Auto: se incluye donde la estática supera la presión de los componentes.',
  },
  {
    l: 'Asignación',
    tip: 'Nivel tipo que se le asigna al piso. Al elegir uno se copian las características editables del piso base. «Auto» lo deja sin tipo y agrupa por criterios.',
  },
];

/** Grupos del encabezado de 2 niveles (patrón .pisos del HTML): [grupo, n.º de columnas].
 *  La fila de arriba reparte colSpan y la de abajo lista las columnas — la suma debe ser
 *  COLS.length. Ej: 'Rociador' cubre QR y K. */
const GRUPOS_PISOS: [string, number][] = [
  ['Identificación', 6], // Piso · NPT (m) · Uso · Piso tipo · Almacenamiento · Zonas
  ['Clasificación NFPA 13', 6], // Riesgo · Sistema · H techo · Techo · Pend. · Ocultos
  ['Rociador', 3], // Resp. rápida (QR) · K · Pmin
  ['Separación (rociador/ramal)', 2], // S (m) · L (m)
  ['Montante', 3], // Salidas · V.reg · VRP
  ['Tipología', 1], // Asignación (nivel tipo).
];

/** Ayudas «Ver ayuda» de las columnas con panel (portadas del PHELP del HTML de referencia).
 *  Ej: abrir la de Techo muestra la tabla de coberturas por construcción. */
const PISOS_PHELP: Record<string, { t: string; h: ReactNode }> = {
  constr: {
    t: 'Construcción del techo',
    h: (
      <>
        <p>
          ¿El techo tiene elementos que estorban la descarga o el paso del calor hacia el rociador
          (vigas, viguetas, cerchas, paneles combustibles)?
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">Opción</th>
              <th scope="col">Cuándo</th>
              <th scope="col">Cobertura máx. riesgo leve</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <b>No comb.</b>
              </td>
              <td>
                Losa de concreto, cubierta metálica, o combustible sin elementos que obstruyan
              </td>
              <td>225 ft² (20,9 m²)</td>
            </tr>
            <tr>
              <td>
                <b>Comb. ≥ 0,91</b>
              </td>
              <td>Combustible obstruida: vigas o viguetas expuestas a 0,91 m o más entre ejes</td>
              <td>168 ft² (15,6 m²)</td>
            </tr>
            <tr>
              <td>
                <b>Comb. &lt; 0,91</b>
              </td>
              <td>Combustible con elementos a menos de 0,91 m (3 ft) entre ejes</td>
              <td>130 ft² (12,1 m²)</td>
            </tr>
          </tbody>
        </table>
        <p className="ef">
          Efecto: solo cambia la cobertura máxima en riesgo leve (NFPA 13 cap. 10). En riesgo
          ordinario y extra no cambia.
        </p>
      </>
    ),
  },
  techoIncl: {
    t: 'Pendiente del techo > 2:12',
    h: (
      <>
        <p>
          ¿El techo sube más de <b>2 por cada 12</b> en horizontal? Equivale a más de 16,7 % o unos
          9,5°.
        </p>
        <ul>
          <li>
            <b>Sí:</b> cubiertas inclinadas, techos a dos aguas con pendiente marcada.
          </li>
          <li>
            <b>No:</b> losas planas o cubiertas con poca pendiente.
          </li>
        </ul>
        <p className="ef">
          Efecto: con Sí, el área de diseño aumenta 30 % (NFPA 13 cap. 19): en techos inclinados el
          calor corre hacia arriba y se abren más rociadores.
        </p>
      </>
    ),
  },
  ocultoComb: {
    t: 'Espacios ocultos combustibles',
    h: (
      <>
        <p>
          ¿Hay espacios cerrados <b>sin rociadores</b> construidos con materiales{' '}
          <b>combustibles</b>? Por ejemplo, sobre un cielo raso con estructura de madera, o
          entrepisos de madera.
        </p>
        <ul>
          <li>
            <b>No:</b> espacios no combustibles (concreto, metal), rellenos de aislamiento
            incombustible, o que sí tienen rociadores.
          </li>
        </ul>
        <p className="ef">
          Efecto: con Sí, el área de diseño no puede ser menor que 3000 ft² (279 m²): un fuego
          oculto puede crecer sin activar rociadores.
        </p>
      </>
    ),
  },
  salida: {
    t: 'Salidas del montante',
    h: (
      <>
        <p>Conexiones de manguera del montante en este piso:</p>
        <table>
          <thead>
            <tr>
              <th scope="col">Opción</th>
              <th scope="col">Qué es</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <b>Ninguna</b>
              </td>
              <td>El piso no tiene salida (cubierta, sótano técnico)</td>
            </tr>
            <tr>
              <td>
                <b>2½"</b>
              </td>
              <td>Válvula para bomberos (Clase I)</td>
            </tr>
            <tr>
              <td>
                <b>1½"</b>
              </td>
              <td>Gabinete con manguera para ocupantes (Clase II)</td>
            </tr>
            <tr>
              <td>
                <b>2½" + 1½"</b>
              </td>
              <td>Las dos (Clase III)</td>
            </tr>
          </tbody>
        </table>
        <p>
          Normalmente va en todos los pisos según la clase que exige el código; márquela donde el
          plano muestra el gabinete o la conexión.
        </p>
        <p className="ef">
          Efecto: genera el montante y su demanda (las dos salidas más altas, 250 gpm cada una en
          Clase I y III) y define dónde van las válvulas reguladoras (columna «V.reg»).
        </p>
      </>
    ),
  },
};

export const FLOOR_COLUMN_COUNT = COLS.length;
export const FLOOR_TYPE_COLUMN = COLS[3].l;

/* Solo las columnas con panel «Ver ayuda» del HTML (PISOS_PHELP: Techo, Pend., Ocultos,
 * Salidas) muestran la segunda línea «Ver ayuda» y abren popover ANCHO nativo (ped. 2026-12-04),
 * no modal; el resto abre el InfoPopover compartido (nada de title nativo blanco). */
/** Columnas de Pisos del edificio con sus accesos a la ayuda: las de PISOS_PHELP abren el
 *  popover ancho «Ver ayuda»; las demás, el InfoPopover con su tip al pasar el ratón. Ej:
 *  «Ver ayuda» bajo Techo abre el popover ancho con el panel de la columna. */
export function RciFloorHeader() {
  const celdaDe = (c: { l: string; tip?: string; ph?: string }): ReactNode => {
    /* Rótulo en dos líneas SOLO para las columnas con panel: nombre + «Ver ayuda» visible. */
    const rotuloConAyuda = (
      <>
        <span style={{ textTransform: 'uppercase' }}>{c.l}</span>
        <span
          style={{
            display: 'block',
            fontSize: 9,
            lineHeight: 1.1,
            textTransform: 'none',
            color: 'var(--acc)',
            marginTop: 1,
          }}
        >
          Ver ayuda
        </span>
      </>
    );
    if (c.ph) {
      const p = PISOS_PHELP[c.ph];
      return (
        <InfoPopover
          ancha
          texto={
            <>
              <p>
                <b>{p.t}</b>
              </p>
              {p.h}
            </>
          }
        >
          {rotuloConAyuda}
        </InfoPopover>
      );
    }
    if (c.tip) {
      return (
        <InfoPopover texto={c.tip}>
          <span style={{ textTransform: 'uppercase' }}>{c.l}</span>
        </InfoPopover>
      );
    }
    return c.l;
  };
  return (
    <thead>
      <tr>
        {GRUPOS_PISOS.map(([g, n]) => (
          <th
            key={g}
            colSpan={n}
            scope="colgroup"
            className={g.startsWith('Separación') ? 'ds-th ds-th-wrap' : 'ds-th'}
          >
            {g}
          </th>
        ))}
      </tr>
      <tr>
        {COLS.map((c) => (
          <th
            key={c.l}
            scope="col"
            className="ds-th"
            data-col={
              c.l === 'H techo (m)'
                ? 'htecho'
                : c.l === 'QR'
                  ? 'qr'
                  : c.l === 'S (m)'
                    ? 's'
                    : c.l === 'L (m)'
                      ? 'l'
                      : undefined
            }
          >
            {celdaDe(c)}
          </th>
        ))}
      </tr>
    </thead>
  );
}
