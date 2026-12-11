/** Tarjeta 1 «Caudales de diseño» de la entrada del ep (Equipo de Presión): caudal probable
 *  de agua fría (af (Agua Fría)) y de agua caliente (ac (Agua Caliente)), con edición bloqueada
 *  hasta pulsar el botón de la cabecera. Ej: con edición apagada, el campo Qac no acepta texto. */
import React from 'react';
import Card from '../shared/Card.tsx';
import Tbl from '../shared/Tbl';
import EditButton from '../shared/EditButton.tsx';
import { LazyInp, Param, Comment, type EPData } from './EPShared';
import { type EpUn } from './epUnidades.ts';

interface EPInputFlowsCardProps {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  unidad: EpUn;
  editCaudales: boolean;
  setEditCaudales: React.Dispatch<React.SetStateAction<boolean>>;
}

export default function EPInputFlowsCard({
  ep,
  updEP,
  unidad,
  editCaudales,
  setEditCaudales,
}: EPInputFlowsCardProps) {
  return (
    <Card
      className="ep-card-col"
      iconImg="/iconos_civilflow/diseno_redes/equipos/caudales_diseno.webp"
      iconClassName="card-icon-22"
      title="1. Caudales de diseño"
      bodyClassName="card-b-p0"
      headerRight={<EditButton edit={editCaudales} setEdit={setEditCaudales} />}
    >
      <Tbl
        caption="Caudales de diseño"
        thClassName="tbl-th-11"
        tdClassName="tbl-td-12"
        tdlClassName="tbl-tdl-13"
        cols={['Parámetro', 'Valor', 'Ud.', 'Comentario / Referencia']}
        rows={[
          [
            <Param name="Caudal diseño AF" sub="Red agua fría" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editCaudales}
              field="qac"
              ariaLabel="Caudal diseño AF"
              className="ni"
            />,
            'L/s',
            <Comment>
              <span className="ep-note-600">Hunter / RAS 2000</span> · Caudal probable de la red de
              agua fría. Obtenido del diseño hidráulico.
            </Comment>,
          ],
          [
            <Param name="Caudal diseño ACS" sub="Red agua caliente" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editCaudales}
              field="qasc"
              ariaLabel="Caudal diseño ACS"
            />,
            'L/s',
            <Comment>
              <span className="ep-note-600">Hunter / RAS 2000</span> · Típico 60–70% del Qac. Del
              diseño de red ACS.
            </Comment>,
          ],
        ]}
      />
    </Card>
  );
}
