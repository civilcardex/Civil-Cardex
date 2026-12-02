/** Parámetros de Civil Manager que dan contexto a los costos y presupuestos. */
const managerConfig = {
  name: 'Configuración y criterios',
  desc: 'Perfil de país, parámetros APU, factores, unidades y clasificación de recursos.',
  icon: 'tune',
  color: '#F59E0B',
  sections: [
    {
      title: 'Empezar por el perfil de país',
      body: (
        <div className="space-y-3">
          <p>
            En <strong>Catálogos → Configuración → Perfil de país</strong> selecciona el contexto
            del proyecto antes de cotizar. Revisa la moneda, las unidades y los parámetros
            económicos que presenta la aplicación. La selección organiza valores de partida; no
            sustituye las condiciones del pliego, el contrato ni la revisión fiscal y laboral.
          </p>
          <p>
            Si trabajas en otro país, confirma el perfil antes de copiar un APU (Análisis de Precios
            Unitarios) anterior. Mantener la cifra y cambiar solo el símbolo de moneda no convierte
            una cotización ni actualiza salarios o impuestos.
          </p>
        </div>
      ),
    },
    {
      title: 'Parámetros APU y factor prestacional',
      body: (
        <div className="space-y-3">
          <p>
            <strong>Parámetros APU</strong> reúne porcentajes y reglas económicas que intervienen en
            los análisis y presupuestos. <strong>Factor prestacional</strong> controla cómo se carga
            el costo laboral sobre el salario base. Anota la fuente y la fecha de los valores
            aprobados para el proyecto.
          </p>
          <p>
            Ejemplo: si cambia una prestación aplicable, revisa primero el factor, después el costo
            de las cuadrillas y por último los APU y presupuestos que las utilizan. Comprueba la
            base de cada porcentaje para no cargarlo dos veces.
          </p>
        </div>
      ),
    },
    {
      title: 'Unidades y clasificaciones',
      body: (
        <div className="space-y-3">
          <p>
            Las pestañas <strong>Unidades</strong>, <strong>Categorías insumo</strong>,
            <strong> Categorías APU</strong>, <strong>Tipos de equipo</strong>,
            <strong> Orígenes</strong> y <strong>Unidades de transporte</strong> ordenan los
            catálogos. Define una convención de unidades antes de importar recursos o formularios
            para que precios y consumos se puedan comparar.
          </p>
          <p>
            Un precio por caja no equivale a uno por pieza. Registra la conversión y revisa los APU
            afectados antes de reemplazar una unidad usada en presupuestos.
          </p>
        </div>
      ),
    },
    {
      title: 'Lista de revisión antes de emitir',
      body: (
        <div className="space-y-3">
          <ol className="list-decimal pl-5 space-y-1">
            <li>Confirma país, moneda, unidad y alcance del contrato.</li>
            <li>Verifica fecha, fuente y unidad de las cotizaciones.</li>
            <li>Comprueba salarios, factores y rendimientos de las cuadrillas.</li>
            <li>Contrasta porcentajes e impuestos con las reglas vigentes aplicables.</li>
            <li>Revisa el presupuesto exportado antes de enviarlo.</li>
          </ol>
          <p>
            Los importes ilustrativos de esta documentación no son tarifas oficiales. Cuando una
            regla depende de país, municipio o contrato, confirma la fuente vigente y deja
            constancia de la decisión en el expediente del proyecto.
          </p>
        </div>
      ),
    },
  ],
};

export default managerConfig;
