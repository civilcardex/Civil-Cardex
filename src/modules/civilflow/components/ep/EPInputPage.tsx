/** Página 1 del EPC: las 3 tablas de entrada de V24. La barra superior y los modales de
 *  referencia viven en PressureEquipmentDesign (aparecen en TODAS las páginas); aquí llegan
 *  solo como callbacks (onVerGuia, onImportar, onCisterna). */
import React, { useEffect, useState } from 'react';
import { CampoEp, LazyInp, TablaCampos, type EPData } from './EPShared';
import Card from '../shared/Card';
import EditButton from '../shared/EditButton';
import { calcEpc } from './epAdapter';
import { dec } from '../../utils/parseDecimal.ts';
import { apLim } from './epAparatos.ts';
import { type EpUn } from './epUnidades.ts';
import EPInputFlowsCard from './EPInputFlowsCard.tsx';
import EPInputPressuresCard from './EPInputPressuresCard.tsx';
import EPInputPumpsCard from './EPInputPumpsCard.tsx';

interface EPInputPageProps {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  /** Unidad de presentación activa (m.c.a./bar/psi/kPa), persistida en el contenedor. */
  unidad: EpUn;
  /** ⓘ de un campo: el contenedor abre el esquema guía resaltando el grupo. */
  onVerGuia: (grupo: string) => void;
  /** «Importar Perfil»: el contenedor abre el modal de importación. */
  onImportar: () => void;
  /** «Usos y geometría»: el contenedor abre el modal de cisterna. */
  onCisterna: () => void;
}

function EPInputPage({ ep, updEP, unidad, onVerGuia, onImportar, onCisterna }: EPInputPageProps) {
  const isRed = ep.modo === 'red';

  /* Pmin dentro del rango del aparato elegido: restauración automática — el motor
   *  además alerta si queda bajo el confort (grifería de baja presión). */
  useEffect(() => {
    const lim = apLim(parseInt(ep.apsel, 10));
    if (!lim) return;
    const v = dec(ep.pmin);
    if (v > 0 && (v < lim.min - 1e-9 || v > lim.max + 1e-9)) {
      updEP('pmin', String(v < lim.min ? lim.min : lim.max));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ep.apsel, ep.pmin]);

  const [editCaudales, setEditCaudales] = useState(false);
  const [editPresiones, setEditPresiones] = useState(false);
  const [editCis, setEditCis] = useState(false);
  const calc = React.useMemo(() => calcEpc(ep), [ep]);
  const almacenamiento = isRed ? null : calc;
  const [editBombas, setEditBombas] = useState(false);

  return (
    <div className="flex-col-6 flex-1 min-h-0">
      {/* Una fila de 3 columnas (colapsa a 2 y a 1 con el ancho): cada tabla ocupa su columna. */}
      <div className="ep-grid-3">
        <EPInputFlowsCard
          hfotros={calc.hfotros}
          ep={ep}
          updEP={updEP}
          unidad={unidad}
          editCaudales={editCaudales}
          setEditCaudales={setEditCaudales}
          onVerGuia={onVerGuia}
        />
        <EPInputPressuresCard
          ep={ep}
          updEP={updEP}
          unidad={unidad}
          isRed={isRed}
          editPresiones={editPresiones}
          setEditPresiones={setEditPresiones}
          onImportar={onImportar}
          onVerGuia={onVerGuia}
        />
        {almacenamiento && (
          <Card
            title="3. Cisterna"
            className="ep-card-col"
            iconImg="/iconos_civilflow/diseno_redes/equipos/succion_cisterna.webp"
            iconClassName="card-icon-22"
            bodyClassName="card-b-p4"
            headerRight={
              <div className="flex-row-6">
                <button type="button" className="ep-btn-mini" onClick={onCisterna}>
                  Usos y geometría ▸
                </button>
                <EditButton edit={editCis} setEdit={setEditCis} />
              </div>
            }
          >
            <TablaCampos ariaLabel="Cisterna">
              <CampoEp
                texto="Consumo diario"
                titulo="Suma de cantidades por dotación de cada uso"
                unidad="L/d"
              >
                <span className="ep-mb">{Math.round(almacenamiento.cdia)}</span>
              </CampoEp>
              <CampoEp
                texto="Días de autonomía"
                titulo="Días de consumo que debe almacenar la cisterna"
                unidad="días"
              >
                <LazyInp
                  ep={ep}
                  updEP={updEP}
                  disabled={!editCis}
                  field="diasAut"
                  ariaLabel="Días de autonomía"
                />
              </CampoEp>
              <CampoEp
                texto="Reserva contra incendio"
                titulo="Volumen reservado para la red contra incendio"
                unidad="L"
              >
                <LazyInp
                  ep={ep}
                  updEP={updEP}
                  disabled={!editCis}
                  field="bciL"
                  ariaLabel="Reserva contra incendio"
                />
              </CampoEp>
              <CampoEp
                texto="Volumen construido"
                titulo="Área total por altura construida"
                unidad="m³"
              >
                <span className="ep-mb">
                  {almacenamiento.cis ? almacenamiento.cis.vgeo.toFixed(1) : '—'}
                </span>
              </CampoEp>
            </TablaCampos>
          </Card>
        )}
        {isRed && (
          <EPInputPumpsCard
            ep={ep}
            updEP={updEP}
            unidad={unidad}
            editBombas={editBombas}
            setEditBombas={setEditBombas}
            onVerGuia={onVerGuia}
          />
        )}
      </div>
    </div>
  );
}
export default React.memo(EPInputPage);
