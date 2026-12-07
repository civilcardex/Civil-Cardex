/** TramoEditor: panel derecho de edición del elemento seleccionado en el visor (bajante, ramal, canal, área, texto...). Enruta por tipo vía variants y comparte motor+selección por contexto. Ej: seleccionar RAF1 → aquí se edita su diámetro y pendiente. */
import { type RefObject } from 'react';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoElement } from '../../../lib/PlanoEngine/PlanoState.ts';
import type { Piso } from '../../../lib/shared/projectTypes.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import {
  TramoEditorCtx,
  useTramoEditorContext,
  ROTATE_LABEL_BTN_STYLE,
  type ProbedElement,
  type TramoEditorContextValue,
} from './context.ts';
import { CanalTramoEditor } from './channelEditors.tsx';
import {
  AreaHeaderFields,
  RejillasSectorFields,
  RectFuegoFields,
  TextHeaderFields,
  RamalHeaderFields,
} from './headerFields.tsx';
import { BajanteEditorSection, RamalEditorSection } from './editorSections.tsx';
import { ContadorEditor } from './meterEditor.tsx';
import { CalentadorEditor } from './heaterEditor.tsx';
import type { PlanoBajante } from '../../../lib/PlanoEngine/PlanoState.ts';

/** Contador seleccionado en el panel: delega en ContadorEditor con el contexto compartido. */
function ContadorTramoEditor() {
  const { selElement, activeNet, handleUpdateSel } = useTramoEditorContext();
  return (
    <ContadorEditor
      selElement={selElement as PlanoBajante}
      activeNet={activeNet}
      handleUpdateSel={handleUpdateSel}
    />
  );
}

/** Calentador seleccionado en el panel: delega en CalentadorEditor con el contexto compartido. */
function CalentadorTramoEditor() {
  const { selElement, handleUpdateSel } = useTramoEditorContext();
  return (
    <CalentadorEditor selElement={selElement as PlanoBajante} handleUpdateSel={handleUpdateSel} />
  );
}

interface TramoEditorProps {
  selElement: PlanoElement | null;
  activeNet: string;
  /** Subred Rejillas de ventilación activa (áreas de sector NTC (Norma Tecnica Colombiana) 3631). */
  rejillasActive?: boolean;
  engineRef: RefObject<PlanoEngine | null>;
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
  setSelElement: React.Dispatch<React.SetStateAction<PlanoElement | null>>;
  handleUpdateSel: (field: string, value: unknown) => void;
  handleRotateLabel: () => void;
  plans?: PlanItem[];
  pisos?: Piso[];
  triggerConfirm?: (title: string, message: string, onOk: () => void, okLabel?: string) => void;
}

export default function TramoEditor(props: TramoEditorProps) {
  const ctxValue: TramoEditorContextValue = {
    engineRef: props.engineRef as React.MutableRefObject<PlanoEngine | null>,
    selElement: props.selElement,
    setSelElement: props.setSelElement,
    activeNet: props.activeNet,
    rejillasActive: props.rejillasActive,
    handleUpdateSel: props.handleUpdateSel,
    handleRotateLabel: props.handleRotateLabel,
    diamSel: props.diamSel,
    setDiamSel: props.setDiamSel,
    gasMatSel: props.gasMatSel,
    setGasMatSel: props.setGasMatSel,
    pendSel: props.pendSel,
    setPendSel: props.setPendSel,
    pendInput: props.pendInput,
    setPendInput: props.setPendInput,
    mats: props.mats,
    matLongName: props.matLongName,
    plans: props.plans,
    pisos: props.pisos,
    triggerConfirm: props.triggerConfirm,
  };

  return (
    <TramoEditorCtx.Provider value={ctxValue}>
      <TramoEditorInner />
    </TramoEditorCtx.Provider>
  );
}

function TramoEditorInner() {
  const ctx = useTramoEditorContext();
  const { engineRef, handleRotateLabel } = ctx;
  const selElement = ctx.selElement as ProbedElement | null;

  if (selElement && selElement.tipo === 'contador') return <ContadorTramoEditor />;
  if (selElement && selElement.tipo === 'calentador') return <CalentadorTramoEditor />;
  if (selElement && selElement.tipo === 'canal') return <CanalTramoEditor />;

  const isGhostSel =
    (selElement &&
      (selElement.tipo === 'bajante' || selElement.tipo === 'montante') &&
      engineRef.current?._isGhostSel) ||
    false;
  const isBajMont = selElement && (selElement.tipo === 'bajante' || selElement.tipo === 'montante');
  /* Gabinete GABn (RCI): su panel derecho SOLO lleva "Ramales asociados" (ped. usuario) —
   * nada de Datos del tramo ni Datos específicos (material/diámetro). */
  const isGab = selElement?.tipo === 'gabinete' ? true : false;
  /* Cajas CAN/CALL: por tipo Y por código (cajas viejas guardadas sin tipo 'caja_*' llegan
   * como 'bajante' — el código CAN#/CALL# es la marca estable). */
  const esCaja =
    selElement?.tipo === 'caja_san' ||
    selElement?.tipo === 'caja_ll' ||
    !!(selElement as { code?: string } | null)?.code?.match(/^(CAN|CALL)\d+$/) ||
    !!selElement?.id?.match(/^(CAN|CALL)\d+$/)
      ? true
      : false;
  const isArea = selElement && selElement.id?.startsWith('AR');
  /* Área de la red rci (ped. usuario): SOLO la sección rectángulo de fuego — sin Datos del
   * tramo ni Asociar bajante. */
  const esAreaRci = !!isArea && (selElement as { net?: string } | null)?.net === 'rci';
  const isText = selElement && selElement.id?.startsWith('T');
  // Las guías también llevan una polilínea `pts` (reutilizada para la detección de clics, como un ramal)
  // pero no tienen `tipo` ni están en engine.ramales — sin esta exclusión, al seleccionar una guía
  // caía en el fallback de `selElement.pts` de abajo y renderizaba el editor completo de ramal
  // (material/diámetro/pendiente) más el panel Aparatos (PdfViewer.tsx), nada de lo cual aplica a una guía.
  const isGuide = !!selElement?.id?.startsWith('GL');
  const isRamal =
    selElement &&
    !isGuide &&
    (selElement.tipo === 'ramal' || selElement.tipo === 'tributario' || selElement.pts);

  return (
    <form onSubmit={(e) => e.preventDefault()}>
      {/* Montantes, bajantes, gabinetes y CAJAS AN/ALL sin "Datos del tramo" (ped. usuario).
          Área rci: tampoco — su panel es solo la sección Rectángulo de fuego. */}
      {!isBajMont && !esCaja && !isGab && !esAreaRci && (
        <div style={{ padding: '10px 12px 8px', borderBottom: '1px solid #3a494a' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 6,
            }}
          >
            <div
              style={{
                fontFamily: "'Geist',monospace",
                fontSize: 12,
                color: '#9BA8AA',
                textTransform: 'uppercase',
                letterSpacing: 1,
              }}
            >
              {isGhostSel
                ? 'Datos del bajante fantasma'
                : isArea
                  ? 'Datos del área'
                  : isGuide
                    ? 'Línea guía'
                    : 'Datos del tramo'}
            </div>
            {selElement && (selElement.pts || selElement.id?.startsWith('T')) && (
              <button
                type="button"
                onClick={handleRotateLabel}
                title="Rotar etiqueta (0°/45°/90°/-90°/-45°)"
                style={ROTATE_LABEL_BTN_STYLE}
              >
                <span style={{ fontSize: 12, lineHeight: 1 }}>↻</span>
                <span>{selElement.labelAngle || selElement.textAngle || 0}°</span>
              </button>
            )}
          </div>
          {selElement ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {isRamal && <RamalHeaderFields />}
              {isText && <TextHeaderFields />}
              {isArea && <AreaHeaderFields />}
              {isArea && ctx.rejillasActive && <RejillasSectorFields />}
              {selElement.pts && (
                <div style={{ fontSize: 12, color: '#8AB4D6', fontFamily: "'Geist',monospace" }}>
                  L={selElement.totalL}m · {selElement.pts.length} pts
                  {selElement.tipo ? ` · ${selElement.tipo}` : ''}
                </div>
              )}
            </div>
          ) : (
            <div
              style={{
                fontSize: 12,
                color: '#8AB4D6',
                fontFamily: "'Geist',monospace",
                padding: '4px 0',
              }}
            >
              Selecciona un elemento en el plano
            </div>
          )}
        </div>
      )}

      {/* Área rci: SOLO la sección rectángulo de fuego (ped. usuario). */}
      {esAreaRci && <RectFuegoFields />}
      {selElement && !isArea && isBajMont && !isGab && !esCaja && <BajanteEditorSection />}
      {selElement &&
        !isArea &&
        !isBajMont &&
        !isGab &&
        !esCaja &&
        !isGuide &&
        selElement.tipo !== 'caja_san' &&
        selElement.tipo !== 'caja_ll' && <RamalEditorSection />}
    </form>
  );
}
