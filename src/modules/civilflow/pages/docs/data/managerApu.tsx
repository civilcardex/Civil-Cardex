import { fx } from './ui';

/** Guía para construir y revisar un análisis de precios unitarios en Civil Manager. */
const managerApu = {
  name: 'Análisis de precios unitarios',
  desc: 'Recursos, consumos y rendimientos que forman el costo de una unidad de obra.',
  icon: 'calculate',
  color: '#F59E0B',
  sections: [
    {
      title: 'Definir la actividad y su unidad',
      body: (
        <div className="space-y-3">
          <p>
            En <strong>APU (Análisis de Precios Unitarios)</strong> crea una actividad con código,
            nombre y unidad. La unidad determina qué significa cada consumo: si la actividad se mide
            en m³, todos los recursos se asignan por un m³ ejecutado. Usa un nombre que identifique
            el alcance y no agrupe tareas con rendimientos distintos.
          </p>
          <p>
            Ejemplo: «Concreto para zapata, colocado», unidad m³. Las cantidades totales de concreto
            se introducen más tarde como ítems del presupuesto.
          </p>
        </div>
      ),
    },
    {
      title: 'Componer el costo directo',
      body: (
        <div className="space-y-3">
          <p>
            El editor separa <strong>mano de obra, equipos, insumos y transporte</strong>. Asigna a
            cada recurso su cantidad o tiempo por unidad de actividad y verifica que la unidad del
            catálogo sea compatible. El precio proviene del recurso; el consumo describe cómo se usa
            en esta actividad.
          </p>
          {fx(
            'Costo directo unitario = mano de obra + equipos + insumos + transporte + cargos directos configurados',
          )}
          <p>
            Si un insumo cuesta 20 por kg y se consumen 3 kg por m³, aporta 60 por m³ antes del
            desperdicio configurado. Comprueba también el tiempo de equipo y la composición de la
            cuadrilla: un rendimiento mal expresado puede dominar el APU.
          </p>
        </div>
      ),
    },
    {
      title: 'Herramienta, desperdicio y preparados en obra',
      body: (
        <div className="space-y-3">
          <p>
            La herramienta menor y el desperdicio se calculan con los parámetros y porcentajes que
            aparecen en el análisis. Revísalos por actividad; no añadas otra vez el mismo importe
            como insumo. El transporte tiene su propia sección para distinguir una tarifa fija de
            una tarifa por distancia.
          </p>
          <p>
            Un <strong>APU básico</strong> puede representar un material preparado en obra y
            alimentar otros análisis como insumo asociado. Revisa primero su costo y después los APU
            que lo consumen para evitar costos duplicados o ciclos.
          </p>
        </div>
      ),
    },
    {
      title: 'Revisar y reutilizar el análisis',
      body: (
        <div className="space-y-3">
          <p>
            Antes de llevar un APU al presupuesto, comprueba código, unidad, precios y fecha de
            cotización, consumo, rendimiento y subtotal de cada grupo. El catálogo de APU permite
            buscar análisis y exportarlos a Excel o PDF para revisión.
          </p>
          <p>
            Reutilizar el análisis no fija su precio para siempre: un presupuesto abierto puede
            reflejar cambios del catálogo. Para conservar una oferta, revisa y cierra el presupuesto
            con la versión de precios que aprobaste.
          </p>
        </div>
      ),
    },
  ],
};

export default managerApu;
