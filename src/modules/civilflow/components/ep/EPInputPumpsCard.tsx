/** Tarjeta 4 «Configuración de bombas» de la entrada del ep (Equipo de Presión): bombas en
 *  trabajo y en reserva, control con variador (margen, banda, caudal mínimo de parada) y
 *  tubería del cuarto, con la barra resumen de total y caudal por bomba (Qb (Caudal por bomba)).
 *  Ej: 2 en trabajo + 1 en reserva muestra «Total: 3 bombas». */
import React from 'react';
import Card from '../shared/Card.tsx';
import Tbl from '../shared/Tbl';
import EditButton from '../shared/EditButton.tsx';
import { LazyInp, Param, Comment, type EPData } from './EPShared';
import { EP_MATS } from './epEngine.ts';
import { unS, type EpUn } from './epUnidades.ts';

interface EPInputPumpsCardProps {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  unidad: EpUn;
  editBombas: boolean;
  setEditBombas: React.Dispatch<React.SetStateAction<boolean>>;
  /** Resumen derivado en la página: total de bombas, en trabajo, en reserva y Qb por bomba. */
  ntot: number;
  nt: number;
  nr: number;
  Qb: number;
}

export default function EPInputPumpsCard({
  ep,
  updEP,
  unidad,
  editBombas,
  setEditBombas,
  ntot,
  nt,
  nr,
  Qb,
}: EPInputPumpsCardProps) {
  return (
    <Card
      className="ep-card-col"
      iconImg="/iconos_civilflow/diseno_redes/equipos/config_bombas.webp"
      iconClassName="card-icon-22"
      title="4. Configuración de bombas"
      bodyClassName="card-b-p4"
      headerRight={<EditButton edit={editBombas} setEdit={setEditBombas} />}
    >
      <div className="ep-grid-2-6">
        <div className="ep-bordered">
          <div className="ep-tiny-label">Bombas en trabajo</div>
          <div className="ep-px-row">
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editBombas}
              field="nt"
              ariaLabel="Bombas en trabajo"
              className="ds-si-strong"
            />
          </div>
          <div className="ep-dim">Operan simultáneamente en régimen normal</div>
        </div>
        <div className="ep-bordered">
          <div className="ep-tiny-label">Bombas en reserva</div>
          <div className="ep-px-row">
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editBombas}
              field="nr"
              ariaLabel="Bombas en reserva"
              className="ds-si-strong"
            />
          </div>
          <div className="ep-dim">Reserva · arranque automático por falla</div>
        </div>
      </div>
      <Tbl
        caption="Control con variador y tubería del cuarto"
        thClassName="tbl-th-11"
        tdClassName="tbl-td-12"
        tdlClassName="tbl-tdl-13"
        cols={['Control con variador', 'Valor', 'Ud.', 'Comentario / Referencia']}
        rows={[
          [
            <Param name="Margen sobre P mín." sub="Para fijar el arranque" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editBombas}
              field="margen"
              ariaLabel="Margen sobre presión mínima"
            />,
            unS(unidad),
            <Comment>
              <span className="ep-note-600">0–3</span> · Arranque = P mín. descarga + margen,
              redondeado hacia arriba.
            </Comment>,
          ],
          [
            <Param name="Banda de control" sub="Arranque → parada" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editBombas}
              field="dif"
              ariaLabel="Banda de control del variador"
            />,
            unS(unidad),
            <Comment>
              <span className="ep-note-600">Típ. 3–10</span> · P objetivo (setpoint) = arranque +
              banda / 2.
            </Comment>,
          ],
          [
            <Param name="Caudal mín. de parada" sub="% de Qb" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editBombas}
              field="qminp"
              ariaLabel="Caudal mínimo de parada"
            />,
            '%',
            <Comment>
              <span className="ep-note-600">Típ. 10</span> · Bajo este caudal el variador detiene la
              bomba y el tanque abastece.
            </Comment>,
          ],
          [
            <Param name="Tubería del cuarto" sub="Carga dInt y presión admisible" />,
            <select
              className="ds-si"
              value={ep.mat}
              onChange={(e) => updEP('mat', e.target.value)}
              aria-label="Material de la tubería del cuarto"
              disabled={!editBombas}
            >
              {Object.values(EP_MATS).map((m) => (
                <option key={m.clave} value={m.clave}>
                  {m.corto}
                </option>
              ))}
            </select>,
            '',
            <Comment>
              <span className="ep-note-600">Con presión admisible</span> · La parada y la PSV no
              pueden superar la admisible del material.
            </Comment>,
          ],
        ]}
      />
      <div className="ep-summary-bar">
        <span className="ep-summary-main">
          Total: {ntot} bombas · {nt} trabajo + {nr} reserva · Qb = {Qb > 0 ? Qb.toFixed(2) : '—'}{' '}
          L/s c/u
        </span>
      </div>
    </Card>
  );
}
