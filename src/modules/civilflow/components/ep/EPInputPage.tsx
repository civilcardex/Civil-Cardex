/** Página 1 del diseño de ep (Equipo de Presión): entrada de datos (acometida, aparatos,
 *  presiones mínimas) que alimenta el cálculo del sistema. Ej: marcar «tanque hidroneumático»
 *  -> el dimensionamiento de bom (Bomba) cambia de doctrina.
 *  Orquesta estado y reparte props: barra y tarjetas por bloque viven en EPInputToolbar y
 *  EPInput*Card.tsx; los modales de referencia, en EPInputModals.tsx. */
import React, { useEffect, useState } from 'react';
import type { EPData } from './EPShared';
import { dec } from '../../utils/parseDecimal.ts';
import { EP_APARATOS, apLim } from './epAparatos.ts';
import { type EpUn } from './epUnidades.ts';
import EPInputToolbar from './EPInputToolbar.tsx';
import EPInputFlowsCard from './EPInputFlowsCard.tsx';
import EPInputLossesCard from './EPInputLossesCard.tsx';
import EPInputPressuresCard from './EPInputPressuresCard.tsx';
import EPInputPumpsCard from './EPInputPumpsCard.tsx';
import EPInputModals from './EPInputModals.tsx';

interface EPInputPageProps {
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  /** Unidad de presentación activa (m.c.a./bar/psi/kPa) y su setter (persistido arriba). */
  unidad: EpUn;
  setUnidad: (u: EpUn) => void;
}

function EPInputPage({ ep, updEP, unidad, setUnidad }: EPInputPageProps) {
  const qac = dec(ep.qac),
    qasc = dec(ep.qasc);
  const nt = dec(ep.nt) || 1,
    nr = dec(ep.nr);
  const isRed = ep.modo === 'red';

  const ntot = nt + nr;
  const Qd = Math.max(qac, qasc);
  const Qb = nt > 0 ? Qd / nt : Qd;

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
  /* Importación del Perfil de presiones (F1.5): revisión todo-o-nada + marcas de origen. */
  const [impAbierto, setImpAbierto] = useState(false);
  /* Modales de referencia y guía flotante (ped. 2026-11-20): Aparatos carga el confort en
   *  Pmin; Simbología filtra por montaje; Cisterna solo en modo cis; la Guía es toggle. */
  const [apaAbierto, setApaAbierto] = useState(false);
  const [simAbierto, setSimAbierto] = useState(false);
  const [cisAbierto, setCisAbierto] = useState(false);
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const [focoGuia, setFocoGuia] = useState<string | null>(null);
  const pickAparato = (i: number): void => {
    updEP('apsel', String(i));
    const lim = apLim(i);
    if (lim) updEP('pmin', String(lim.confort));
  };
  const cargarPerfil = (doc: { ts: number; datos: Record<string, number | string> }): void => {
    const d = doc.datos;
    const set = (k: keyof EPData, v: number | string): void => {
      updEP(k, typeof v === 'number' ? String(Math.round(Number(v) * 1000) / 1000) : String(v));
    };
    if (d.qac != null) set('qac', d.qac);
    if (d.hfac != null) set('hfac', d.hfac);
    if (d.pmin != null) set('pmin', d.pmin);
    if (d.pmax != null) set('pmax', d.pmax);
    if (d.zbomba != null) set('zbomba', d.zbomba);
    if (d.ztop != null) set('ztop', d.ztop);
    if (d.poffmax != null) set('poffmax', d.poffmax);
    if (d.apcrit) {
      set('apcrit', String(d.apcrit));
      const i = EP_APARATOS.findIndex((a) => a.nombre === String(d.apcrit));
      set('apsel', String(i));
    }
  };
  const [editPerdidas, setEditPerdidas] = useState(false);
  const [editBombas, setEditBombas] = useState(false);

  return (
    <div className="flex-col-6 flex-1 min-h-0">
      <EPInputToolbar
        isRed={isRed}
        updEP={updEP}
        unidad={unidad}
        setUnidad={setUnidad}
        onGuia={() => setGuiaAbierta(!guiaAbierta)}
        onAparatos={() => setApaAbierto(true)}
        onSimbologia={() => setSimAbierto(true)}
        onCisterna={() => setCisAbierto(true)}
      />

      {/* Flujo de lectura: 1 arriba-izq, 2 debajo, 3 arriba-der, 4 debajo-der. */}
      <div className="ep-grid-2">
        <div className="flex-col-8">
          <EPInputFlowsCard
            ep={ep}
            updEP={updEP}
            unidad={unidad}
            editCaudales={editCaudales}
            setEditCaudales={setEditCaudales}
          />
          <EPInputLossesCard
            ep={ep}
            updEP={updEP}
            unidad={unidad}
            editPerdidas={editPerdidas}
            setEditPerdidas={setEditPerdidas}
          />
        </div>
        <div className="flex-col-8">
          <EPInputPressuresCard
            ep={ep}
            updEP={updEP}
            unidad={unidad}
            isRed={isRed}
            editPresiones={editPresiones}
            setEditPresiones={setEditPresiones}
            onImportar={() => setImpAbierto(true)}
          />
          <EPInputPumpsCard
            ep={ep}
            updEP={updEP}
            unidad={unidad}
            editBombas={editBombas}
            setEditBombas={setEditBombas}
            ntot={ntot}
            nt={nt}
            nr={nr}
            Qb={Qb}
          />
        </div>
      </div>
      <EPInputModals
        ep={ep}
        updEP={updEP}
        isRed={isRed}
        impAbierto={impAbierto}
        apaAbierto={apaAbierto}
        simAbierto={simAbierto}
        cisAbierto={cisAbierto}
        guiaAbierta={guiaAbierta}
        focoGuia={focoGuia}
        setFocoGuia={setFocoGuia}
        cargarPerfil={cargarPerfil}
        pickAparato={pickAparato}
        onCerrarImp={() => setImpAbierto(false)}
        onCerrarApa={() => setApaAbierto(false)}
        onCerrarSim={() => setSimAbierto(false)}
        onCerrarCis={() => setCisAbierto(false)}
        onCerrarGuia={() => setGuiaAbierta(false)}
      />
    </div>
  );
}
export default React.memo(EPInputPage);
