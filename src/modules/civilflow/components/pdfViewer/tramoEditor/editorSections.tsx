// Secciones de editor: bajante (con panel de bomba) y ramal. Extraídas verbatim de variants.
import ExtremeAccessoryEditor from '../ExtremeAccessoryEditor.tsx';
import type { PlanoBajante, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';
import { bombaEnIdDe } from '../../../lib/PlanoEngine/nodeTypes.ts';
import {
  asociarBomba,
  quitarBomba,
  bombsImmediateLowerFloor,
} from '../../../utils/pumpAssociation';
import { useTramoEditorContext, CHECK_ROW_STYLE, type ProbedElement } from './context.ts';
import { BajanteEditor } from './bajanteEditor';
import { RamalEditor } from './ramalEditor';
import { RamalAssociationFields } from './RamalAssociationFields.tsx';

// ponytail: la fuente mono del panel repetida en 7 estilos — una constante para que un cambio
// de tipografía no tenga que tocar 7 sitios.
const MONO_FONT = "'Geist',monospace";

/** Sección del panel derecho para bajante/montante: datos específicos + editor de extremos; en san (Sanitaria)/ll (Lluvias) añade la sección de bomba asociada al bajante.
 * Ej: bajante san muestra "Asociar bomba del piso inferior"; un montante no. */
export function BajanteEditorSection() {
  const ctx = useTramoEditorContext();
  const { engineRef, activeNet } = ctx;
  const selElement = ctx.selElement as ProbedElement | null;
  const lvl = engineRef.current?.nivelActual?.label ?? '';

  const isGhostSel =
    (selElement &&
      (selElement.tipo === 'bajante' || selElement.tipo === 'montante') &&
      engineRef.current?._isGhostSel) ||
    false;

  const esBajSanLl =
    (selElement as PlanoBajante | null)?.tipo === 'bajante' &&
    ['san', 'll'].includes(activeNet) &&
    !isGhostSel;

  return (
    <>
      <BajanteEditor
        selElement={selElement as PlanoBajante}
        activeNet={activeNet}
        engineRef={engineRef}
        setSelElement={ctx.setSelElement}
        handleUpdateSel={ctx.handleUpdateSel}
        isGhostSel={isGhostSel}
        lvl={lvl}
      />
      {esBajSanLl && (
        <AsociarBombaPanel
          selElement={selElement as PlanoBajante}
          engineRef={engineRef}
          setSelElement={ctx.setSelElement}
          plans={ctx.plans || []}
          triggerConfirm={ctx.triggerConfirm}
        />
      )}
    </>
  );
}

/** Panel derecho — "Asociar bomba del piso inferior": mismos checkboxes que el menú contextual (solo bombas del piso INMEDIATAMENTE inferior);
 * al marcar, el bajante recibe las MISMAS UD (Unidades de Desague) de la bomba (herencia hacia arriba vía `bombaEnId` + libro ucAplicado).
 * Ej: bomba de 2 UD debajo -> el bajante de arriba hereda esas 2 UD. */
function AsociarBombaPanel({
  selElement,
  engineRef,
  setSelElement,
  plans,
  triggerConfirm,
}: {
  selElement: PlanoBajante;
  engineRef: React.MutableRefObject<
    import('../../../lib/PlanoEngine/PlanoEngine.ts').default | null
  >;
  setSelElement: (el: PlanoBajante) => void;
  plans: { id: string | number; nivel: number | null; status?: string }[];
  triggerConfirm?: (title: string, message: string, onOk: () => void, okLabel?: string) => void;
}) {
  const currentPlanId = String(engineRef.current?._loadedPlanId ?? '');
  const bombas = bombsImmediateLowerFloor(plans as never, currentPlanId);
  return (
    <div style={{ padding: '10px 12px 8px', borderBottom: '1px solid #3a494a' }}>
      <div
        style={{
          fontSize: 12,
          color: '#9BA8AA',
          fontFamily: MONO_FONT,
          marginBottom: 4,
          textTransform: 'uppercase',
          letterSpacing: 0.5,
        }}
      >
        Asociar bomba del piso inferior
      </div>
      {bombas.length === 0 && (
        <div style={{ fontSize: 12, color: '#8AB4D6', fontFamily: MONO_FONT }}>
          Sin bombas en el piso inmediatamente inferior
        </div>
      )}
      {bombas.map((row) => {
        const checked = bombaEnIdDe(selElement) === `${row.planId}|${row.id}`;
        return (
          <label key={row.planId + '|' + row.id} style={CHECK_ROW_STYLE}>
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) => {
                const eng = engineRef.current;
                if (!eng) return;
                // Capturar el booleano YA (checkbox controlado: el modal re-renderiza y
                // resetea el DOM antes de que Aceptar ejecute el commit).
                const checked = e.target.checked;
                const commit = () => {
                  if (checked) asociarBomba(eng, selElement, currentPlanId, row, plans as never);
                  else quitarBomba(eng, selElement, currentPlanId, plans as never);
                  setSelElement({
                    ...selElement,
                    bombaEnId: checked ? `${row.planId}|${row.id}` : null,
                  } as PlanoBajante);
                };
                // Mismo aviso que la asociación entre pisos (ids correctos): al marcar con la
                // bomba desalineada se creará un ramal de desvío en el piso de la bomba.
                const aligned =
                  Math.abs((selElement.x ?? 0) - row.x) < 0.5 &&
                  Math.abs((selElement.y ?? 0) - row.y) < 0.5;
                if (aligned || !checked) {
                  commit();
                  return;
                }
                triggerConfirm?.(
                  'Crear fantasma de asociación',
                  `${selElement.code || selElement.id} y ${row.code} no están alineados. Se creará un ramal de desvío en el piso de la bomba, desde la posición de ${row.code}. ¿Continuar?`,
                  commit,
                  'Aceptar',
                );
              }}
              style={{ accentColor: '#F5A623', margin: 0, flexShrink: 0 }}
            />
            <span style={{ flex: 1, whiteSpace: 'normal', wordBreak: 'break-word' }}>
              {row.code}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** Sección del panel derecho para ramal: cabecera (nombre/conexiones) + material, diámetro, pendiente y editor de extremos cuando la selección es de la red activa.
 * Ej: clic en RAF1 de la red activa muestra material, diámetro y editor de extremos. */
export function RamalEditorSection() {
  const ctx = useTramoEditorContext();
  const {
    engineRef,
    setSelElement,
    activeNet,
    plans,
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
  } = ctx;
  const selElement = ctx.selElement as ProbedElement | null;
  const isSelActiveNet = selElement && selElement.net === activeNet;

  return (
    <>
      <RamalEditor
        selElement={selElement as PlanoRamal | null}
        activeNet={activeNet}
        engineRef={engineRef}
        setSelElement={setSelElement}
        isSelActiveNet={isSelActiveNet}
        diamSel={diamSel}
        gasMatSel={gasMatSel}
        pendSel={pendSel}
        pendInput={pendInput}
        mats={mats}
        matLongName={matLongName}
        setDiamSel={setDiamSel}
        setGasMatSel={setGasMatSel}
        setPendSel={setPendSel}
        setPendInput={setPendInput}
      />
      {selElement && ['tributario', 'ramal'].includes(selElement.tipo ?? '') && (
        <ExtremeAccessoryEditor
          selElement={selElement as PlanoRamal}
          engineRef={engineRef}
          setSelElement={(el) => setSelElement(el)}
          activeNet={activeNet}
          plans={plans}
        />
      )}
      <RamalAssociationFields
        selElement={selElement}
        activeNet={activeNet}
        engineRef={engineRef}
        setSelElement={setSelElement}
      />
    </>
  );
}
