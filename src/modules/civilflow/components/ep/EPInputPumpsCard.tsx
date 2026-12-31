/** Tabla 3/4 «Equipo sugerido. variador de frecuencia» de la entrada del ep (Equipo de
 *  Presión): exactamente las 12 filas del HTML V24 (bombas en trabajo/reserva, ajustes del
 *  variador, eficiencias, factor de seguridad, velocidades y material del cuarto) más la
 *  fila nueva propia «Serie comercial del motor». Ej: cambiar η_m aquí mueve la potencia
 *  eléctrica en Cálculo. */
import React from 'react';
import Card from '../shared/Card.tsx';
import EditButton from '../shared/EditButton.tsx';
import { CampoEp, LazyInp, TablaCampos, type EPData } from './EPShared';
import { EP_MATS } from './epEngine.ts';
import { unS, type EpUn } from './epUnidades.ts';

interface EPInputPumpsCardProps {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  unidad: EpUn;
  editBombas: boolean;
  setEditBombas: React.Dispatch<React.SetStateAction<boolean>>;
  onVerGuia?: (grupo: string) => void;
}

export default function EPInputPumpsCard({
  ep,
  updEP,
  unidad,
  editBombas,
  setEditBombas,
  onVerGuia,
}: EPInputPumpsCardProps) {
  const inp = (field: keyof EPData, aria: string, conUnidad = false) => (
    <LazyInp
      unidad={conUnidad ? unidad : undefined}
      ep={ep}
      updEP={updEP}
      disabled={!editBombas}
      field={field}
      ariaLabel={aria}
    />
  );
  return (
    <Card
      className="ep-card-col"
      iconImg="/iconos_civilflow/diseno_redes/equipos/config_bombas.webp"
      iconClassName="card-icon-20"
      title={(ep.modo === 'red' ? 3 : 4) + '. Equipo sugerido. variador de frecuencia'}
      bodyClassName="card-b-p4"
      headerRight={
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span className="ep-dim">editable</span>
          <EditButton edit={editBombas} setEdit={setEditBombas} />
        </div>
      }
    >
      <TablaCampos ariaLabel="Equipo sugerido. variador de frecuencia">
        <CampoEp
          titulo="Operan en paralelo a caudal de diseño."
          texto="Bombas en trabajo"
          unidad="ud"
          onVerGuia={onVerGuia}
        >
          {inp('nt', 'Bombas en trabajo')}
        </CampoEp>
        <CampoEp
          titulo="Mínimo 1, con alternancia."
          texto="Bombas en reserva"
          unidad="ud"
          onVerGuia={onVerGuia}
        >
          {inp('nr', 'Bombas en reserva')}
        </CampoEp>
        <CampoEp
          titulo="La presión de arranque se fija en P mín. descarga + margen, redondeada hacia arriba."
          texto="Margen sobre la presión mínima"
          unidad={unS(unidad)}
          onVerGuia={onVerGuia}
        >
          {inp('margen', 'Margen sobre la presión mínima', true)}
        </CampoEp>
        <CampoEp
          titulo="Banda arranque–parada del variador (típ. 0,3–1,0 bar). P objetivo (setpoint) = arranque + banda/2."
          texto="Banda de control del variador"
          unidad={unS(unidad)}
          onVerGuia={onVerGuia}
        >
          {inp('dif', 'Banda de control del variador', true)}
        </CampoEp>
        <CampoEp
          titulo="Bajo este caudal el variador detiene la bomba y el tanque abastece."
          texto="Caudal mínimo de parada"
          unidad="% Qb"
          onVerGuia={onVerGuia}
        >
          {inp('qminp', 'Caudal mínimo de parada')}
        </CampoEp>
        <CampoEp
          titulo="Con variador los arranques son suaves; según el motor."
          texto="Arranques por hora máximos"
          unidad="arr/h"
          onVerGuia={onVerGuia}
        >
          {inp('ciclos', 'Arranques por hora máximos')}
        </CampoEp>
        <CampoEp
          titulo="Curva del fabricante."
          texto="Eficiencia de la bomba"
          unidad="dec"
          onVerGuia={onVerGuia}
        >
          {inp('etab', 'Eficiencia de la bomba')}
        </CampoEp>
        <CampoEp
          titulo="Motor IE3 con variador."
          texto="Eficiencia del motor y del variador"
          unidad="dec"
          onVerGuia={onVerGuia}
        >
          {inp('etam', 'Eficiencia del motor y del variador')}
        </CampoEp>
        <CampoEp
          titulo="Serie comercial del motor: NEMA (placa en HP) o IEC (placa en kW). La conversión física no cambia con la serie; cambia el catálogo contra el que se elige el tamaño."
          texto="Serie comercial del motor"
          unidad=""
          onVerGuia={onVerGuia}
        >
          <select
            className="ds-si"
            value={ep.seriePot || 'nema'}
            onChange={(e) => updEP('seriePot', e.target.value)}
            aria-label="Serie comercial del motor"
            disabled={!editBombas}
          >
            <option value="nema">NEMA · placa en HP</option>
            <option value="iec">IEC · placa en kW</option>
          </select>
        </CampoEp>
        <CampoEp
          titulo="Sobre la P al freno."
          texto="Factor de seguridad"
          unidad="dec"
          onVerGuia={onVerGuia}
        >
          {inp('fs', 'Factor de seguridad potencia')}
        </CampoEp>
        <CampoEp
          titulo="Rango usual 0,6–1,5 m/s."
          texto="Velocidad de succión"
          unidad="m/s"
          onVerGuia={onVerGuia}
        >
          {inp('vsuc', 'Velocidad de succión')}
        </CampoEp>
        <CampoEp
          titulo="Rango usual 1,5–2,5 m/s."
          texto="Velocidad de impulsión"
          unidad="m/s"
          onVerGuia={onVerGuia}
        >
          {inp('vimp', 'Velocidad de impulsión')}
        </CampoEp>
        <CampoEp
          titulo="Material de la tubería del cuarto de bombas: carga los diámetros interiores, la presión admisible y las velocidades sugeridas (editables)."
          texto="Tubería del cuarto"
          unidad=""
          onVerGuia={onVerGuia}
        >
          <select
            className="ds-si"
            value={ep.mat}
            onChange={(e) => {
              // Como setMat() del HTML V24: al cambiar el material se cargan sus
              // velocidades sugeridas (editables) además del material.
              const m = EP_MATS[e.target.value];
              updEP('mat', e.target.value);
              if (m) {
                updEP('vsuc', m.vs.toFixed(2));
                updEP('vimp', m.vi.toFixed(2));
              }
            }}
            aria-label="Material de la tubería del cuarto"
            disabled={!editBombas}
          >
            {Object.values(EP_MATS).map((m) => (
              <option key={m.clave} value={m.clave}>
                {m.corto}
              </option>
            ))}
          </select>
        </CampoEp>
      </TablaCampos>
    </Card>
  );
}
