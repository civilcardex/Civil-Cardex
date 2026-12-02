import { fx } from './ui';

/** Guía del presupuesto: cantidades, resumen económico y entregables. */
const managerBudgets = {
  name: 'Presupuestos y entregables',
  desc: 'Proyectos, ítems, AIU, importación de formularios y archivos de entrega.',
  icon: 'summarize',
  color: '#F59E0B',
  sections: [
    {
      title: 'Del proyecto a los ítems',
      body: (
        <div className="space-y-3">
          <p>
            En <strong>Presupuestos → Proyectos</strong> crea el presupuesto. En{' '}
            <strong>Ítems</strong>
            organiza capítulos, selecciona el APU (Análisis de Precios Unitarios) de cada actividad
            e introduce la cantidad de obra. La unidad del ítem debe coincidir con la del APU.
          </p>
          {fx('Costo directo del ítem = costo directo unitario del APU × cantidad de obra')}
          <p>
            Ejemplo: un APU de excavación de 80 por m³ y un metrado de 25 m³ producen un costo
            directo de 2.000. Revisa el metrado antes de interpretar el total.
          </p>
        </div>
      ),
    },
    {
      title: 'Leer el resumen AIU',
      body: (
        <div className="space-y-3">
          <p>
            <strong>Resumen AIU</strong> muestra cómo inciden administración, imprevistos y utilidad
            sobre los costos directos. También refleja los parámetros tributarios configurados.
            Confirma la base de cada porcentaje y el alcance contractual de los cargos antes de usar
            el total como precio de oferta.
          </p>
          <p>
            Un porcentaje puede estar bien calculado y ser inaplicable al contrato. Usa el perfil
            del país como punto de partida y valida los valores vigentes y las condiciones del
            cliente para el proyecto concreto.
          </p>
        </div>
      ),
    },
    {
      title: 'Estados y cierre del presupuesto',
      body: (
        <div className="space-y-3">
          <p>
            El proyecto pasa por <strong>borrador</strong>, <strong>en revisión</strong> y
            <strong> cerrado</strong>. Los estados editables toman datos actuales de APU y
            catálogos. El cierre guarda una copia de los recursos, análisis y parámetros usados para
            que el presupuesto entregado tenga una base reconocible.
          </p>
          <p>
            Si cambias precios o rendimientos después, compara el total nuevo con el cerrado.
            Reabrir y cerrar de nuevo actualiza la base del presupuesto, por lo que conviene revisar
            el entregable antes de sustituir una oferta anterior.
          </p>
        </div>
      ),
    },
    {
      title: 'Importar y entregar',
      body: (
        <div className="space-y-3">
          <p>
            <strong>Importar Formulario</strong> ayuda a cargar un formulario de cantidades en
            Excel. Comprueba cómo quedaron asociadas las actividades, las unidades y las cantidades
            antes de calcular. En <strong>Entregables</strong> puedes generar el presupuesto en
            Excel o PDF y una lista de precios en Excel.
          </p>
          <p>
            Abre el archivo exportado y contrasta capítulos, subtotales, AIU y total con la
            pantalla. Conserva la versión y la fecha de la oferta junto con las cotizaciones que
            sustentaron los recursos.
          </p>
        </div>
      ),
    },
  ],
};

export default managerBudgets;
