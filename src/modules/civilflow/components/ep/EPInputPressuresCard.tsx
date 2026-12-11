/** Tarjeta 3 «Presiones y cotas» de la entrada del ep (Equipo de Presión): presión de
 *  acometida (solo en modo red), aparato crítico con su presión de confort, cotas y entorno
 *  (altitud, temperatura). Ej: en modo red la fila «Presión acometida» sí se muestra. */
import React from 'react';
import Card from '../shared/Card.tsx';
import Tbl from '../shared/Tbl';
import EditButton from '../shared/EditButton.tsx';
import { LazyInp, Param, Comment, type EPData } from './EPShared';
import { EP_APARATOS, apLim } from './epAparatos.ts';
import { unS, type EpUn } from './epUnidades.ts';

interface EPInputPressuresCardProps {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  unidad: EpUn;
  isRed: boolean;
  editPresiones: boolean;
  setEditPresiones: React.Dispatch<React.SetStateAction<boolean>>;
  onImportar: () => void;
}

export default function EPInputPressuresCard({
  ep,
  updEP,
  unidad,
  isRed,
  editPresiones,
  setEditPresiones,
  onImportar,
}: EPInputPressuresCardProps) {
  return (
    <Card
      className="ep-card-col"
      iconImg="/iconos_civilflow/diseno_redes/equipos/presiones_y_cotas.webp"
      iconClassName="card-icon-22"
      title="3. Presiones y cotas"
      bodyClassName="card-b-p0"
      headerRight={
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            className="ep-btn-mini"
            onClick={onImportar}
            title="Importar los 7 datos del Perfil de presiones (revisión todo o nada)"
          >
            ⇩ Importar Perfil
          </button>
          <EditButton edit={editPresiones} setEdit={setEditPresiones} />
        </div>
      }
    >
      <Tbl
        caption="Presiones y cotas"
        thClassName="tbl-th-11"
        tdClassName="tbl-td-12"
        tdlClassName="tbl-tdl-13"
        cols={['Parámetro', 'Valor', 'Ud.', 'Comentario / Referencia']}
        rows={[
          ...(isRed
            ? ([
                [
                  <Param name="Presión acometida" sub="Red pública en entrega" />,
                  <LazyInp
                    unidad={unidad}
                    ep={ep}
                    updEP={updEP}
                    disabled={!editPresiones}
                    field="pred"
                    ariaLabel="Presión acometida"
                  />,
                  unS(unidad),
                  <Comment>
                    <span className="ep-note-600">Medida en campo</span> · Usar convertidor 1. Ej:
                    200 kPa = 20.39 m.c.a.
                  </Comment>,
                ],
              ] as React.ReactNode[][])
            : []),
          [
            <Param name="Aparato crítico" sub="Tipo de aparato más desfavorable" />,
            <select
              className="ds-si"
              value={ep.apsel}
              onChange={(e) => {
                const i = parseInt(e.target.value, 10);
                const a = apLim(i);
                updEP('apsel', e.target.value);
                if (a) updEP('pmin', String(a.confort));
                updEP('apcrit', a ? a.nombre : '');
              }}
              aria-label="Tipo de aparato crítico"
              disabled={!editPresiones}
            >
              {EP_APARATOS.map((a, i) => (
                <option key={a.nombre} value={String(i)}>
                  {a.nombre}
                </option>
              ))}
              <option value="-1">Otro (escribir)</option>
            </select>,
            '',
            <Comment>
              <span className="ep-note-600">Tabla de 3 niveles</span> · Al elegir el tipo se carga
              su presión de confort en Pmin (editable entre la mínima y la máxima del aparato).
            </Comment>,
          ],
          [
            <Param name="Presión mínima punto crítico" sub="Aparato más desfavorable" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editPresiones}
              field="pmin"
              ariaLabel="Presión mínima punto crítico"
              className="ni"
            />,
            unS(unidad),
            <Comment>
              <span className="ep-note-600">IPC 604.3 · confort</span> · Entre la mínima y la máxima
              del aparato elegido; por debajo del confort se acepta con alerta (grifería de baja
              presión).
            </Comment>,
          ],
          [
            <Param name="P parada máxima" sub="Del Perfil de presiones" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editPresiones}
              field="poffmax"
              ariaLabel="P parada máxima admisible"
              className="ni"
            />,
            unS(unidad),
            <Comment>
              <span className="ep-note-600">Perfil</span> · Menor entre el límite de la tubería y la
              estática en pisos sin VRP. Vacío = sin verificar.
            </Comment>,
          ],
          [
            <Param name="Altitud" sub="Para la presión atmosférica (NPSH)" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editPresiones}
              field="altitud"
              ariaLabel="Altitud del proyecto"
            />,
            'm s.n.m.',
            <Comment>
              <span className="ep-note-600">Patm</span> · 10,33 m.c.a. a nivel del mar, decrece con
              la altitud.
            </Comment>,
          ],
          [
            <Param name="Temperatura del agua" sub="Para la presión de vapor (NPSH)" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editPresiones}
              field="temp"
              ariaLabel="Temperatura del agua"
            />,
            '°C',
            <Comment>
              <span className="ep-note-600">Antoine</span> · 20 °C → 0,24 m.c.a. de vapor.
            </Comment>,
          ],
          [
            <Param name="Presión máxima sistema" sub="Límite 500 kPa = 51.0 m.c.a." />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editPresiones}
              field="pmax"
              ariaLabel="Presión máxima sistema"
              className="ni"
            />,
            unS(unidad),
            <Comment>
              <span className="ep-note-600">NSR-10 H.4.2</span> · Instalar RRP si Pred supera este
              valor.
            </Comment>,
          ],
          [
            <Param name="Cota bomba" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editPresiones}
              field="zbomba"
              ariaLabel="Cota bomba"
              className="ni"
            />,
            'm',
            <Comment>Nivel de instalación del equipo. Referencia = 0.00 m.</Comment>,
          ],
          [
            <Param name="Cota punto más desfavorable" sub="Piso más alto o aparato más lejano" />,
            <LazyInp
              unidad={unidad}
              ep={ep}
              updEP={updEP}
              disabled={!editPresiones}
              field="ztop"
              ariaLabel="Cota punto más desfavorable"
              className="ni"
            />,
            'm',
            <Comment>Del levantamiento topográfico o planos arquitectónicos.</Comment>,
          ],
        ]}
      />
    </Card>
  );
}
