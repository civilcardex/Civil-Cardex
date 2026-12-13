/** Panel de conexión del menú contextual (bajante y extremo de ramal): ramales asociados, crear bajante/montante en el extremo y accesorio de extremo con sus validaciones. Ej: clic derecho en la punta de RAF1 → "Crear bajante aquí". */
import { direccionSegura } from '../../../lib/PlanoEngine/directionRules.ts';
import { normalizeDnLabel } from '../../../utils/formatUtils.ts';
import { getAccessoryOptions } from '../../../utils/accessoryOptions.ts';
import { flowEndsAt } from '../../../lib/PlanoEngine/PlanoEngineDrawing.ts';
import { hasTeeAtPoint } from '../../../lib/PlanoEngine/ventElbowTeeFix';
import {
  syncExtremeAccessoryToHidroData,
  setAparatoCountValue,
  contarSifonesDe,
} from '../../../utils/syncExtremeAccessory.ts';
import { diamPulgFromLabel } from '../../../utils/diamInchesFromLabel.ts';
import { inchPartOfDiametro } from '../../../lib/PlanoEngine/drawingUtils.ts';
import { matchDiamOption } from '../../../utils/diamOptionMatch.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type {
  PlanoBajante,
  PlanoElement,
  PlanoRamal,
} from '../../../lib/PlanoEngine/PlanoState.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import { type ContextMenuState } from './context.ts';
import { RamalesAsociadosGrid } from './bajanteConnectionSections.tsx';
import { ramalVivoDelPlanoCargado } from './ramalMenuHelpers.ts';
import {
  creationChoicesAtEndpoint,
  decideAccessoryChange,
  diamListForRamal,
} from './bajanteConnectionChoices.ts';

/** Creación de bajante/montante solo en redes soportadas (BAJANTE_NETS/MONTANTE_NETS) y accesorio de extremo con validaciones de polaridad.
 * Ej: extremo ya ocupado por un aparato no ofrece crear el vertical ahí. */
export function BajanteConnectionPanel({
  element,
  isGhostClick = false,
  ramalEndpoint,
  engineRef,
  selElement,
  setSelElement,
  setContextMenuState,
  activeNet,
  planosCtx,
}: {
  element: PlanoBajante | PlanoRamal;
  isGhostClick?: boolean;
  ramalEndpoint?: { idx: number; x: number; y: number } | null;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  setContextMenuState: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  activeNet: string;
  planosCtx?: { plans: PlanItem[] };
}) {
  const hasPts = !!(element as Partial<PlanoRamal>).pts;
  const ramalEl = element as PlanoRamal;

  return (
    <>
      <RamalesAsociadosGrid
        element={element}
        isGhostClick={isGhostClick}
        ramalEndpoint={ramalEndpoint}
        engineRef={engineRef}
        selElement={selElement}
        setSelElement={setSelElement}
        setContextMenuState={setContextMenuState}
        activeNet={activeNet}
        planosCtx={planosCtx}
      />

      {hasPts &&
        ramalEndpoint &&
        (() => {
          const ep = ramalEndpoint;
          const creationChoices = creationChoicesAtEndpoint({
            net: ramalEl.net,
            ep,
            bajantes: engineRef.current?.bajantes || [],
            ramal: ramalEl,
          });
          if (!creationChoices) return null;

          return (
            <>
              <div
                style={{
                  padding: '4px 8px',
                  display: 'flex',
                  flexDirection: 'row',
                  gap: 4,
                  flexWrap: 'wrap',
                }}
              >
                {creationChoices.map((choice) => {
                  const bmLabel = choice.bmLabel;
                  const isMon = choice.isMon;
                  const pfx = choice.pfx;
                  return (
                    <button
                      type="button"
                      key={bmLabel}
                      onClick={() => {
                        const eng = engineRef.current;
                        if (!eng) return;
                        const cnt =
                          eng.bajantes.filter(
                            (b) => b.tipo === bmLabel && (!isMon || b.net === ramalEl.net),
                          ).length + 1;
                        const id = isMon ? pfx + cnt + '_' + ramalEl.net : pfx + cnt;
                        const code = isMon ? pfx + cnt : id;
                        const nl = eng.nivelActual;
                        // Ítem 3: dirección automática según flujo del ramal en el extremo
                        const flowToEp = flowEndsAt(ramalEl, [ep.x, ep.y], 0.5);
                        // PUNTO 9: 'baja' sin piso debajo → 'continua' (creación).
                        const autoDir = (direccionSegura(
                          eng,
                          { nptBase: nl?.npt ?? 0 },
                          flowToEp ? 'baja' : 'sube',
                        ) ?? 'sube') as 'baja' | 'sube' | 'continua';
                        eng.bajantes.push({
                          id,
                          net: ramalEl.net,
                          tipo: bmLabel,
                          code: code,
                          direccion: autoDir,
                          x: ep.x,
                          y: ep.y,
                          pisoBase: nl?.label ?? '',
                          pisoCima: nl?.label ?? '',
                          nptBase: nl?.npt ?? 0,
                          nptCima: nl?.npt ?? 0,
                          hVert: 0,
                          dNominal: ramalEl.diametro || '',
                          recibeDeIds: [ramalEl.id],
                          alimentaIds: [],
                          descargaEnId: null,
                          ucAcum: 0,
                          ucExtra: 0,
                          area_m2: 0,
                          desplazamientos: {},
                          lblOffX: 0,
                          lblOffY: 0,
                          labelAngle: 0,
                          labelX: ep.x,
                          labelY: ep.y + 20,
                          bajR: 7 / 24,
                        });
                        // Relleno automático del ini/fin del ramal
                        if (ep.idx === 0) {
                          eng.updateElementById(ramalEl.id, { ini: code });
                        } else {
                          eng.updateElementById(ramalEl.id, { fin: code });
                        }
                        // Se bloquea el ramal para que el bajante recién anclado no pueda
                        // arrastrarse de forma independiente
                        eng.updateElementById(ramalEl.id, { bloqueado: true });
                        if (bmLabel === 'montante') {
                          eng._renumberMontantes();
                        } else {
                          eng._renumberBajantes(ramalEl.net);
                        }
                        const newlyCreated = eng.bajantes.find(
                          (b) => b.tipo === bmLabel && b.x === ep.x && b.y === ep.y,
                        );
                        if (newlyCreated) {
                          eng.selId = newlyCreated.id;
                          eng._emitSelect(newlyCreated);
                        }
                        eng._isGhostSel = false;
                        eng.render();
                        eng._markDirty();
                        setContextMenuState(null);
                      }}
                      className="dcm-action-btn"
                    >
                      + Crear {bmLabel}
                    </button>
                  );
                })}
              </div>

              {(ramalEl.tipo === 'tributario' || ramalEl.tipo === 'ramal') &&
                ['san', 'af', 'ac', 'gas', 'vent'].includes(ramalEl.net) &&
                (() => {
                  const isStart = ep.idx === 0;
                  const fieldAcc: 'accesorioInicio' | 'accesorioFin' = isStart
                    ? 'accesorioInicio'
                    : 'accesorioFin';
                  const fieldDiam: 'diametroInicio' | 'diametroFin' = isStart
                    ? 'diametroInicio'
                    : 'diametroFin';

                  // Vivo (orig. usuario): el snapshot puede llegar rancio tras asignar
                  // desde el panel derecho con el menú abierto.
                  const ramalVivoAcc = ramalVivoDelPlanoCargado(engineRef.current, ramalEl.id);
                  const currentAcc = ramalVivoAcc?.[fieldAcc] || ramalEl[fieldAcc] || '';

                  const accOptions = getAccessoryOptions(ramalEl.net);

                  return (
                    <div
                      style={{
                        padding: '4px 8px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        borderBottom: '1px solid #3a494a',
                        marginBottom: 4,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 12,
                          color: '#849495',
                          fontFamily: "'Geist',monospace",
                          textTransform: 'uppercase',
                          letterSpacing: 0.5,
                        }}
                      >
                        Extremo {isStart ? 'Inicio (Aparato)' : 'Fin (Ramal)'}
                      </div>

                      <div>
                        <div
                          style={{
                            fontSize: 12,
                            color: '#849495',
                            marginBottom: 2,
                            textTransform: 'uppercase',
                          }}
                        >
                          Seleccionar Accesorio
                        </div>
                        <select
                          value={currentAcc}
                          aria-label="Seleccionar Accesorio"
                          onChange={(e) => {
                            const val = e.target.value;
                            const engNow = engineRef.current;
                            const livePolarity = engNow
                              ? ramalVivoDelPlanoCargado(engNow, ramalEl.id)
                              : undefined;
                            const polarityTarget = livePolarity || ramalEl;
                            const decision = decideAccessoryChange({
                              val,
                              ramal: ramalEl,
                              liveRamal: livePolarity ?? null,
                              ep,
                              bajantes: engNow?.bajantes || [],
                              hasVentTeeAtPoint:
                                !!engNow &&
                                polarityTarget.net === 'vent' &&
                                hasTeeAtPoint(engNow, [ep.x, ep.y], polarityTarget.net),
                              polarityEnabled: !!engNow,
                            });
                            if (!decision.ok) {
                              engNow?.triggerAlert(decision.alert.title, decision.alert.message);
                              return;
                            }
                            if (engineRef.current) {
                              const { updates, useFieldAcc, oldVal } = decision;
                              engineRef.current.updateElementById(ramalEl.id, updates);
                              setContextMenuState((prev) =>
                                prev ? { ...prev, element: { ...prev.element, ...updates } } : null,
                              );
                              if (selElement?.id === ramalEl.id) {
                                setSelElement({ ...selElement, ...updates });
                              }
                              engineRef.current.render();
                              // Mismo orden que ExtremeAccessoryEditor: el sync de conteos debe
                              // correr ANTES del reconcile de _markDirty, o el bump +1 duplica el
                              // accesorio en hidroData (reducción contada dos veces en el resumen).
                              if (val !== oldVal && planosCtx?.plans) {
                                // Nº de glifos sifón vivos TRAS la escritura — el auto-sif es
                                // SET (idempotente): el bump ciego acumulaba sifones fantasma
                                // al re-seleccionar (orig. usuario).
                                const ramalVivo = ramalVivoDelPlanoCargado(
                                  engineRef.current,
                                  ramalEl.id,
                                );
                                syncExtremeAccessoryToHidroData(
                                  ramalEl.id,
                                  useFieldAcc,
                                  oldVal,
                                  val,
                                  planosCtx.plans,
                                  contarSifonesDe(ramalVivo ?? ramalEl),
                                );
                              } else if (val !== oldVal && ramalEl.net === 'san') {
                                // Sin planes confirmados el sync no corre — el conteo 'sif'
                                // se fija directo por glifos vivos (SET, nunca bump ciego).
                                const planId = engineRef.current?._loadedPlanId ?? '';
                                const ramalVivo = ramalVivoDelPlanoCargado(
                                  engineRef.current,
                                  ramalEl.id,
                                );
                                setAparatoCountValue(
                                  'san',
                                  ramalEl.id,
                                  planId,
                                  'sif',
                                  contarSifonesDe(ramalVivo ?? ramalEl),
                                );
                              }
                              engineRef.current._markDirty();
                            }
                          }}
                          className="dcm-select"
                        >
                          <option value="">Ninguno</option>
                          {accOptions.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Diámetro del accesorio — defaults to ramal's own diameter, validates
                          the chosen value is not smaller than the ramal's. */}
                      {ramalEl[fieldAcc] &&
                        (() => {
                          const diamList = diamListForRamal(ramalEl);
                          if (diamList.length === 0) return null;
                          const ramalVivoDiam = ramalVivoDelPlanoCargado(
                            engineRef.current,
                            ramalEl.id,
                          );
                          const currentDiam =
                            matchDiamOption(diamList, ramalVivoDiam?.[fieldDiam]) ||
                            matchDiamOption(diamList, ramalEl[fieldDiam]) ||
                            matchDiamOption(diamList, ramalVivoDiam?.diametro) ||
                            matchDiamOption(diamList, ramalEl.diametro) ||
                            '';
                          return (
                            <div style={{ marginTop: 6 }}>
                              <div
                                style={{
                                  fontSize: 12,
                                  color: '#849495',
                                  marginBottom: 2,
                                  textTransform: 'uppercase',
                                  letterSpacing: 0.5,
                                }}
                              >
                                Diámetro del accesorio
                              </div>
                              <select
                                value={currentDiam}
                                aria-label="Diámetro del accesorio"
                                onChange={(e) => {
                                  const v = e.target.value;
                                  if (v && ramalEl.diametro) {
                                    // Leer el diámetro del ramal fresco del engine — el snapshot
                                    // ramalEl puede estar stale si el ramal se editó desde
                                    // TramoEditor mientras el menú estaba abierto.
                                    const fresh = ramalVivoDelPlanoCargado(
                                      engineRef.current,
                                      ramalEl.id,
                                    );
                                    const ramalDiam = fresh?.diametro || ramalEl.diametro;
                                    if (
                                      ramalDiam &&
                                      diamPulgFromLabel(inchPartOfDiametro(v)) >
                                        diamPulgFromLabel(inchPartOfDiametro(ramalDiam))
                                    ) {
                                      engineRef.current?.triggerAlert(
                                        'Diámetro no permitido',
                                        'El diámetro del accesorio no puede ser mayor al diámetro del ramal.',
                                      );
                                      return;
                                    }
                                  }
                                  const u: Record<string, unknown> = { [fieldDiam]: v };
                                  engineRef.current?.updateElementById(ramalEl.id, u);
                                  setContextMenuState((prev) =>
                                    prev ? { ...prev, element: { ...prev.element, ...u } } : null,
                                  );
                                  if (selElement?.id === ramalEl.id) {
                                    setSelElement({ ...selElement, ...u });
                                  }
                                }}
                                className="dcm-select"
                              >
                                <option value="">— Sin diámetro —</option>
                                {diamList.map((d) => {
                                  return (
                                    <option key={d.n} value={d.n}>
                                      {normalizeDnLabel(d.n)}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>
                          );
                        })()}
                    </div>
                  );
                })()}
            </>
          );
        })()}
    </>
  );
}
