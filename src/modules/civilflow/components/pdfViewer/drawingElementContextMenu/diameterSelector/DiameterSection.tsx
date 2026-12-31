/**
 * Sección "Diámetro" del menú del bajante en sus DOS variantes (H ponytail 2026-12-01):
 * el selector normal (valida contra ramales conectados y espeja tablas↔dibujo) y el del
 * fantasma entrepisos (XFG), que guarda el Ø en el ghostData del piso. El CAMBIO de valor
 * comparte una sola cadena (validación de conectados → regla entre pisos → persistir y
 * espejar → refrescar menú). Ej: elegir Ø100 en BAN1 reescribe el diámetro en el dibujo.
 */
import { pisoLbl } from '../../../../constants';
import { normalizeDnLabel } from '../../../../utils/formatUtils.ts';
import { writeBajantePropToDrawing } from '../../../../utils/writeDiameterToDrawing.ts';
import { diamPulgFromLabel } from '../../../../utils/diamInchesFromLabel.ts';
import { validarDiametroEntrePisos } from '../../../../utils/drawingWrites/diameters';
import { avisarDiametroInvalido } from '../../../../utils/diameterValidation.ts';
import { opcionesDiametroElemento } from '../../../../utils/montanteDiameterOptions';
import type { MutableRefObject, Dispatch, SetStateAction } from 'react';
import type PlanoEngine from '../../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoBajante, PlanoElement } from '../../../../lib/PlanoEngine/PlanoState.ts';
import type { PlanItem } from '../../../../context/PlansContext.tsx';
import { type ContextMenuState } from '../context.ts';

/** Bloquea el gesto si viola la regla entre pisos (alerta modal + revierte el select). */
function bloquearDiametroEntrePisos(
  pid: string,
  el: { id: string; dNominal?: string; descargaEnId?: string | null; origenId?: string | null },
  e: { target: { value: string } },
  refrescar: () => void,
): boolean {
  const v = validarDiametroEntrePisos(pid, el.id, e.target.value, {
    descargaEnId: el.descargaEnId,
    origenId: el.origenId,
  });
  if (v.ok) return false;
  avisarDiametroInvalido(v.mensaje, v.titulo);
  e.target.value = el.dNominal || '';
  refrescar();
  return true;
}

interface PropsDiametroBajante {
  element: PlanoBajante;
  selectedNivel: number | null;
  isGhostClick: boolean;
  engineRef: MutableRefObject<PlanoEngine | null>;
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  setContextMenuState: Dispatch<SetStateAction<ContextMenuState | null>>;
  planosCtx: { plans: PlanItem[] };
  updateGhostField: (field: string, val: string) => void;
}

/** Cadena de cambio COMPARTIDA (D-05): valida ramales conectados (el montante mira ambos
 *  sentidos; el fantasma solo recibe), regla entre pisos, persiste y espeja, refresca el
 *  menú con el bajante fresco. Ej: Ø100 < Ø150 conectado → alerta y select revierte. */
function manejarCambioDiametro(
  props: PropsDiametroBajante,
  e: { target: { value: string } },
): void {
  const {
    element,
    isGhostClick,
    engineRef,
    selElement,
    setSelElement,
    setContextMenuState,
    planosCtx,
    updateGhostField,
  } = props;
  const val = e.target.value;
  if (engineRef.current) {
    if (isGhostClick) {
      updateGhostField('dNominal', val);
      return;
    }
    // Validación: el diámetro del bajante/montante no puede ser menor que el de los
    // ramales conectados. El montante mira AMBOS sentidos (recibe y alimenta — espejo
    // de la regla de bajanteEditor af/ac); el fantasma solo recibe.
    const esMonte = element.tipo === 'montante';
    const ramalesConectados = [
      ...(element.recibeDeIds || []),
      ...(esMonte ? element.alimentaIds || [] : []),
    ];
    const sustDiam = esMonte ? 'montante' : 'bajante';
    if (val && ramalesConectados.length && engineRef.current) {
      const bajIn = diamPulgFromLabel(val.replace(/-/g, ' '));
      if (bajIn > 0) {
        for (const rid of ramalesConectados) {
          const ram = engineRef.current.ramales.find((r) => r.id === rid);
          if (!ram || !ram.diametro) continue;
          const ramIn = diamPulgFromLabel(ram.diametro.replace(/-/g, ' '));
          if (ramIn > 0 && ramIn > bajIn) {
            engineRef.current?.triggerAlert(
              'Diámetro no permitido',
              `Diámetro del ${sustDiam} no puede ser menor al del ramal conectado (${ram.diametro})`,
            );
            e.target.value = element.dNominal || '';
            // Select controlado: sin re-render, el DOM seguía mostrando el valor
            // rechazado (React no sabía del cambio directo).
            setContextMenuState((prev) =>
              prev ? { ...prev, element: { ...prev.element } } : null,
            );
            return;
          }
        }
      }
    }
    // Regla entre pisos: el inferior no puede quedar con menor diámetro.
    if (
      val &&
      engineRef.current &&
      bloquearDiametroEntrePisos(String(engineRef.current._loadedPlanId ?? ''), element, e, () =>
        setContextMenuState((prev) => (prev ? { ...prev, element: { ...prev.element } } : null)),
      )
    )
      return;
    const fields = { dNominal: val };
    engineRef.current?.updateElementById(element.id, fields);
    // Espejo entre pisos (tablas↔dibujo no divergen): persiste y espeja. El montante RCI
    // también persiste el '' (auto = Ø calculado en Gabinetes): si no, al reabrir volvía el Ø viejo.
    if ((val || (element.tipo === 'montante' && element.net === 'rci')) && engineRef.current) {
      writeBajantePropToDrawing(
        `${element.id}-${String(engineRef.current._loadedPlanId ?? '')}`,
        element.net || 'san',
        'dNominal',
        val,
        planosCtx.plans,
      );
    }
    const fresh = engineRef.current?.bajantes.find((b) => b.id === element.id);
    if (fresh) {
      setContextMenuState((prev) => (prev ? { ...prev, element: { ...fresh } } : null));
      if (selElement?.id === element.id) {
        setSelElement({ ...selElement, dNominal: fields.dNominal } as never);
      }
    }
  }
}

/** Render compartido del select: mismo valor (ghostData si fantasma), mismas opciones. */
function SelectDiametroBajante(props: PropsDiametroBajante) {
  const { element, selectedNivel, isGhostClick } = props;
  const currentGhostLabel = selectedNivel !== null ? pisoLbl(selectedNivel) : '';
  const gd = element.ghostData?.[currentGhostLabel];
  const valor = isGhostClick
    ? gd && gd.dNominal !== undefined
      ? gd.dNominal
      : element.dNominal || ''
    : element.dNominal || '';
  const opciones = opcionesDiametroElemento(element);
  const esMontRci = element.tipo === 'montante' && element.net === 'rci';
  return (
    <select
      value={valor}
      aria-label="Diámetro"
      title={esMontRci ? '— = Ø calculado en Gabinetes (ruta del montante)' : undefined}
      onChange={(e) => manejarCambioDiametro(props, e)}
      className="dcm-select"
    >
      <option value="">—</option>
      {valor && !opciones.some((o) => o.nom === valor) ? (
        <option value={valor}>{normalizeDnLabel(valor)} (guardado)</option>
      ) : null}
      {opciones.map((d) => (
        <option key={`${d.pulg}-${d.nom}`} value={d.nom}>
          {normalizeDnLabel(d.nom)}
        </option>
      ))}
    </select>
  );
}

/** Selector "Diámetro" del bajante real: valida contra los ramales conectados y la regla entre pisos.
 *  El montante RCI sí lo lleva (ped. usuario 2026-12-28, revierte el de 2026-12-10): «auto»
 *  (valor '') = Ø calculado en Gabinetes; las opciones son ≥4″ (opcionesDiametroElemento). */
export function DiameterSelect(props: PropsDiametroBajante) {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div className="dcm-section-label-row">Diámetro</div>
      <SelectDiametroBajante {...props} />
    </div>
  );
}

/** Selector "Diámetro" del fantasma entrepisos (XFG): escribe el Ø en el ghostData del piso destino. */
export function GhostDiameterSection(props: PropsDiametroBajante) {
  return (
    <div style={{ marginTop: 4, padding: '4px 8px', borderTop: '1px solid #3a494a' }}>
      <div className="dcm-section-label-row">Diámetro</div>
      <SelectDiametroBajante {...props} />
    </div>
  );
}
