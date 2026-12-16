/** Descripción técnica y normas aplicables por componente (clave = id de COMPONENTES), que la
 *  barra lateral muestra al seleccionarlo. Ej: '1' tanque hidroneumático con NTC (Norma Técnica
 *  Colombiana) 1500 y RAS (Reglamento de Agua y Saneamiento). */
export const COMP_DESC: Record<string, { body: string; norm?: string }> = {
  '1': {
    body: 'Recipiente presurizado con cámara de aire/gas separada por membrana o diafragma. Amortigua variaciones de presión y reduce la frecuencia de arranques de la bomba, estabilizando la presión y contribuyendo a reducir transitorios hidráulicos.',
    norm: 'NTC 1500:2020 (4.ª act.) · RAS Res.0330/2017 mod. Res.0799/2021 · ASME BPVC Sec.VIII (según fabricante/proyecto)',
  },
  '2': {
    body: 'Conjunto electromecánico que aporta la energía necesaria para elevar la presión y suministrar el caudal requerido. Su selección se basa en caudal, altura dinámica total, curva de operación, eficiencia y condiciones de succión. Una selección incorrecta puede producir bajo caudal, sobrepresión, cavitación o consumo excesivo.',
    norm: 'NTC 1500:2020 (4.ª act.) · RAS Res.0330/2017 mod. Res.0799/2021 · ISO 9906:2012',
  },
  '3': {
    body: 'Regula la frecuencia y tensión del motor para variar su velocidad. En presión constante, ajusta la velocidad de la bomba a partir de la señal de presión para mantener el setpoint. Permite adaptar el bombeo a la demanda, realizar arranques suaves y reducir consumo energético y esfuerzos mecánicos.',
    norm: 'RETIE Res.40117/2024 · NTC 2050 (2.ª act.) · IEC 61800-5-1:2022 · IEC 61800-3:2022 (EMC)',
  },
  '4': {
    body: 'Integra automatización, mando, señalización, supervisión, alarmas, enclavamientos y comunicaciones. Puede incluir PLC, HMI, relés, fuentes y elementos de interfaz. Es el centro lógico del sistema y permite operación automática, manual, alarmas y estrategias de protección.',
    norm: 'RETIE Res.40117/2024 · NTC 2050 (2.ª act.) · IEC 60204-1:2016+A1:2021',
  },
  '5': {
    body: 'Recibe y distribuye la alimentación eléctrica de bombas y demás cargas. Incorpora seccionamiento y protecciones contra sobrecorriente, cortocircuito y otras condiciones definidas por el diseño. Protege la instalación y equipos y permite aislamiento seguro para mantenimiento.',
    norm: 'RETIE Res.40117/2024 · NTC 2050 (2.ª act.) · IEC 60204-1:2016+A1:2021',
  },
  '6': {
    body: 'Retiene partículas y sólidos antes de la entrada de la bomba. Debe seleccionarse con área efectiva suficiente para limitar la pérdida de carga. Protege el impulsor y evita condiciones que puedan afectar el desempeño hidráulico o favorecer cavitación.',
    norm: 'NTC 1500:2020 (4.ª act.) · RAS Res.0330/2017 mod. Res.0799/2021 · Criterios del fabricante de la bomba',
  },
  '7': {
    body: 'Conduce el agua hacia la bomba. Debe dimensionarse considerando diámetro, velocidad, longitud, accesorios, pérdidas de carga, condiciones de entrada y NPSH disponible. Una succión deficiente puede producir pérdidas excesivas, entrada de aire, cavitación y pérdida de capacidad.',
    norm: 'NTC 1500:2020 (4.ª act.) · RAS Res.0330/2017 mod. Res.0799/2021 · Criterios del fabricante',
  },
  '8': {
    body: 'Permite el flujo en un solo sentido e impide el retorno del agua al detenerse la bomba. Su comportamiento de cierre debe ser compatible con el sistema. Evita flujo inverso y protege la bomba y la red; una selección inadecuada puede aumentar transitorios y golpes de ariete.',
    norm: 'NTC 1500:2020 (4.ª act.) · RAS Res.0330/2017 mod. Res.0799/2021 · Clase de presión del sistema',
  },
  '9': {
    body: 'Conduce el agua presurizada hacia el colector y la red. Se dimensiona con base en caudal, velocidad, pérdidas de carga, presión de operación y presión de diseño. Afecta directamente las pérdidas hidráulicas, la presión disponible y el consumo energético.',
    norm: 'NTC 1500:2020 (4.ª act.) · RAS Res.0330/2017 mod. Res.0799/2021 · Especificaciones de materiales del proyecto',
  },
  '10': {
    body: 'Instrumento local para indicar la presión en un punto del sistema, normalmente en descarga o colector. Facilita puesta en marcha, inspección, diagnóstico y comparación con la señal del transmisor/controlador.',
    norm: 'NTC 1500:2020 (4.ª act.) · Especificación del fabricante del instrumento',
  },
  '11': {
    body: 'Permite aislar hidráulicamente bombas, tuberías o accesorios para mantenimiento, reparación y pruebas. Facilita mantenimiento seguro y evita vaciado innecesario del sistema.',
    norm: 'NTC 1500:2020 (4.ª act.) · RAS Res.0330/2017 mod. Res.0799/2021 · Presión nominal y material del proyecto',
  },
  '12': {
    body: 'Elemento flexible instalado en conexiones de la bomba para reducir transmisión de vibraciones y absorber pequeños movimientos y desalineaciones. Disminuye esfuerzos sobre tuberías, soportes y conexiones y contribuye al control del ruido y vibraciones.',
    norm: 'NTC 1500:2020 (4.ª act.) · Criterios del fabricante · Presión, temperatura y compatibilidad química del proyecto',
  },
  '13': {
    body: 'Dispositivo que cambia el estado de un contacto eléctrico al alcanzar una presión ajustada. Puede utilizarse como mando, alarma o protección de respaldo, aportando una condición independiente de supervisión ante baja o alta presión según la filosofía de control.',
    norm: 'NTC 1500:2020 (4.ª act.) · RETIE Res.40117/2024 · Especificaciones del fabricante',
  },
  '2b': {
    body: 'Conjunto bomba centrífuga + motor eléctrico IE3. Unidad P-02 en servicio. Configuración N+1 con P-01 y P-03.',
    norm: 'NTC 1500:2020 (4.ª act.) · ISO 9906:2012 · RETIE Res.40117/2024',
  },
  '2c': {
    body: 'Conjunto bomba centrífuga + motor eléctrico IE3. Unidad P-03 reserva. Configuración N+1 con P-01 y P-02.',
    norm: 'NTC 1500:2020 (4.ª act.) · ISO 9906:2012 · RETIE Res.40117/2024',
  },
  '3b': {
    body: 'Variador de frecuencia VFD-02. Controla la velocidad del motor P-02 según señal del transmisor de presión.',
    norm: 'RETIE Res.40117/2024 · IEC 61800-5-1:2022 · IEC 61800-3:2022',
  },
  '3c': {
    body: 'Variador de frecuencia VFD-03. Controla la velocidad del motor P-03 según señal del transmisor de presión.',
    norm: 'RETIE Res.40117/2024 · IEC 61800-5-1:2022 · IEC 61800-3:2022',
  },
  '6b': {
    body: 'Filtro tipo Y o canastilla instalado en succión de bomba P-02. Retiene partículas sólidas que puedan dañar el impulsor.',
    norm: 'NTC 1500:2020 (4.ª act.) · Criterios del fabricante de la bomba',
  },
  '6c': {
    body: 'Filtro tipo Y o canastilla instalado en succión de bomba P-03. Retiene partículas sólidas que puedan dañar el impulsor.',
    norm: 'NTC 1500:2020 (4.ª act.) · Criterios del fabricante de la bomba',
  },
  '7b': {
    body: 'Tubería de succión bomba P-02. Conduce agua desde cisterna TK-01. Dimensionada según NPSH disponible y pérdidas de carga.',
    norm: 'NTC 1500:2020 (4.ª act.) · RAS Res.0330/2017 mod. Res.0799/2021',
  },
  '7c': {
    body: 'Tubería de succión bomba P-03. Conduce agua desde cisterna TK-01. Dimensionada según NPSH disponible y pérdidas de carga.',
    norm: 'NTC 1500:2020 (4.ª act.) · RAS Res.0330/2017 mod. Res.0799/2021',
  },
  '8b': {
    body: 'Válvula de retención (cheque) unidad 02. Impide flujo inverso al detenerse la bomba y protege contra golpe de ariete.',
    norm: 'NTC 1500:2020 (4.ª act.) · Clase de presión del sistema',
  },
  '8c': {
    body: 'Válvula de retención (cheque) unidad 03. Impide flujo inverso al detenerse la bomba y protege contra golpe de ariete.',
    norm: 'NTC 1500:2020 (4.ª act.) · Clase de presión del sistema',
  },
  '8d': {
    body: 'Válvula de retención (cheque) unidad 04. Impide flujo inverso al detenerse la bomba y protege contra golpe de ariete.',
    norm: 'NTC 1500:2020 (4.ª act.) · Clase de presión del sistema',
  },
  '8e': {
    body: 'Válvula de retención (cheque) unidad 05. Impide flujo inverso al detenerse la bomba y protege contra golpe de ariete.',
    norm: 'NTC 1500:2020 (4.ª act.) · Clase de presión del sistema',
  },
  '11b': {
    body: 'Válvula de corte unidad 02. Aislamiento hidráulico individual para mantenimiento seguro sin vaciado del sistema.',
    norm: 'NTC 1500:2020 (4.ª act.) · Presión nominal y material del proyecto',
  },
  '11c': {
    body: 'Válvula de corte unidad 03. Aislamiento hidráulico individual para mantenimiento seguro sin vaciado del sistema.',
    norm: 'NTC 1500:2020 (4.ª act.) · Presión nominal y material del proyecto',
  },
  '11d': {
    body: 'Válvula de corte unidad 04. Aislamiento hidráulico individual para mantenimiento seguro sin vaciado del sistema.',
    norm: 'NTC 1500:2020 (4.ª act.) · Presión nominal y material del proyecto',
  },
  '11e': {
    body: 'Válvula de corte unidad 05. Aislamiento hidráulico individual para mantenimiento seguro sin vaciado del sistema.',
    norm: 'NTC 1500:2020 (4.ª act.) · Presión nominal y material del proyecto',
  },
  '11f': {
    body: 'Válvula de corte unidad 06. Aislamiento hidráulico individual para mantenimiento seguro sin vaciado del sistema.',
    norm: 'NTC 1500:2020 (4.ª act.) · Presión nominal y material del proyecto',
  },
  '11g': {
    body: 'Válvula de corte unidad 07. Aislamiento hidráulico individual para mantenimiento seguro sin vaciado del sistema.',
    norm: 'NTC 1500:2020 (4.ª act.) · Presión nominal y material del proyecto',
  },
};
