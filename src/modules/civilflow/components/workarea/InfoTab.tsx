/** Información general: guía, identificación, redes, equipos y niveles del proyecto. */
import React from 'react';
import type { useWorkAreaState } from '../useWorkAreaState.ts';
import ProjectIdCard from './infoTab/ProjectIdCard.tsx';
import ActiveNetsCard from './infoTab/ActiveNetsCard.tsx';
import ActiveEquiposCard from './infoTab/ActiveEquipmentCard.tsx';
import FloorGeneratorCard from './infoTab/FloorGeneratorCard.tsx';
import LevelsCard from './infoTab/LevelsCard.tsx';
import UsageGuideCard from './infoTab/UsageGuideCard.tsx';

const InfoTab_S2: React.CSSProperties = {
  flexShrink: 0,
  padding: '7px 14px',
  fontSize: 12,
  fontWeight: 600,
  background: 'rgba(239,68,68,0.92)',
  color: '#fff',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
};
const InfoTab_S3: React.CSSProperties = {
  background: 'rgba(255,255,255,.2)',
  border: 'none',
  borderRadius: 3,
  color: '#fff',
  cursor: 'pointer',
  fontSize: 11,
  padding: '2px 8px',
  flexShrink: 0,
};
type InfoState = Pick<
  ReturnType<typeof useWorkAreaState>,
  | 'proy'
  | 'setP'
  | 'corregirPais'
  | 'redes'
  | 'setRedes'
  | 'netColors'
  | 'setNetColors'
  | 'pisos'
  | 'setPisos'
  | 'floorEditor'
>;

interface InfoTabProps {
  state: InfoState;
}

function InfoTab({ state }: InfoTabProps) {
  const { proy, setP, redes, setRedes, netColors, setNetColors, pisos } = state;
  const {
    nSotanos,
    nPisos,
    altPiso,
    altSotano,
    nptPiso1,
    conCubierta,
    setConCubierta,
    generarPisos,
    alertMsg,
    nivelesGenerados,
    setAlertMsg,
    onIntChange,
    onIntBlur,
    onDecChange,
    onDecBlur,
    delPiso,
    addPiso,
    addSotano,
  } = state.floorEditor;

  return (
    <div
      className="fu info-gral"
      data-tour="cf-tab-info"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        flex: 1,
        minHeight: 0,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {alertMsg && (
        <div role="alert" style={InfoTab_S2}>
          ⚠ {alertMsg}
          <button
            type="button"
            aria-label="Cerrar alerta"
            onClick={() => setAlertMsg(null)}
            style={InfoTab_S3}
          >
            ✕
          </button>
        </div>
      )}
      <div className="cf-info-layout">
        <UsageGuideCard />
        <div className="cf-info-settings">
          <ProjectIdCard proy={proy} setP={setP} corregirPais={state.corregirPais} />
          <div className="cf-info-active">
            <ActiveNetsCard
              redes={redes}
              setRedes={setRedes}
              netColors={netColors}
              setNetColors={setNetColors}
            />
            <ActiveEquiposCard redes={redes} setRedes={setRedes} />
          </div>
          <FloorGeneratorCard
            nSotanos={nSotanos}
            nPisos={nPisos}
            altPiso={altPiso}
            altSotano={altSotano}
            nptPiso1={nptPiso1}
            conCubierta={conCubierta}
            setConCubierta={setConCubierta}
            onIntChange={onIntChange}
            onIntBlur={onIntBlur}
            onDecChange={onDecChange}
            onDecBlur={onDecBlur}
            setNSotanos={state.floorEditor.setNSotanos}
            setNPisos={state.floorEditor.setNPisos}
            setAltPiso={state.floorEditor.setAltPiso}
            setAltSotano={state.floorEditor.setAltSotano}
            setNptPiso1={state.floorEditor.setNptPiso1}
            generarPisos={generarPisos}
            nivelesGenerados={nivelesGenerados}
          />
          <LevelsCard
            pisos={pisos}
            delPiso={delPiso}
            addPiso={addPiso}
            addSotano={addSotano}
            setPisos={state.setPisos}
          />
        </div>
      </div>
    </div>
  );
}
export default React.memo(InfoTab);
