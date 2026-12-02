import { fx } from './ui';

/** Puerta de entrada a Civil Manager: del recurso cotizado al presupuesto entregable. */
const manager = {
  name: 'Información general',
  desc: 'Recorrido de Civil Manager: catálogos, análisis de precios unitarios y presupuestos.',
  icon: 'dashboard',
  color: '#F59E0B',
  sections: [
    {
      title: 'De los recursos al presupuesto',
      body: (
        <div className="space-y-3">
          <p>
            Civil Manager organiza el costo de una obra en tres niveles. En{' '}
            <strong>Catálogos</strong> registras personas, materiales, equipos y proveedores. En{' '}
            <strong>Análisis de precios unitarios (APU)</strong> combinas esos recursos para costear
            una unidad de actividad. En <strong>Presupuestos</strong> asignas cantidades de obra a
            los APU y obtienes los totales.
          </p>
          <ol className="list-decimal pl-5 space-y-1">
            <li>Configura país, moneda, unidades y parámetros económicos del proyecto.</li>
            <li>Completa los catálogos con precios, fechas y unidades verificables.</li>
            <li>Construye cada APU con consumo y rendimiento por unidad de obra.</li>
            <li>Agrega ítems al presupuesto y revisa el resumen antes de entregar.</li>
          </ol>
        </div>
      ),
    },
    {
      title: 'Cuatro magnitudes que no se deben mezclar',
      body: (
        <div className="space-y-3">
          <p>
            El precio de un insumo, su consumo dentro del APU, el costo de una unidad de actividad y
            la cantidad total de obra son datos distintos. Confundirlos multiplica el resultado dos
            veces.
          </p>
          {fx('Precio de insumo × consumo por unidad → costo del recurso en el APU')}
          {fx('Costo unitario del APU × cantidad de obra → costo directo del ítem')}
          <p>
            Ejemplo: si instalar 1 m de tubería cuesta 40 unidades monetarias y el presupuesto pide
            30 m, el costo directo del ítem es 1.200. Los 30 m van en la cantidad del presupuesto;
            el APU sigue describiendo solamente 1 m.
          </p>
        </div>
      ),
    },
    {
      title: 'Qué revisar antes de cotizar',
      body: (
        <div className="space-y-3">
          <p>
            Comprueba el país y la moneda del proyecto, la fecha de los precios, la unidad de cada
            APU y los rendimientos de mano de obra y equipo. Después revisa los porcentajes de
            administración, imprevistos y utilidad, y la configuración tributaria que corresponda al
            contrato.
          </p>
          <p>
            Los importes de ejemplo de esta guía explican cómo trabaja la aplicación. Antes de
            presentar una oferta, valida salarios, prestaciones, impuestos y condiciones del
            contrato con sus fuentes vigentes.
          </p>
        </div>
      ),
    },
    {
      title: 'Presupuesto en curso y presupuesto cerrado',
      body: (
        <div className="space-y-3">
          <p>
            En <strong>borrador</strong> o <strong>en revisión</strong>, el presupuesto usa los
            catálogos vigentes: cambiar un insumo puede modificar el total. Al pasar a{' '}
            <strong>cerrado</strong>, Civil Manager toma una copia de APU, recursos y parámetros
            para conservar el cálculo con el que se cerró.
          </p>
          <p>
            Cierra solo después de revisar ítems, cantidades y resumen. Si necesitas recalcular con
            precios nuevos, vuelve a un estado editable y comprueba el resultado antes de cerrarlo
            otra vez.
          </p>
        </div>
      ),
    },
  ],
};

export default manager;
