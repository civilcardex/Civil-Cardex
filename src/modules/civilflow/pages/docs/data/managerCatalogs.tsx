import { fx } from './ui';

/** Catálogos de Civil Manager y su efecto en los análisis de precios unitarios. */
const managerCatalogs = {
  name: 'Catálogos de recursos',
  desc: 'Colaboradores, cuadrillas, insumos, equipos y proveedores que alimentan los APU.',
  icon: 'inventory_2',
  color: '#F59E0B',
  sections: [
    {
      title: 'Colaboradores y cuadrillas',
      body: (
        <div className="space-y-3">
          <p>
            En <strong>Catálogos → Colaboradores</strong> registra los cargos y su salario base. En{' '}
            <strong>Cuadrillas</strong> agrupa cargos e indica cuántas personas de cada uno
            intervienen. El jornal que usa un APU se deriva del cargo y de la configuración de
            factores prestacionales.
          </p>
          <p>
            Una cuadrilla de un oficial y dos ayudantes describe la composición del equipo humano.
            El tiempo que emplea cada cargo por unidad de obra se introduce después, dentro del APU.
            Revisa ambos datos: personas y jornadas por unidad.
          </p>
        </div>
      ),
    },
    {
      title: 'Insumos, orígenes y proveedores',
      body: (
        <div className="space-y-3">
          <p>
            El catálogo de <strong>Insumos</strong> guarda nombre, unidad, categoría, origen, costo
            unitario, proveedor y fecha de cotización. El consumo y el desperdicio se especifican en
            cada APU porque una misma tubería puede usarse en actividades distintas.
          </p>
          {fx(
            'Costo de material en el APU = precio de catálogo × consumo × (1 + desperdicio / 100)',
          )}
          <p>
            En <strong>Proveedores</strong> conserva el contacto y la referencia de la compra. Antes
            de reutilizar una cotización, confirma que la unidad del proveedor coincide con la del
            insumo y que su precio sigue vigente. Los insumos de origen “Preparado en obra” pueden
            tomar su costo de un APU básico asociado.
          </p>
        </div>
      ),
    },
    {
      title: 'Equipos y transporte',
      body: (
        <div className="space-y-3">
          <p>
            <strong>Equipos</strong> conserva una tarifa por hora, el tipo de equipo y la fecha de
            cotización. Dentro del APU se indica el tiempo de uso por unidad de actividad. El
            transporte se registra como recurso separado: una tarifa global cobra un valor fijo y
            una tarifa por distancia usa los kilómetros indicados.
          </p>
          <p>
            Ejemplo: una vibradora a 15.000 por hora que trabaja 0,25 horas por m³ aporta 3.750 por
            m³ al costo directo. El número 0,25 es tiempo por unidad; no es la producción diaria de
            la máquina.
          </p>
        </div>
      ),
    },
    {
      title: 'Actualizar precios con trazabilidad',
      body: (
        <div className="space-y-3">
          <p>
            La pantalla de catálogos permite buscar, editar y, en varios recursos, importar o
            exportar Excel. Después de actualizar una tarifa, revisa los APU que usan ese recurso y
            los presupuestos abiertos que dependen de ellos. Un presupuesto cerrado conserva su
            copia de cálculo hasta que se vuelva a abrir y cerrar con datos nuevos.
          </p>
          <p>
            Una lista de precios útil deja visible al menos unidad, fecha y proveedor. Sin esos tres
            datos, una diferencia de precio puede deberse a una cotización vieja o a una conversión
            de unidades, no a un cambio real de mercado.
          </p>
        </div>
      ),
    },
  ],
};

export default managerCatalogs;
