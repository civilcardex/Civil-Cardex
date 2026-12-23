/** Tabla 1 «Caudal y pérdidas» de la entrada del ep (Equipo de Presión), tal cual el HTML
 *  de referencia: Qac y Hf_ac del Perfil, Hf_otros del cuarto (auto con método K o digitada).
 *  Ej: marcar «calcular con los accesorios» deshabilita el campo Hf_otros (sale del motor). */
import React from 'react';
import Card from '../shared/Card.tsx';
import EditButton from '../shared/EditButton.tsx';
import { CampoEp, LazyInp, TablaCampos, type EPData } from './EPShared';
import { unS, type EpUn } from './epUnidades.ts';

interface EPInputFlowsCardProps {
  hfotros: number;
  ep: EPData;
  updEP: (field: keyof EPData, val: EPData[keyof EPData]) => void;
  unidad: EpUn;
  editCaudales: boolean;
  setEditCaudales: React.Dispatch<React.SetStateAction<boolean>>;
  /** ⓘ → abre el esquema guía resaltando el grupo recibido. */
  onVerGuia?: (grupo: string) => void;
}

export default function EPInputFlowsCard({
  hfotros,
  ep,
  updEP,
  unidad,
  editCaudales,
  setEditCaudales,
  onVerGuia,
}: EPInputFlowsCardProps) {
  return (
    <Card
      className="ep-card-col"
      iconImg="/iconos_civilflow/diseno_redes/equipos/caudales_diseno.webp"
      iconClassName="card-icon-22"
      title="1. Caudal y pérdidas"
      bodyClassName="card-b-p4"
      headerRight={
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span className="ep-dim">del Perfil de presiones</span>
          <EditButton edit={editCaudales} setEdit={setEditCaudales} />
        </div>
      }
    >
      <TablaCampos ariaLabel="Caudal y pérdidas">
        <CampoEp
          titulo="Hunter modificado sobre Σ UC totales (agua fría + caliente) de todos los montantes; no es la suma de caudales. Incluye el abastecimiento de los calentadores."
          texto={<>Caudal de diseño de agua fría</>}
          unidad="L/s"
          onVerGuia={onVerGuia}
        >
          <LazyInp
            ep={ep}
            updEP={updEP}
            disabled={!editCaudales}
            field="qac"
            ariaLabel="Caudal de diseño de agua fría"
          />
        </CampoEp>
        <CampoEp
          titulo="Descarga del equipo → montante → centro de medidores → medidor → red interna → aparato crítico."
          texto={<>Pérdidas de carga en la red de agua fría</>}
          g="g-hf"
          onVerGuia={onVerGuia}
          unidad={unS(unidad)}
        >
          <LazyInp
            unidad={unidad}
            ep={ep}
            updEP={updEP}
            disabled={!editCaudales}
            field="hfac"
            ariaLabel="Pérdidas de carga en la red de agua fría"
          />
        </CampoEp>
        <CampoEp
          titulo="Pérdidas entre el colector de succión y la descarga del equipo. Con la casilla marcada se calculan con los accesorios del esquema sugerido (método K)."
          texto={
            <>
              Pérdidas de carga en el cuarto de bombas ·{' '}
              <label style={{ fontSize: 11 }}>
                <input
                  type="checkbox"
                  checked={ep.hfauto !== 'false'}
                  onChange={(e) => updEP('hfauto', e.target.checked ? 'true' : 'false')}
                  aria-label="Calcular con los accesorios del esquema"
                  disabled={!editCaudales}
                />{' '}
                calcular con los accesorios del esquema
              </label>
            </>
          }
          g="g-hfo"
          onVerGuia={onVerGuia}
          unidad={unS(unidad)}
        >
          <LazyInp
            unidad={unidad}
            ep={
              ep.hfauto === 'false'
                ? ep
                : { ...ep, hfotros: String(Math.round(hfotros * 100) / 100) }
            }
            updEP={updEP}
            disabled={!editCaudales || ep.hfauto !== 'false'}
            field="hfotros"
            ariaLabel="Pérdidas de carga en el cuarto de bombas"
          />
        </CampoEp>
      </TablaCampos>
    </Card>
  );
}
