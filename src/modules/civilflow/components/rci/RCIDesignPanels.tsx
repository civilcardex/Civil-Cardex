/** Contenido de la pestaña activa del shell de RCIDesign (extraído tal cual): el área
 *  desplazable con el panel de cada pestaña principal — cada página maneja sus
 *  sub-pestañas verticales. Sin estado propio: el shell pasa el ctx RCI ya calculado.
 *  Ej: con tab 'hidraulica' monta <RciHidraulica ctx planId tip red grisRed />. */
import type { RefObject } from 'react';
import type { RciCtx, TabRci } from './RCIUI.tsx';
import type { Red, TipCalc } from '../../lib/rci/types.ts';
import RciInputs from './RCIInputs.tsx';
import { RciTipologias } from './RCITypologies.tsx';
import { RciHidraulica } from './RCIHydraulics.tsx';
import RciGabinetes from './RCICabinets.tsx';
import RciPerfil from './RCIProfile.tsx';
import { RciBombaTanque } from './RCIPumpTank.tsx';
import { RciSismo } from './RCISeismic.tsx';
import { RciVerificaciones } from './RCIChecks.tsx';
import AccesoriosDiamPage from '../FittingsDiamPage.tsx';

/** Área de contenido de la pestaña activa (el scroll lo reinicia el shell vía seccionRef). */
export function RciDesignPanels({
  tab,
  ctx,
  planCalculo,
  tipActivo,
  redActiva,
  grisRed,
  seccionRef,
}: {
  tab: TabRci;
  ctx: RciCtx;
  /** Clave de la red que se calcula (tipología activa o piso del visor). */
  planCalculo: string | null;
  tipActivo: TipCalc | null;
  redActiva: Red | undefined;
  grisRed: Red | undefined;
  seccionRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={seccionRef}
      data-rci-tab-content
      className="cf-network-sheet"
      style={{ paddingRight: 2 }}
    >
      {tab === 'entradas' ? <RciInputs ctx={ctx} /> : null}
      {tab === 'tipologias' ? <RciTipologias ctx={ctx} /> : null}
      {tab === 'hidraulica' ? (
        <RciHidraulica
          ctx={ctx}
          planId={planCalculo || null}
          tip={tipActivo}
          red={redActiva}
          grisRed={grisRed}
        />
      ) : null}
      {tab === 'gabinetes' ? <RciGabinetes ctx={ctx} /> : null}
      {tab === 'perfil' ? <RciPerfil ctx={ctx} /> : null}
      {tab === 'bomba' ? <RciBombaTanque ctx={ctx} /> : null}
      {tab === 'sismo' ? <RciSismo ctx={ctx} /> : null}
      {tab === 'accesorios' ? <AccesoriosDiamPage net="rci" /> : null}
      {tab === 'verificaciones' ? <RciVerificaciones ctx={ctx} /> : null}
    </div>
  );
}
