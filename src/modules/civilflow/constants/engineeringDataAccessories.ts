/** Catálogo de accesorios hidráulicos dibujables en redes a presión — af (Agua Fría), ac (Agua
 *  Caliente) y rci (Red Contra Incendio) —: codos, tees, válvulas y reducciones, cada uno con
 *  id, emoji, nombre, icono y categoría (cat). Lo consumen el selector de accesorios en el
 *  dibujo (FittingModal) y las tablas de accesorios por ramal. */
export const ACCESORIOS_HIDRO = [
  {
    id: 'codo90rc',
    emoji: '🔩',
    nombre: 'Codo corto 90°',
    icono: '/iconos_civilflow/accesorios/codo90rc.webp',
    cat: 'Codos',
  },
  {
    id: 'codo45rc',
    emoji: '🔩',
    nombre: 'Codo corto 45°',
    icono: '/iconos_civilflow/accesorios/codo45rc.webp',
    cat: 'Codos',
  },
  {
    id: 'codo90rm',
    emoji: '🔩',
    nombre: 'Codo medio 90°',
    icono: '/iconos_civilflow/accesorios/codo90rm.webp',
    cat: 'Codos',
  },
  {
    id: 'codo90rl',
    emoji: '🔩',
    nombre: 'Codo largo 90°',
    icono: '/iconos_civilflow/accesorios/codo90rl.webp',
    cat: 'Codos',
  },
  {
    id: 'codo90rmSube',
    emoji: '🔩',
    nombre: 'Codo 90° sube',
    icono: '/iconos_civilflow/accesorios/codo90rm.webp',
    cat: 'Codos',
  },
  {
    id: 'codo90rmBaja',
    emoji: '🔩',
    nombre: 'Codo 90° baja',
    icono: '/iconos_civilflow/accesorios/codo90rm.webp',
    cat: 'Codos',
  },
  {
    id: 'teeDirecto',
    emoji: '🔧',
    nombre: 'Tee',
    icono: '/iconos_civilflow/accesorios/teeDirecto.webp',
    cat: 'Tees',
  },
  {
    id: 'teeReduccion',
    emoji: '🔧',
    nombre: 'Tee c/ reducción',
    icono: '/iconos_civilflow/accesorios/teeReduccion.webp',
    cat: 'Tees',
  },
  {
    id: 'teeLado',
    emoji: '🔧',
    nombre: 'Tee paso lado',
    icono: '/iconos_civilflow/accesorios/teeLado.webp',
    cat: 'Tees',
  },
  {
    id: 'teeSube',
    emoji: '🔧',
    nombre: 'Tee sube',
    icono: '/iconos_civilflow/accesorios/teeDirecto.webp',
    cat: 'Tees',
  },
  {
    id: 'teeBaja',
    emoji: '🔧',
    nombre: 'Tee baja',
    icono: '/iconos_civilflow/accesorios/teeDirecto.webp',
    cat: 'Tees',
  },
  {
    id: 'teeTapon',
    emoji: '🔧',
    nombre: 'Tapón soldado',
    icono: '/iconos_civilflow/accesorios/teeDirecto.webp',
    cat: 'Tees',
  },
  {
    id: 'teeLlaveTerminal',
    emoji: '🔧',
    nombre: 'Tee con llave terminal',
    icono: '/iconos_civilflow/accesorios/teeDirecto.webp',
    cat: 'Tees',
  },
  {
    id: 'tapon',
    emoji: '🔘',
    nombre: 'Tapón de limpieza',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Otros',
  },
  {
    id: 'valvGlobo',
    emoji: '🚰',
    nombre: 'Válvula globo',
    icono: '/iconos_civilflow/accesorios/valvGlobo.webp',
    cat: 'Válvulas',
  },
  {
    id: 'valvCompuerta',
    emoji: '🚰',
    nombre: 'Válvula compuerta',
    icono: '/iconos_civilflow/accesorios/valvCompuerta.webp',
    cat: 'Válvulas',
  },
  {
    id: 'valvCheque',
    emoji: '✔️',
    nombre: 'Válvula cheque',
    icono: '/iconos_civilflow/accesorios/valvCheque.webp',
    cat: 'Válvulas',
  },
  {
    id: 'valvPie',
    emoji: '🪣',
    nombre: 'Válvula pie',
    icono: '/iconos_civilflow/accesorios/valvPie.webp',
    cat: 'Válvulas',
  },
  {
    id: 'valvAngulo',
    emoji: '🚰',
    nombre: 'Válvula ángulo',
    icono: '/iconos_civilflow/accesorios/valvAngulo.webp',
    cat: 'Válvulas',
  },
  {
    id: 'llaveTerminal',
    emoji: '🚰',
    nombre: 'Llave Terminal',
    icono: '/iconos_civilflow/accesorios/valvCompuerta.webp',
    cat: 'Válvulas',
  },
  {
    // Rociador rci (Red Contra Incendio): terminal de descarga del ramal, glifo círculo con X
    // dibujado en accValves.ts. SOLO se ofrece en rci (accessoryOptions.ts lo filtra para
    // af/ac/rec) — la extracción de diseño rci cuenta los rociadores por ramal leyendo los
    // accMed/accesorio extremos con este id. El id NO se toca: RE_ROCIADOR de ExtractNetwork
    // (/rociador/i) cuenta también los 7 rociadores de abajo.
    id: 'rociador',
    emoji: '🚿',
    nombre: 'Rociador colgante',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    // Rociador montante: boquilla hacia arriba (upright). Mismo id-familia 'rociador*' a
    // propósito — la extracción de diseño rci los cuenta como rociadores.
    id: 'rociadorMontante',
    emoji: '🚿',
    nombre: 'Rociador montante',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    // Rociador colgante seco: tubería seca (doble anillo + X en el glifo).
    id: 'rociadorSeco',
    emoji: '🚿',
    nombre: 'Rociador colgante seco',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    // Rociador oculto: bajo el cielorraso (anillo discontinuo + X en el glifo).
    id: 'rociadorOculto',
    emoji: '🚿',
    nombre: 'Rociador oculto',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    // Rociador que fluye: área de diseño del cálculo hidráulico (anillo + X + circulito).
    id: 'rociadorArea',
    emoji: '🚿',
    nombre: 'Rociador de área',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    // Riostra sísmica transversal: barra perpendicular al ramal con ganchos en los extremos.
    // Las riostras NO matchean RE_ROCIADOR: no son equipos de flujo y no entran al conteo.
    id: 'riostraLat',
    emoji: '🔗',
    nombre: 'Riostra sísmica transversal',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    // Riostra sísmica longitudinal: barra con remates y aro central.
    id: 'riostraLon',
    emoji: '🔗',
    nombre: 'Riostra sísmica longitudinal',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    // Riostra sísmica de cuatro vías: molino de 4 brazos con gancho en L y aro central.
    id: 'riostra4v',
    emoji: '🔗',
    nombre: 'Riostra sísmica de cuatro vías',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    // Soporte sísmico transversal: diagonal que cruza la tubería con aro central.
    id: 'colganteTransversal',
    emoji: '🔩',
    nombre: 'Soporte sísmico transversal',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    // Colgante longitudinal (legado): se lee como riostra sísmica longitudinal.
    id: 'colganteLongitudinal',
    emoji: '🔩',
    nombre: 'Colgante longitudinal (legado)',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    // Colgante convencional: suspensión por gravedad, independiente del rociador colgante.
    id: 'colgante',
    emoji: '🔩',
    nombre: 'Colgante',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Válvulas',
  },
  {
    id: 'reduccion',
    emoji: '🔽',
    nombre: 'Reducción',
    icono: '/iconos_civilflow/accesorios/reduccion.webp',
    cat: 'Otros',
  },
  {
    id: 'ampliacion',
    emoji: '🔼',
    nombre: 'Ampliación',
    icono: '/iconos_civilflow/accesorios/ampliacion.webp',
    cat: 'Otros',
  },
  {
    id: 'otros',
    emoji: '➕',
    nombre: 'Otros',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Otros',
  },
];

/** Yees (uniones en Y a 45°) disponibles para san (Sanitaria): simple y doble. */
export const ACCESORIOS_YEE = [
  {
    id: 'yeeSimple',
    emoji: '🔧',
    nombre: 'Yee simple',
    icono: '/iconos_civilflow/accesorios/ye_simple.webp',
    cat: 'Tees',
  },
  {
    id: 'yeeDoble',
    emoji: '🔧',
    nombre: 'Yee doble',
    icono: '/iconos_civilflow/accesorios/ye_doble.webp',
    cat: 'Tees',
  },
];

/** Subconjunto para san (Sanitaria) — lo que ofrece el selector de accesorios en ramales
 *  sanitarios—: codos 90°/45° y tapón del catálogo hidráulico + sube/baja, codo reventilado,
 *  sifón y las yees. */
export const SAN_ACCESORIOS = [
  ...ACCESORIOS_HIDRO.filter((a) => a.id === 'codo90rm' || a.id === 'codo45rc' || a.id === 'tapon'),
  {
    id: 'codo90rmSube',
    emoji: '🔩',
    nombre: 'Codo 90° sube',
    icono: '/iconos_civilflow/accesorios/codo90rm.webp',
    cat: 'Codos',
  },
  {
    id: 'codo90rmBaja',
    emoji: '🔩',
    nombre: 'Codo 90° baja',
    icono: '/iconos_civilflow/accesorios/codo90rm.webp',
    cat: 'Codos',
  },
  {
    id: 'codoReventilado',
    emoji: '🔩',
    nombre: 'Codo reventilado',
    icono: '/iconos_civilflow/accesorios/codo90rl.webp',
    cat: 'Codos',
  },
  {
    id: 'sifon',
    emoji: '🪤',
    nombre: 'Sifón',
    icono: '/iconos_civilflow/accesorios/otros.webp',
    cat: 'Otros',
  },
  ...ACCESORIOS_YEE,
];

/** Accesorios de la red gas con ids propios (distintos de los hidráulicos): codos 90° estándar
 *  y de radio largo con variantes sube/baja, tees y válvula bola. Es el catálogo del módulo gas
 *  para sus tablas de accesorios. */
export const GAS_ACCESORIOS = [
  {
    id: 'codos_90_std',
    emoji: '🔩',
    nombre: 'Codo 90° estándar horizontal',
    icono: '/iconos_civilflow/accesorios/codo90rc.webp',
    cat: 'Codos',
  },
  {
    id: 'codos_90_std_sube',
    emoji: '🔩',
    nombre: 'Codo 90° estándar sube',
    icono: '/iconos_civilflow/accesorios/codo90rc.webp',
    cat: 'Codos',
  },
  {
    id: 'codos_90_std_baja',
    emoji: '🔩',
    nombre: 'Codo 90° estándar baja',
    icono: '/iconos_civilflow/accesorios/codo90rc.webp',
    cat: 'Codos',
  },
  {
    id: 'codos_90_rl',
    emoji: '🔩',
    nombre: 'Codo 90° radio largo horizontal',
    icono: '/iconos_civilflow/accesorios/codo90rl.webp',
    cat: 'Codos',
  },
  {
    id: 'codos_90_rl_sube',
    emoji: '🔩',
    nombre: 'Codo 90° radio largo sube',
    icono: '/iconos_civilflow/accesorios/codo90rl.webp',
    cat: 'Codos',
  },
  {
    id: 'codos_90_rl_baja',
    emoji: '🔩',
    nombre: 'Codo 90° radio largo baja',
    icono: '/iconos_civilflow/accesorios/codo90rl.webp',
    cat: 'Codos',
  },
  {
    id: 'te_linea',
    emoji: '🔧',
    nombre: 'Te en línea',
    icono: '/iconos_civilflow/accesorios/te_en_linea.webp',
    cat: 'Tees',
  },
  {
    id: 'te_ramal',
    emoji: '🔧',
    nombre: 'Te ramal',
    icono: '/iconos_civilflow/accesorios/te_ramal.webp',
    cat: 'Tees',
  },
  {
    id: 'teeTapon',
    emoji: '🔧',
    nombre: 'Tapón soldado',
    icono: '/iconos_civilflow/accesorios/te_en_linea.webp',
    cat: 'Tees',
  },
  {
    id: 'valvula_bola',
    emoji: '🚰',
    nombre: 'Válvula bola',
    icono: '/iconos_civilflow/accesorios/valvBola.webp',
    cat: 'Válvulas',
  },
];
