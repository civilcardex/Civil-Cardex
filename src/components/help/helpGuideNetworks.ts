/**
 * Guía contextual — dominio REDES: 'cf:redes' general + una clave por red (san, vent, ll, af, ac,
 * gas, rejillas, bom, ep, rci). Contenido puro, lo consume helpGuideFlow.
 * Ej: 'cf:redes:rci' documenta las pestañas del módulo de red contra incendio.
 */
import type { GUIA_TYPE } from './helpGuideTypes.tsx';
import { CRITERIOS_3631 } from './helpGuideCriteria.tsx';

export const GUIA_NETWORKS: GUIA_TYPE = {
  'cf:redes': [
    {
      titulo: 'Cómo funciona esta pestaña',
      items: [
        {
          nombre: 'Botonera de redes + flechas ‹ ›',
          desc: 'Cambia entre redes activas y entre las páginas de cada red (cálculo → diseño → chequeos → accesorios).',
        },
        {
          nombre: 'EDITAR / LISTO por tarjeta',
          desc: 'Los diámetros y campos de cálculo solo son editables con el lápiz activo. Todo lo demás es resultado en vivo de lo dibujado.',
        },
      ],
    },
    {
      titulo: 'Sanitaria',
      items: [
        {
          nombre: 'Cálculo de unidades de descarga',
          desc: 'Conteo de aparatos por piso y UD acumuladas por bajante (tabla NTC 1500).',
        },
        {
          nombre: 'Diseño sanitario',
          desc: 'Tramos con UD propia/de otros/acumulada, caudal, diámetro calculado vs propuesto (editable), tirante, Froude, velocidad y fuerza tractiva ≥ 0.15.',
        },
        {
          nombre: 'Bajantes y ventilación',
          desc: 'Por bajante: pisos, UD, fracción de llenado, capacidad % y velocidad terminal; bloque de ventilación con longitudes editables.',
        },
        {
          nombre: 'Resumen accesorios',
          desc: 'Totales de codos, tees y demás accesorios agrupados por diámetro para presupuestar.',
        },
      ],
    },
    {
      titulo: 'Aguas lluvias',
      items: [
        {
          nombre: 'Diseño lluvias',
          desc: 'Tramos con caudal acumulado por método racional, Manning y verificación de capacidad y Froude.',
        },
        {
          nombre: 'Chequeo bajantes',
          desc: 'Q de diseño vs capacidad Wyly-Eaton (razón de llenado y Manning del material), en % — ver Normatividad.',
        },
        {
          nombre: 'Chequeo canales',
          desc: 'Capacidad del canal de cubierta (vertedero + canal rectangular) con área, pendiente y base/altura editables.',
        },
      ],
    },
    {
      titulo: 'Agua fría y agua caliente',
      items: [
        {
          nombre: 'Cálculo de unidades de consumo',
          desc: 'UC por aparato y piso; base del caudal de diseño por tramo (curva K).',
        },
        {
          nombre: 'Diseño de red',
          desc: '23 columnas: UC propia/caudal, K, diámetro estimado vs propuesto (editable), velocidad, pérdidas por fricción y presión inicial/final. Los chips "Otros Ramales" saltan a los tramos conectados.',
        },
        {
          nombre: 'Acometida (AF)',
          desc: 'Presión y diámetro de acometida + contador, con la presión garantizada o el tanque definidos en Información general.',
        },
        {
          nombre: 'Selección calentador (AC)',
          desc: 'Propone el calentador según el consumo de la red y hereda su presión.',
        },
      ],
    },
    {
      titulo: 'Gas',
      items: [
        {
          nombre: 'Datos generales',
          desc: 'Altitud, presión atmosférica, temperatura, presión mínima del operador y densidad relativa de la ciudad de diseño (Editar para modificar).',
        },
        {
          nombre: 'Cálculo de unidades de consumo',
          desc: 'Unidades de consumo por aparato para el caudal de diseño de la red de gas.',
        },
        {
          nombre: 'Diseño de red + Chequeo',
          desc: 'Tabla de tramos con material y diámetro por Renouard (NTC 3728), diámetro interno, K y longitud; incluye el chequeo de la red y alimenta la memoria.',
        },
        {
          nombre: 'Resumen accesorios por diámetro',
          desc: 'Codos, tees y válvulas de la red de gas resumidos por diámetro nominal.',
        },
      ],
    },
    {
      titulo: 'Red contra incendio',
      items: [
        {
          nombre: 'Diseño de la red RCI',
          desc: 'Criterios NFPA 13 por piso, hidráulica de ramales y tramos extraída del dibujo (gris con candado 🔒), montante/siamesa, bomba y tanque, y las 44 verificaciones con «Ir al dato». El detalle paso a paso está en la guía de la red RCI.',
        },
      ],
    },
    // ── Guía POR RED (la navbar recibe cf:redes:<red> según la red activa) ──────────
    {
      titulo: 'Equipos',
      items: [
        {
          nombre: 'Bomba aguas residuales',
          desc: 'Caudal de bombeo (reserva 25%), alturas y TDH, selección de bomba y dimensionamiento de cámara con ampliación.',
        },
        {
          nombre: 'Equipo de presión',
          desc: 'Datos de entrada, cálculo hidráulico y potencia, diámetros y cisterna del equipo de presión constante.',
        },
      ],
    },
  ],

  // Criterios de diseño NTC 3631 (3ª actualización) — compartidos por las guías de gas y rejillas.
  'cf:redes:san': [
    {
      titulo: 'Sanitaria',
      items: [
        {
          nombre: 'Cálculo de unidades de descarga',
          desc: 'Conteo de aparatos por piso y UD acumuladas por bajante (tabla NTC 1500).',
        },
        {
          nombre: 'Diseño sanitario',
          desc: 'Tramos con UD propia/de otros/acumulada, caudal, diámetro calculado vs propuesto (editable), tirante, Froude, velocidad y fuerza tractiva ≥ 0,15.',
        },
        {
          nombre: 'Bajantes y ventilación',
          desc: 'Por bajante: pisos, UD, fracción de llenado, capacidad % y velocidad terminal; bloque de ventilación con longitudes editables.',
        },
        {
          nombre: 'Resumen accesorios',
          desc: 'Totales de codos, tees y demás accesorios agrupados por diámetro para presupuestar.',
        },
      ],
    },
  ],

  'cf:redes:vent': [
    {
      titulo: 'Ventilación sanitaria',
      items: [
        {
          nombre: 'Dónde se calcula',
          desc: 'La ventilación no tiene página propia en Diseño de redes: se dimensiona dentro de Sanitaria, página «Bajantes y ventilación» (tabla «Bajantes de aguas negras y ventilación», bloque TUBERÍA DE VENTILACIÓN a la derecha).',
        },
        {
          nombre: 'Red Ventilación en el visor',
          desc: 'Activa la red Ventilación junto con Sanitaria (Información general) y traza ramales y bajantes de ventilación conectados a los bajantes sanitarios: esa conexión es la que alimenta la tabla.',
        },
      ],
    },
    {
      titulo: 'Bloque de ventilación',
      items: [
        {
          nombre: 'Longitud Bajante (m)',
          desc: 'Longitud desarrollada de la ventilación, editable con EDITAR activo en la tarjeta de la tabla. Es la longitud del bajante que usa el cálculo del diámetro de ventilación.',
        },
        {
          nombre: 'Diámetro Ventilación: calculado vs propuesto',
          desc: 'El calculado sale del caudal de aire y la fricción; el propuesto es un desplegable comercial (catálogo PVC-V, 2"–4") que se propaga a todos los bajantes de ventilación conectados al mismo bajante sanitario y a sus ramales del plano.',
        },
        {
          nombre: 'Velocidad aire y Caudal aire',
          desc: 'Resultado del núcleo de aire: velocidad del aire (m/s) y caudal de aire (L/s) derivados de la velocidad terminal del bajante. No se editan: cambian con UD, llenado y diámetros.',
        },
        {
          nombre: 'Fricción (ƒ)',
          desc: 'Coeficiente mostrado en la tabla y usado en el cálculo del diámetro de ventilación (si falta, se usa 0,025).',
        },
      ],
    },
    {
      titulo: 'Chequeos y capacidad',
      items: [
        {
          nombre: 'Chequeo de la ventilación',
          desc: 'Ok cuando el diámetro de ventilación propuesto cubre el calculado y además es al menos la mitad del diámetro del bajante sanitario; si no, No cumple.',
        },
        {
          nombre: 'Del caudal al aire',
          desc: 'Cadena en vivo: UD acumuladas → caudal Hunter → diámetro del bajante por Wyly-Eaton → velocidad terminal → caudal de aire → diámetro de ventilación calculado. Por eso el chequeo de ventilación se lee junto al del bajante.',
        },
        {
          nombre: 'Longitud terminal',
          desc: 'Columnas Calculada y Mínima (m) del bloque del bajante: la longitud terminal que exige la velocidad terminal y el mínimo recomendado; orientan si el tramo de aire cierra.',
        },
      ],
    },
  ],

  'cf:redes:recolectora': [
    {
      titulo: 'Canal recolectora de cubierta',
      items: [
        {
          nombre: 'Dónde se calcula',
          desc: 'La recolectora es subred de Aguas lluvias (trae a Canal recolectora junto a ll): se dimensiona en la tabla «Chequeo capacidad canal recolectora cubierta aguas lluvias» de la red de lluvias, con los canales dibujados en el visor.',
        },
        {
          nombre: 'Caudal real (método racional)',
          desc: 'Área parcial + otras áreas → área total, con la intensidad (mm/h) y el coeficiente de escorrentía C del material de cubierta. Sin material de cubierta el C es 0: el caudal sale 0 y el chequeo marca No cumple.',
        },
        {
          nombre: 'Manning del canal',
          desc: 'El coeficiente n sale solo del material del canal dibujado; sin material no hay cálculo ni chequeo (queda vacío). Pendiente, base, altura y longitud se toman del canal dibujado.',
        },
      ],
    },
    {
      titulo: 'Chequeo de capacidad',
      items: [
        {
          nombre: 'Caudal máximo',
          desc: 'Capacidad del canal a sección llena con Manning (base, altura, pendiente y n): es el máximo que puede evacuar antes de rebalsar.',
        },
        {
          nombre: 'Borde libre y altura total',
          desc: 'El borde libre (10 cm) se suma a la altura útil: la columna Total muestra la altura real que debe tener el canal construido.',
        },
        {
          nombre: 'Chequeo',
          desc: 'Cumple cuando el caudal real (racional) no supera el caudal máximo del canal; si no cumple, sube la altura/base del canal o la pendiente, no el diámetro del bajante.',
        },
      ],
    },
  ],

  'cf:redes:ll': [
    {
      titulo: 'Aguas lluvias',
      items: [
        {
          nombre: 'Diseño lluvias',
          desc: 'Tramos con caudal acumulado por método racional, Manning y verificación de capacidad y Froude.',
        },
        {
          nombre: 'Chequeo bajantes',
          desc: 'Q de diseño vs capacidad Wyly-Eaton (razón de llenado y Manning del material), en % — ver Normatividad.',
        },
        {
          nombre: 'Chequeo canales',
          desc: 'Capacidad del canal de cubierta (vertedero + canal rectangular) con área, pendiente y base/altura editables.',
        },
      ],
    },
  ],

  'cf:redes:af': [
    {
      titulo: 'Agua fría',
      items: [
        {
          nombre: 'Cálculo de unidades de consumo',
          desc: 'UC por aparato y piso; base del caudal de diseño por tramo (curva K).',
        },
        {
          nombre: 'Diseño de red ',
          desc: 'UC propia/caudal, K, diámetro estimado vs propuesto (editable), velocidad y pérdidas por fricción y presión. Los chips "Otros Ramales" saltan a los tramos conectados.',
        },
        {
          nombre: 'Acometida',
          desc: 'Presión y diámetro de acometida + contador, con la presión garantizada o el tanque definidos en Información general.',
        },
        {
          nombre: 'Resumen accesorios',
          desc: 'Codos, tees y válvulas de la red de agua fría por diámetro.',
        },
      ],
    },
  ],

  'cf:redes:ac': [
    {
      titulo: 'Agua caliente',
      items: [
        {
          nombre: 'Cálculo de unidades de consumo',
          desc: 'UC por aparato y piso para el caudal de diseño de la red de agua caliente.',
        },
        {
          nombre: 'Diseño de red',
          desc: 'Tabla de tramos con diámetro editable, velocidades y pérdidas; hereda la presión del calentador seleccionado.',
        },
        {
          nombre: 'Selección calentador',
          desc: 'Propone el calentador según el consumo de la red y hereda su presión.',
        },
        {
          nombre: 'Resumen accesorios',
          desc: 'Codos, tees y válvulas de la red de agua caliente por diámetro.',
        },
      ],
    },
  ],

  'cf:redes:gas': [
    {
      titulo: 'Gas',
      items: [
        {
          nombre: 'Datos generales',
          desc: 'Altitud, presión atmosférica, temperatura, presión mínima del operador y densidad relativa de la ciudad de diseño (Editar para modificar).',
        },
        {
          nombre: 'Cálculo de unidades de consumo',
          desc: 'Unidades de consumo por aparato para el caudal de diseño de la red de gas.',
        },
        {
          nombre: 'Diseño de red + Chequeo',
          desc: 'Tabla de tramos con material y diámetro por Renouard (NTC 3728), diámetro interno, K y longitud; incluye el chequeo de la red y alimenta la memoria.',
        },
        {
          nombre: 'Rejillas de ventilación',
          desc: 'Página de la subred Rejillas: tipologías por sector y alzado de muro (ver los criterios NTC 3631 más abajo).',
        },
        {
          nombre: 'Resumen accesorios por diámetro',
          desc: 'Codos, tees y válvulas de la red de gas resumidos por diámetro nominal.',
        },
      ],
    },
    ...CRITERIOS_3631,
  ],

  'cf:redes:rejillas': [
    {
      titulo: 'Rejillas de ventilación (NTC 3631)',
      items: [
        {
          nombre: 'Tabla Tipologías',
          desc: 'Una fila por sector (área dibujada con Gas activa): recinto, gasodomésticos con unidades/kW/tipo, verificación, solución y rejillas sugeridas del catálogo.',
        },
        {
          nombre: 'Alzado de muro',
          desc: 'Esquema a escala del muro del sector: aberturas superior e inferior en su posición normativa con la rejilla sugerida y área libre rotulada.',
        },
        {
          nombre: 'Captura desde el visor',
          desc: 'Dibuja un Área con la pestaña Gas activa; en el panel derecho nómbrala, define la altura y asigna gasodomésticos — la tabla se llena sola.',
        },
        {
          nombre: 'Catálogo Maestro',
          desc: 'Página de rejillas comerciales (Silplas, Grival, Laminaire, Koolair, TROX): las referencias alimentan las sugerencias de la tabla.',
        },
      ],
    },
    ...CRITERIOS_3631,
  ],

  'cf:redes:bom': [
    {
      titulo: 'Bomba aguas residuales',
      items: [
        {
          nombre: 'Cálculo y selección',
          desc: 'Caudal de bombeo (reserva 25%), alturas y TDH, selección de bomba y dimensionamiento de cámara con ampliación.',
        },
      ],
    },
  ],

  'cf:redes:ep': [
    {
      titulo: 'Equipo de presión',
      items: [
        {
          nombre: 'Datos de entrada y diseño',
          desc: 'Caudales, pérdidas, presiones y cotas; cálculo hidráulico, potencia y verificación de diámetros del equipo de presión constante.',
        },
      ],
    },
  ],

  'cf:redes:rci': [
    {
      titulo: 'Red contra incendio (NFPA)',
      items: [
        {
          nombre: 'Entradas',
          desc: 'Criterios de diseño: riesgo y sistema, separación S×L y DMR, material y velocidad máxima, montantes NFPA 14 (clase, Ø mínimo, cotas), siamesa, succión y curva de la bomba, tanque y catálogo de accesorios especiales. Lo AMARILLO se digita aquí; los datos que vienen del dibujo llegan en GRIS con candado .',
        },
        {
          nombre: 'Tipologías',
          desc: 'Una fila por piso del plano: riesgo, sistema, techo, QR, K, P mín, S, L, DMR, salidas de manguera, válvula reguladora, VRP y zonas de almacenamiento. Asignas el nivel tipo y su piso representativo ★; los pisos con los mismos criterios y planta comparten una red.',
        },
        {
          nombre: 'Hidráulica',
          desc: 'El cálculo del piso activo en cuatro sub-tablas: Ramales, Tramos, Nudos y Detalle rociador a rociador, con el aviso «A garantizar en la derivación». Editas «Fluyen», Ø (Auto o elegido), material y cotas por nudo; el resto es resultado del motor.',
        },
        {
          nombre: 'Gabinetes',
          desc: 'Montantes NFPA 14: demanda de las salidas, ruta del montante hasta la bomba con su Ø usado, y siamesa con la ruta del carro de bomberos y su presión requerida en las entradas.',
        },
        {
          nombre: 'Perfil de presiones',
          desc: 'Gráfico del perfil (montante, derivación y válvulas por piso; curvas requerida, disponible y estática) y tabla piso a piso con Q, P requerida, disponible, holgura, estática, salida, residual 1½" y acción sugerida.',
        },
        {
          nombre: 'Bomba y tanque',
          desc: 'Demandas en la brida (D1 rociadores + mangueras, D2 montantes), selección NFPA 20 (nominal, churn, 150 %, motor comercial), cuarto de bombas, succión y NPSH, curva envolvente, bomba jockey y volumen útil del tanque (NFPA 22).',
        },
        {
          nombre: 'Soportes',
          desc: 'Colgantes por gravedad (NFPA 13 cap. 17): separación máxima por Ø y reglas de ubicación. Con diseño sísmico, riostras por zona (cap. 18): laterales, longitudinales, de cuatro vías, acoples flexibles y holguras.',
        },
        {
          nombre: 'Verificaciones',
          desc: 'Todas las comprobaciones normativas agrupadas por estado (Cumple / Revisar / No cumple / Pendiente) con su valor, la norma y «Ir al dato», que lleva a la sección y enfoca el campo a corregir.',
        },
        {
          nombre: 'Resumen de accesorios por diámetro',
          desc: 'Conteo de codos, tees, válvulas y accesorios especiales por Ø nominal para presupuesto, con los soportes en su propia tabla.',
        },
      ],
    },
  ],
};
