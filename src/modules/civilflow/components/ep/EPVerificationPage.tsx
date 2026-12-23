import EPInputPumpsCard from './EPInputPumpsCard';
import EPControlPanel, { EPSetpointPanel } from './EPControlPanel';
import EPChecksPanel from './EPChecksPanel.tsx';
import React, { useMemo } from 'react';
import { type EPData } from './EPShared';
import EPParamsPanel, { EPDiametersBlock, EPPowerPanel } from './EPParamsPanel.tsx';
import { calcEpc } from './epAdapter.ts';
import { svgMontaje } from './epSvgMontaje.ts';
import { type EpUn } from './epUnidades.ts';

interface EPVerificationPageProps {
  /** params = hidráulica y potencia · control = control y tanque · diametros = diámetros
   *  y montaje · checks = verificaciones · cisterna = almacenamiento (solo modo cisterna). */
  section: 'params' | 'control' | 'diametros' | 'checks' | 'cisterna';
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  /** Unidad de presentación (m.c.a./bar/psi/kPa) que viaja a los paneles. */
  unidad: EpUn;
  /** «Ir al dato» de una incidencia: navega a la página/campo que la originó (H). */
  onGo?: (go: string) => void;
}

export default function EPVerificationPage({
  section,
  ep,
  updEP,
  unidad,
  onGo,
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
  if (section === 'checks') return <EPChecksPanel calc={calc} onGo={onGo} />;
  if (section === 'cisterna') {
    const cis = calc.cis;
    return (
      <div aria-label="Resumen de la cisterna" style={{ fontSize: 12, lineHeight: 1.6 }}>
        <b>Cisterna: resumen (usos y geometría en «Usos y geometría» de Datos)</b>
        <ul style={{ margin: '6px 0 0', paddingLeft: 16 }}>
          <li>
            Consumo diario: <b>{Math.round(calc.cdia)} L/d</b> · autonomía {calc.diasauto} día(s)
          </li>
          {cis ? (
            <>
              <li>
                Dimensiones: {cis.nC} × {cis.lC.toFixed(2)} × {cis.bC.toFixed(2)} m · altura total{' '}
                {cis.hTot.toFixed(2)} m
              </li>
              <li>
                Volumen construido: <b>{cis.vgeo.toFixed(1)} m³</b> · útil {cis.vuR.toFixed(1)} m³
              </li>
              <li>
                Reposición: requiere {cis.qrep.toFixed(2)} L/s · acometida{' '}
                {cis.repOk == null ? 'sin verificar' : cis.repOk ? '✓ cumple' : '✗ no cumple'}
              </li>
              <li>Sumergencia de la toma: {cis.subS.toFixed(2)} m (ANSI/HI 9.8)</li>
            </>
          ) : (
            <li>Sin geometría: faltan datos de usos o autonomía.</li>
          )}
        </ul>
      </div>
    );
  }
  if (section === 'diametros')
    return (
      <div className="ep-grid-2">
        <EPDiametersBlock calc={calc} />
        <div
          className="ep-grid-2"
          style={{ gridTemplateColumns: '1fr', display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <div aria-label="Pérdidas del cuarto de bombas" style={{ fontSize: 12, lineHeight: 1.5 }}>
            <b>Pérdidas del cuarto (método K, camino activo por bomba)</b>
            <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
              {calc.HC.p.map(([nombre, v]) => (
                <li key={nombre}>
                  {nombre}: <b>{v.toFixed(2)} m</b>
                </li>
              ))}
            </ul>
            <div style={{ marginTop: 4 }}>
              Total: <b>{calc.hfotros.toFixed(2)} m</b> · Succión (NPSH):{' '}
              <b>{calc.hfsc.toFixed(2)} m</b>
            </div>
          </div>
          <div aria-label="Montaje del cuarto de bombas" style={{ width: '100%', maxWidth: 640 }}>
            <b style={{ fontSize: 12 }}>Montaje (esquemático, no a escala)</b>
            <div dangerouslySetInnerHTML={{ __html: svgMontaje(calc) }} />
          </div>
        </div>
      </div>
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
  const resumen = (
    <div
      aria-label="Resumen del diseño"
      style={{
        gridColumn: '1 / -1',
        fontSize: 12,
        background: 'var(--bg2)',
        border: '1px solid var(--bor)',
        borderRadius: 6,
        padding: '6px 10px',
        display: 'flex',
        gap: 12,
        flexWrap: 'wrap',
      }}
    >
      <span>
        <b>Qd</b> {calc.qd.toFixed(2)} L/s
      </span>
      <span>
        <b>Qb</b> {calc.qb.toFixed(2)} L/s
      </span>
      <span>
        <b>HMT</b> {calc.hmt.toFixed(2)} m
      </span>
      <span>
        <b>Motor</b>{' '}
        {calc.potSerie === 'iec'
          ? `${calc.potComKw.toFixed(2)} kW (IEC)`
          : `${calc.potComHp.toFixed(2)} HP (NEMA)`}
      </span>
      <span>
        <b>Bombas</b> {calc.nt} + {calc.nr}
      </span>
      {calc.predimensionamiento ? (
        <span className="ep-dim" style={{ fontWeight: 700 }}>
          PREDIMENSIONAMIENTO · operación pendiente de verificar
        </span>
      ) : null}
    </div>
  );
  return (
    <div className="ep-grid-3">
      {resumen}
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
