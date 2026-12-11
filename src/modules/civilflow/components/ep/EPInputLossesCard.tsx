/** Tarjeta 2 «Pérdidas de carga» de la entrada del ep (Equipo de Presión): pérdidas de las
 *  redes af (Agua Fría) y ac (Agua Caliente) más las del cuarto de bombas (automáticas por
 *  método K o manuales). Ej: marcar «auto» deshabilita el campo manual del cuarto. */
import React from 'react';
import Card from '../shared/Card.tsx';
import Tbl from '../shared/Tbl';
import EditButton from '../shared/EditButton.tsx';
import { LazyInp, Param, Comment, type EPData } from './EPShared';
import { unS, type EpUn } from './epUnidades.ts';

interface EPInputLossesCardProps {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  unidad: EpUn;
  editPerdidas: boolean;
  setEditPerdidas: React.Dispatch<React.SetStateAction<boolean>>;
}

export default function EPInputLossesCard({
  ep,
  updEP,
  unidad,
  editPerdidas,
  setEditPerdidas,
}: EPInputLossesCardProps) {
  return (
    <Card
      className="ep-card-col"
      iconImg="/iconos_civilflow/diseno_redes/equipos/perdidas_de_carga.webp"
      iconClassName="card-icon-22"
      title="2. Pérdidas de carga"
      bodyClassName="card-b-p0"
      headerRight={<EditButton edit={editPerdidas} setEdit={setEditPerdidas} />}
    >
      <Tbl
        caption="Pérdidas de carga"
        thClassName="tbl-th-11"
        tdClassName="tbl-td-12"
        tdlClassName="tbl-tdl-13"
        cols={['Parámetro', 'Valor', 'Ud.', 'Comentario / Referencia']}
        rows={[
          [
            <Param name="Pérdidas red AF" sub="Tramos + accesorios" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editPerdidas}
              field="hfac"
              ariaLabel="Pérdidas red AF"
              className="ni"
            />,
            unS(unidad),
            <Comment>
              <span className="ep-note-600">Darcy-Weisbach</span> · Sumatoria pérdidas tramo más
              desfavorable de la red AC.
            </Comment>,
          ],
          [
            <Param name="Pérdidas red ACS" sub="Tramos + accesorios" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editPerdidas}
              field="hfacs"
              ariaLabel="Pérdidas red ACS"
            />,
            unS(unidad),
            <Comment>
              <span className="ep-note-600">Darcy-Weisbach</span> · El módulo usa MAX(Hf_ac, Hf_acs)
              como pérdida crítica de diseño.
            </Comment>,
          ],
          [
            <Param name="Pérdidas cuarto de bombas" sub="Válvulas, cheque, filtro, colectores" />,
            <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 11 }}>
                <input
                  type="checkbox"
                  checked={ep.hfauto !== 'false'}
                  onChange={(e) => updEP('hfauto', e.target.checked ? 'true' : 'false')}
                  aria-label="Calcular pérdidas del cuarto con el esquema"
                />
                auto
              </label>
              <LazyInp
                unidad={unidad}
                ep={ep}
                updEP={updEP}
                disabled={!editPerdidas || ep.hfauto !== 'false'}
                field="hfotros"
                ariaLabel="Pérdidas cuarto de bombas"
              />
            </span>,
            unS(unidad),
            <Comment>
              <span className="ep-note-600">Método K</span> · Con «auto» se calculan con los
              accesorios del esquema sugerido (VC 0,2 · cheque 2,5 · tee 1,0 · codo 0,75 · filtro Y
              3,0, +10 % tramos). Manual: intercambiador, filtros de zona u otros.
            </Comment>,
          ],
        ]}
      />
    </Card>
  );
}
