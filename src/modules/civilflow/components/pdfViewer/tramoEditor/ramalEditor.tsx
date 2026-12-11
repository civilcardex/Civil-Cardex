/** Editor en panel derecho del ramal seleccionado: material (catálogo de SU red), diámetro (bloquea el 4" de inodoro si el ramal no lo sirve), pendiente y descargas simultáneas. Ej: RAF1 san → PVC, 2", 2 %. Las secciones por bloque viven en ramalFields.tsx; este componente conserva el estado (círculos guía) y los valores derivados. */
import { MATS_DEFAULT, diamListPorMaterial } from '../../../constants';
import { VENTILACION } from '../../../pages/catalog/catalogData.ts';
import { useCaudalLl } from './useFlowLl';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoElement, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';
import { CaudalField } from './flowField.tsx';
import { useEffect, useState } from 'react';
import {
  circulosVisiblesDe,
  ramalConRociadores,
  ramalesDelMismoRociador,
} from '../../../lib/PlanoEngine/RCIAutoDraw.ts';
import {
  BotonCirculosGuia,
  BotonRamalFinalDerivacion,
  RamalAlturaDescargas,
  RamalDiametroField,
  RamalMaterialField,
  RamalPendienteField,
} from './ramalFields.tsx';

/** Editor del ramal seleccionado: material, diámetro, pendiente, desnivel vertical y número
 *  de descargas en simultáneo. */
export function RamalEditor({
  selElement,
  activeNet,
  engineRef,
  setSelElement,
  isSelActiveNet,
  diamSel,
  gasMatSel,
  pendSel,
  pendInput,
  mats,
  matLongName,
  setDiamSel,
  setGasMatSel,
  setPendSel,
  setPendInput,
}: {
  selElement: PlanoRamal | null;
  activeNet: string;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  setSelElement: React.Dispatch<React.SetStateAction<PlanoElement | null>>;
  isSelActiveNet: boolean | null;
  diamSel: Record<string, string>;
  gasMatSel: Record<string, string>;
  pendSel: Record<string, number>;
  pendInput: string;
  mats: Record<string, Array<{ val: string }>> | null;
  matLongName: (short: string) => string;
  setDiamSel: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setGasMatSel: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  setPendSel: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  setPendInput: React.Dispatch<React.SetStateAction<string>>;
}) {
  const isGas = activeNet === 'gas';
  const isVen = activeNet === 'vent';
  // Ramal VIVO del motor para el botón de círculos: su flag circulosOcultos es el estado
  // mostrado (el snapshot selElement puede quedar rancio tras alternar).
  const ramalVivo = selElement
    ? engineRef.current?.ramales.find((x) => x.id === selElement.id)
    : undefined;
  const [circulosS, setCirculosS] = useState(() => circulosVisiblesDe(ramalVivo));
  useEffect(() => {
    setCirculosS(
      circulosVisiblesDe(engineRef.current?.ramales.find((x) => x.id === selElement?.id) ?? null),
    );
  }, [engineRef, selElement?.id]);
  // El ramal seleccionado puede pertenecer legítimamente a una red distinta de la activa en la barra
  // (p. ej. sigue seleccionado tras cambiar de pestaña de red) — su material debe tomarse siempre
  // del catálogo de SU propia red, no de la red que la barra esté mostrando en ese momento.
  const matNet = selElement?.net || activeNet;
  // rci SIEMPRE canónico (claves PIPES): mats persistidos viejos traían A.C./RDE y desincronizaban
  // el panel respecto del desplegable de diseño (ped. usuario: mismas opciones en ambos).
  const matList = matNet === 'rci' ? MATS_DEFAULT.rci : mats?.[matNet] || [];
  const matShort = matList[0]?.val || '—';
  const matName = matLongName(matShort);
  let diamList: Array<{ n: string }> = [];
  if (isVen) {
    diamList = VENTILACION[0]?.rows.map((r) => ({ n: r.dn })) || [];
  } else {
    diamList = diamListPorMaterial(matShort) || [];
  }
  let currentDiam: string = '',
    currentMat: string = '';
  if (isGas) {
    // Gas tiene varias opciones reales de material — no debe asumir silenciosamente GAS[0]; el usuario
    // elige explícitamente, igual que en cualquier otra red con varios materiales.
    currentMat = (isSelActiveNet && selElement?.material) || gasMatSel[activeNet] || '';
    currentDiam =
      isSelActiveNet && selElement ? selElement.diametro || '' : diamSel[activeNet] || '';
  } else {
    // Un ramal seleccionado SIN diámetro debe mostrar "Sin diámetro", no el default de la
    // red (diamSel) — asignar el diámetro a un ramal hacía que el SIGUIENTE ramal sin
    // diámetro que se seleccionaba apareciera con el mismo valor (default de la red).
    currentDiam =
      isSelActiveNet && selElement ? selElement.diametro || '' : diamSel[activeNet] || '';
  }
  const showPend = activeNet === 'san' || activeNet === 'll';
  const showDeltaZ = activeNet === 'af' || activeNet === 'ac' || activeNet === 'gas';
  const showDescargas = activeNet === 'af' || activeNet === 'ac' || activeNet === 'san';
  const showCaudal = activeNet === 'll';
  // Caudal calculado (mismo qMap que Diseño de red lluvias) — el ramal ll lo muestra en el panel.
  const caudalLl = useCaudalLl(selElement, activeNet, engineRef.current?._loadedPlanId);

  // Ítems 5+6: la propagación aguas abajo la hacen updateSelected/updateElementById vía
  // recomputeDownstreamDiameters — un solo snapshot por cambio, sin llamadas extra aquí.
  return (
    <div style={{ padding: '10px 12px 8px', borderBottom: '1px solid #3a494a' }}>
      <div
        style={{
          fontFamily: "'Geist',monospace",
          fontSize: 12,
          color: '#9BA8AA',
          marginBottom: 6,
          textTransform: 'uppercase',
          letterSpacing: 1,
        }}
      >
        Datos específicos
      </div>
      {/* Solo si ESTE ramal tiene al menos un rociador (ped. usuario 2026-11-27); el vivo del
       *  motor manda por si el rociador se acaba de asignar. */}
      {matNet === 'rci' && ramalConRociadores(ramalVivo) ? (
        <BotonCirculosGuia
          circulosS={circulosS}
          onClick={() => {
            const eng = engineRef.current;
            if (!eng || !ramalVivo) return;
            const proximo = circulosVisiblesDe(ramalVivo);
            // El círculo puede dibujarse desde otra copia del mismo ramal (duplicados legacy)
            // o desde un ramal conectado que comparte el rociador: se alternan TODOS.
            for (const o of ramalesDelMismoRociador(eng, ramalVivo)) o.circulosOcultos = proximo;
            // updateElementById = render + autoguardado (NO apila entrada de deshacer: el
            // toggle es un flag visual y los hermanos comparten el autosave global).
            eng.updateElementById(ramalVivo.id, { circulosOcultos: proximo });
            setCirculosS(!proximo);
          }}
        />
      ) : null}
      {/* Ramal FINAL DE DERIVACIÓN (solo rci): ver BotonRamalFinalDerivacion en ramalFields. */}
      <BotonRamalFinalDerivacion
        matNet={matNet}
        selElement={selElement}
        engineRef={engineRef}
        setSelElement={setSelElement}
      />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <RamalMaterialField
          isGas={isGas}
          currentMat={currentMat}
          activeNet={activeNet}
          matNet={matNet}
          matList={matList}
          matShort={matShort}
          matName={matName}
          matLongName={matLongName}
          isSelActiveNet={isSelActiveNet}
          selElement={selElement}
          engineRef={engineRef}
          setGasMatSel={setGasMatSel}
          setDiamSel={setDiamSel}
          setSelElement={setSelElement}
        />
        <div style={{ display: 'grid', gridTemplateColumns: showPend ? '1fr 1fr' : '1fr', gap: 6 }}>
          <RamalDiametroField
            isGas={isGas}
            currentDiam={currentDiam}
            currentMat={currentMat}
            diamList={diamList}
            activeNet={activeNet}
            selElement={selElement}
            engineRef={engineRef}
            setDiamSel={setDiamSel}
            setSelElement={setSelElement}
          />
          {showPend ? (
            <RamalPendienteField
              pendInput={pendInput}
              setPendInput={setPendInput}
              pendSel={pendSel}
              isSelActiveNet={isSelActiveNet}
              activeNet={activeNet}
              selElement={selElement}
              engineRef={engineRef}
              setPendSel={setPendSel}
              setSelElement={setSelElement}
            />
          ) : null}
        </div>
        {/* Misma media columna que Diámetro/Pendiente (grid 2 col con un solo hijo). */}
        {showCaudal && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <CaudalField selElement={selElement} value={caudalLl} />
          </div>
        )}
        <RamalAlturaDescargas
          showDeltaZ={showDeltaZ}
          showDescargas={showDescargas}
          selElement={selElement}
          engineRef={engineRef}
          setSelElement={setSelElement}
        />
      </div>
    </div>
  );
}
