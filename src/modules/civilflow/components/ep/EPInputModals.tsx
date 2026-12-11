/** Modales de referencia de la entrada del ep (Equipo de Presión): importar el Perfil de
 *  presiones, elegir aparato, ver simbología, datos de cisterna y la guía flotante de cotas.
 *  Ej: con «Cisterna» abierto en modo red no se pinta nada (solo aplica a succión cisterna). */
import React from 'react';
import type { EPData } from './EPShared';
import { EP_APARATOS } from './epAparatos.ts';
import { EpProfileImportModal } from './EpProfileImportModal.tsx';
import { EpAparatosModal, EpSimbologiaModal, EpCisternaModal } from './epModals.tsx';
import { EpGuiaModal } from './EpGuidePanel.tsx';
import { calcEpc } from './epAdapter.ts';

interface EPInputModalsProps {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  isRed: boolean;
  impAbierto: boolean;
  apaAbierto: boolean;
  simAbierto: boolean;
  cisAbierto: boolean;
  guiaAbierta: boolean;
  focoGuia: string | null;
  setFocoGuia: React.Dispatch<React.SetStateAction<string | null>>;
  cargarPerfil: (doc: { ts: number; datos: Record<string, number | string> }) => void;
  pickAparato: (i: number) => void;
  onCerrarImp: () => void;
  onCerrarApa: () => void;
  onCerrarSim: () => void;
  onCerrarCis: () => void;
  onCerrarGuia: () => void;
}

export default function EPInputModals({
  ep,
  updEP,
  isRed,
  impAbierto,
  apaAbierto,
  simAbierto,
  cisAbierto,
  guiaAbierta,
  focoGuia,
  setFocoGuia,
  cargarPerfil,
  pickAparato,
  onCerrarImp,
  onCerrarApa,
  onCerrarSim,
  onCerrarCis,
  onCerrarGuia,
}: EPInputModalsProps) {
  return (
    <>
      {impAbierto ? (
        <EpProfileImportModal
          ep={ep as unknown as Record<string, string>}
          mrgDif={{ margen: ep.margen || '2', dif: ep.dif || '5' }}
          cargar={cargarPerfil}
          onIgnorar={() => undefined}
          cerrar={onCerrarImp}
        />
      ) : null}
      {apaAbierto ? (
        <EpAparatosModal
          apIdx={parseInt(ep.apsel, 10) || 0}
          onPick={pickAparato}
          cerrar={onCerrarApa}
        />
      ) : null}
      {simAbierto ? (
        <EpSimbologiaModal modo={isRed ? 'red' : 'cisterna'} cerrar={onCerrarSim} />
      ) : null}
      {!isRed && cisAbierto ? (
        <EpCisternaModal
          calc={calcEpc(ep)}
          ep={ep}
          updEP={updEP as unknown as (field: string, val: string) => void}
          cerrar={onCerrarCis}
        />
      ) : null}
      {guiaAbierta ? (
        <EpGuiaModal
          calc={calcEpc(ep)}
          apcrit={EP_APARATOS[parseInt(ep.apsel, 10)]?.nombre || ''}
          modo={isRed ? 'red' : 'cisterna'}
          foco={focoGuia}
          setFoco={setFocoGuia}
          cerrar={onCerrarGuia}
        />
      ) : null}
    </>
  );
}
