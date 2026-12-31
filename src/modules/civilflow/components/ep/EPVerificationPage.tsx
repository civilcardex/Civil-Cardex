import EPInputPumpsCard from './EPInputPumpsCard';
import EPControlPanel, { EPSetpointPanel } from './EPControlPanel';
import React, { useMemo } from 'react';
import { type EPData } from './EPShared';
import EPParamsPanel, { EPPowerPanel } from './EPParamsPanel.tsx';
import { calcEpc } from './epAdapter.ts';
import { type EpUn } from './epUnidades.ts';

interface EPVerificationPageProps {
  section: 'params' | 'control';
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  /** Unidad de presentación (m.c.a./bar/psi/kPa) que viaja a los paneles. */
  unidad: EpUn;
}

export default function EPVerificationPage({
  section,
  ep,
  updEP,
  unidad,
}: EPVerificationPageProps) {
  // Cadena de cálculo completa (caudales, HMT, potencias, setpoints, diámetros) — alimenta
  // ambos paneles, por eso se memoiza aquí y viaja por props (antes vivía inline con memos sueltos).
  /* Motor (ped. 2026-11-19): control con variador real (setpoint/banda/β Boyle),
   *  Hf del cuarto método K, NPSH de red, aparato crítico con tabla de 3 niveles y
   *  materia con presión admisible + PSV. La unidad de trabajo convierte en la UI. */
  const calc = useMemo(() => calcEpc(ep), [ep]);

  const [editBombas, setEditBombas] = React.useState(false);
  const [editPComercial, setEditPComercial] = React.useState(false);
  const potencia = (
    <EPPowerPanel
      calc={calc}
      updEP={updEP}
      editPComercial={editPComercial}
      setEditPComercial={setEditPComercial}
    />
  );
  if (section === 'control')
    // Red: tabla y dibujo lado a lado (secciones distintas). Cisterna: las dos tablas lado a
    // lado (Bombas y potencia. Control) y el dibujo debajo de las dos.
    return calc.isRed ? (
      <div className="ep-grid-2">
        <EPControlPanel calc={calc} unidad={unidad} />
        <EPSetpointPanel calc={calc} unidad={unidad} />
      </div>
    ) : (
      <div className="flex-col-8">
        <div className="ep-grid-2">
          {potencia}
          <EPControlPanel calc={calc} unidad={unidad} />
        </div>
        <EPSetpointPanel calc={calc} unidad={unidad} />
      </div>
    );

  // Una fila de 3 columnas: bloque de bombas (solo cisterna), parámetros y altura, potencia.
  return (
    <div className="ep-grid-3">
      {!calc.isRed && (
        <EPInputPumpsCard
          ep={ep}
          updEP={updEP}
          unidad={unidad}
          editBombas={editBombas}
          setEditBombas={setEditBombas}
        />
      )}
      <EPParamsPanel calc={calc} unidad={unidad} />
      {calc.isRed && potencia}
    </div>
  );
}
