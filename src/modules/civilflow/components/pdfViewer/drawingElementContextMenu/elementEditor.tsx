/** Editor multi-tipo del menú contextual: material/diámetro de ramal, asociación bajante↔área, diámetro de contador y capacidad de calentador. Ej: clic derecho en RAF1 → cambiar material a PVC y diámetro a 2". */
import { normalizeDnLabel } from '../../../utils/formatUtils.ts';
import {
  matFullName,
  diamListPorMaterial,
  matRciNormalizado,
  MATS_DEFAULT,
} from '../../../constants';
import { GAS } from '../../../constants/engineeringDataGas.ts';
import { VENTILACION, NETS_WITH_MULTIPLE_MATERIALS } from '../../../pages/catalog/catalogData.ts';
import { diamPulgFromLabel } from '../../../utils/diamInchesFromLabel.ts';
import { inchPartOfDiametro } from '../../../lib/PlanoEngine/drawingUtils.ts';
import { esVertical } from '../../../lib/PlanoEngine/nodeTypes.ts';
import {
  INODORO_APP_ID,
  sanDiamLabelAllowedForApparatus,
  SAN_INODORO_MIN_MSG,
} from '../../../utils/sanitaryDiamCompat.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { DrawingData } from '../../../utils/drawingSyncTypes.ts';
import {
  loadFromStorage,
  saveToStorage,
  saveTrazosToDB,
} from '../../../services/storageService.ts';
import { TRAZOS_PREFIX, RCI_ESTADO_VIVO_KEY } from '../../../constants/storage-keys.ts';
import { emitTrazosSaved, emitRciVivoSaved, trazosDe } from '../../../utils/fixtureEvents.ts';
import { saveRciDatos } from '../../../services/projectDataService.ts';
import { getActiveProyectoId } from '../../../services/storageService.ts';
import type { PlanoArea, PlanoElement, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import type { MaterialItem } from '../../../context/ProjectContext.tsx';
import { type ContextMenuState, type ProbedElement } from './context.ts';
import { RamalSlopeInput } from './RamalSlopeInput.tsx';
import { PointElementFields } from './PointElementFields.tsx';
import {
  materialUpdateFields,
  resolveRciFloorMaterialPropagation,
  rciEstadoMatApplies,
} from './floorMaterialUpdate.ts';

/** Cada tipo muestra solo SUS campos; escribe vía engine.updateElementById y refresca menú/panel. Ej: contador muestra solo su diámetro, sin campos de ramal. */
export function ElementCodeEditor({
  element,
  engineRef,
  selElement,
  setSelElement,
  setContextMenuState,
  mats,
  activeNet,
  setDiamSel,
  planosCtx,
}: {
  element: PlanoElement;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  setContextMenuState: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  mats: Record<string, MaterialItem[]>;
  activeNet: string;
  setDiamSel: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  planosCtx: { plans: PlanItem[] };
}) {
  const probed = element as ProbedElement;
  const isArea = probed.id?.startsWith('AR');
  const hasPts = !!probed.pts;
  const tipo = probed.tipo;

  if (isArea) {
    const areaEl = element as PlanoArea;
    return (
      <>
        <div className="dcm-section-label">Asociar Bajante</div>
        <div style={{ padding: '0 8px 8px' }}>
          <select
            value={
              (engineRef.current?.bajantes || []).find((b) => b.area_m2 === areaEl.areaM2)?.id || ''
            }
            aria-label="Asociar Bajante"
            onChange={(e) => {
              const bajanteId = e.target.value;
              (engineRef.current?.bajantes || []).forEach((b) => {
                if (b.area_m2 === areaEl.areaM2) {
                  engineRef.current?.updateElementById(b.id, { area_m2: 0 });
                }
              });
              if (bajanteId) {
                engineRef.current?.updateElementById(bajanteId, { area_m2: areaEl.areaM2 });
              }
              engineRef.current?.render();
              setContextMenuState(null);
            }}
            className="dcm-select"
          >
            <option value="">— Sin bajante —</option>
            {(engineRef.current?.bajantes || [])
              .filter((b) => b.net === areaEl.net && esVertical(b))
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code || b.id}
                </option>
              ))}
          </select>
        </div>
      </>
    );
  }

  if (hasPts) {
    const ramalEl = element as PlanoRamal;
    const isGas = ramalEl.net === 'gas';
    const isVen = ramalEl.net === 'vent';
    // rci SIEMPRE canónico (mismo criterio del panel derecho): mats persistidos viejos
    // traían A.C./RDE y dejaban el desplegable sin opciones coherentes.
    const matList = ramalEl.net === 'rci' ? MATS_DEFAULT.rci : mats?.[ramalEl.net] || [];
    const matShort = ramalEl.material || matList[0]?.val || '—';
    let diamList: Array<{ n: string }> = [];
    if (isVen) {
      diamList = VENTILACION[0]?.rows.map((r) => ({ n: r.dn })) || [];
    } else if (isGas) {
      diamList = GAS[0]?.rows.map((r) => ({ n: r.dn })) || [];
    } else {
      // Alias de migración rci: dibujos viejos guardan 'A.C. SCH 40' etc. — la lista debe
      // resolver igual (sin ella el desplegable de Ø quedaba vacío, ped. usuario).
      diamList = diamListPorMaterial(matShort);
    }

    return (
      <>
        {NETS_WITH_MULTIPLE_MATERIALS.has(ramalEl.net) && (
          <>
            <div className="dcm-section-label">Material de ramal</div>
            <div style={{ padding: '0 8px 8px' }}>
              <select
                value={matRciNormalizado(ramalEl.material || '')}
                aria-label="Material de ramal"
                onChange={(e) => {
                  const val = e.target.value;
                  const eng = engineRef.current;
                  if (!eng) return;
                  eng.updateElementById(ramalEl.id, { material: val });
                  /* rci BIDIRECCIONAL (ped. usuario): un mismo piso, un mismo material — el
                   * cambio en el desplegable del dibujo se propaga a TODOS los ramales rci del
                   * piso (motor + doc de trazos + BD por autosave) y al espejo del estado RCI
                   * (red.mat) para que el desplegable de la pestaña muestre lo mismo. */
                  if (ramalEl.net === 'rci') {
                    const { engineIndices } = resolveRciFloorMaterialPropagation(
                      eng.ramales,
                      ramalEl.id,
                      val,
                    );
                    for (const indice of engineIndices) {
                      const rm = eng.ramales[indice];
                      if (rm) rm.material = val;
                    }
                    const planId =
                      (eng as unknown as { _loadedPlanId?: string })?._loadedPlanId ?? '';
                    if (planId) {
                      const doc = loadFromStorage<DrawingData | null>(
                        TRAZOS_PREFIX + planId,
                        null,
                      ) as unknown as {
                        ts?: number;
                        ramales?: Array<{
                          id?: string;
                          net?: string;
                          tipo?: string;
                          material?: string;
                        }>;
                      } | null;
                      if (doc) {
                        const filasDoc = doc.ramales || [];
                        const { docIndices } = resolveRciFloorMaterialPropagation(
                          filasDoc,
                          ramalEl.id,
                          val,
                        );
                        let cambio = false;
                        for (const indice of docIndices) {
                          const tr = filasDoc[indice];
                          if (!tr) continue;
                          tr.material = val;
                          cambio = true;
                        }
                        if (cambio) {
                          doc.ts = Date.now();
                          const ok = saveToStorage(TRAZOS_PREFIX + planId, doc, {
                            sinDiario: true,
                          });
                          if (ok) saveTrazosToDB(String(planId), doc);
                          emitTrazosSaved(trazosDe(getActiveProyectoId(), planId));
                        }
                      }
                      /* Espejo del estado RCI: red.mat = material del piso (el desplegable de
                       * la pestaña «Material de los ramales» muestra lo mismo). */
                      const est = loadFromStorage<{
                        redes?: Record<string, { mat?: string }>;
                      } | null>(RCI_ESTADO_VIVO_KEY, null);
                      if (est?.redes && rciEstadoMatApplies(est.redes, String(planId))) {
                        est.redes[String(planId)].mat = val;
                        saveToStorage(RCI_ESTADO_VIVO_KEY, est);
                        emitRciVivoSaved();
                        const proyectoId = getActiveProyectoId();
                        if (proyectoId) void saveRciDatos(proyectoId, est as never);
                      }
                    }
                  }
                  const fresh = eng.ramales.find((x) => x.id === ramalEl.id);
                  if (fresh) {
                    setContextMenuState((prev) =>
                      prev ? { ...prev, element: { ...fresh } } : null,
                    );
                  }
                  // La lista de diámetros depende del material (DIAM_BY_MAT): si el diámetro
                  // actual ya no existe para el material nuevo, se resetea (junto con los
                  // diámetros de accesorio espejados) para que el ramal nunca conserve un
                  // diametro obsoleto.
                  const updates: Record<string, string> = {
                    material: val,
                    ...materialUpdateFields(ramalEl, val, isVen || isGas),
                  };
                  if (Object.keys(updates).length > 1 || updates.material !== ramalEl.material) {
                    eng.updateElementById(ramalEl.id, updates);
                  }
                  if (selElement?.id === ramalEl.id) {
                    setSelElement({ ...selElement, ...updates });
                  }
                  if (activeNet === ramalEl.net) {
                    setDiamSel((prev) => ({ ...prev, [activeNet]: '' }));
                  }
                  eng.render();
                }}
                className="dcm-select"
              >
                <option value="">— Sin material —</option>
                {matList.map((m) => (
                  <option key={m.id} value={m.val}>
                    {matFullName(m.val)}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, padding: '0 8px 8px' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="dcm-section-label dcm-label-p0">Diámetro de ramal/tributario</div>
            <select
              className="dcm-select"
              value={
                engineRef.current?.ramales.find((r) => r.id === ramalEl.id)?.diametro ??
                ramalEl.diametro ??
                ''
              }
              aria-label="Diámetro de ramal/tributario"
              onChange={(e) => {
                const val = e.target.value;
                if (engineRef.current) {
                  // Ítem 7/8: regla central inodoro → 4" mínimo, misma que TramoEditor (única fuente)
                  if (
                    ramalEl.net === 'san' &&
                    val &&
                    !sanDiamLabelAllowedForApparatus(val, INODORO_APP_ID)
                  ) {
                    const checkId = ramalEl.id;
                    const planId =
                      (engineRef.current as unknown as { _loadedPlanId?: string })?._loadedPlanId ??
                      '';
                    const key = `san_${checkId}_${planId || ''}`;
                    try {
                      const counts = JSON.parse(
                        localStorage.getItem('civilflow_aparatos_by_tramo_v2') || '{}',
                      );
                      if ((counts[key]?.['san'] || 0) > 0) {
                        engineRef.current.triggerAlert(
                          'Diámetro no permitido',
                          SAN_INODORO_MIN_MSG,
                        );
                        return;
                      }
                    } catch (_e) {
                      void _e;
                    }
                  }
                  // Invariante única: ramal.diam >= accesorio.diam, impuesta aquí del lado del
                  // RAMAL (no en los selectores de accesorio, que dejan elegir cualquier
                  // diámetro libremente) — un ramal nunca puede reducirse por debajo del
                  // diámetro del accesorio que ya tiene conectado.
                  // Leer datos frescos del engine — el snapshot ramalEl puede estar stale
                  // si el usuario cambió el diámetro desde TramoEditor mientras el menú estaba abierto.
                  const fresh = engineRef.current?.ramales.find((x) => x.id === ramalEl.id);
                  const liveAccDiamI =
                    (fresh?.diametroInicio as string) || ramalEl.diametroInicio || '';
                  const liveAccDiamF = (fresh?.diametroFin as string) || ramalEl.diametroFin || '';
                  const accDiamNum = Math.max(
                    liveAccDiamI ? diamPulgFromLabel(inchPartOfDiametro(liveAccDiamI)) : 0,
                    liveAccDiamF ? diamPulgFromLabel(inchPartOfDiametro(liveAccDiamF)) : 0,
                  );
                  if (
                    val &&
                    accDiamNum > 0 &&
                    diamPulgFromLabel(inchPartOfDiametro(val)) < accDiamNum
                  ) {
                    const accINum = liveAccDiamI
                      ? diamPulgFromLabel(inchPartOfDiametro(liveAccDiamI))
                      : 0;
                    const accFNum = liveAccDiamF
                      ? diamPulgFromLabel(inchPartOfDiametro(liveAccDiamF))
                      : 0;
                    const blockEnd = accINum >= accFNum ? 'INICIO' : 'FIN';
                    const blockDiam = accINum >= accFNum ? liveAccDiamI : liveAccDiamF;
                    engineRef.current.triggerAlert(
                      'Diámetro no permitido',
                      `El diámetro del ramal no puede ser menor al del accesorio conectado en el extremo ${blockEnd} (${blockDiam}). Reduce el diámetro del accesorio o selecciona un ramal mayor.`,
                    );
                    return;
                  }
                  // NO sobrescribir diametroInicio/Fin: el accesorio conserva su propio diámetro
                  // (la invariante permite accesorios más angostos que el ramal). Forzarlos al
                  // diámetro del ramal hacía que el siguiente cambio de diámetro alertara siempre:
                  // el accesorio quedaba con el valor anterior del ramal y bloqueaba cualquier
                  // reducción posterior, aunque el accesorio real fuera menor.
                  const updates = { diametro: val };
                  engineRef.current.updateElementById(ramalEl.id, updates);
                  setContextMenuState((prev) =>
                    prev ? { ...prev, element: { ...prev.element, ...updates } } : null,
                  );
                  if (selElement?.id === ramalEl.id) {
                    setSelElement({ ...selElement, ...updates });
                  }
                  if (activeNet === ramalEl.net) {
                    setDiamSel((prev) => ({ ...prev, [activeNet]: val }));
                  }
                  // Ítems 5+6: la propagación aguas abajo (mergesFrom + receptores
                  // geométricos) la hace updateElementById vía recomputeDownstreamDiameters —
                  // un solo snapshot para toda la operación.
                  engineRef.current.render();
                }
              }}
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
          {/* Pendiente (orig. usuario): al lado del diámetro 50-50 — solo redes por gravedad. */}
          {['san', 'll', 'vent'].includes(ramalEl.net) && (
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="dcm-section-label dcm-label-p0">Pendiente %</div>
              <RamalSlopeInput
                ramalEl={ramalEl}
                engineRef={engineRef}
                selElement={selElement}
                setSelElement={setSelElement}
                setContextMenuState={setContextMenuState}
              />
            </div>
          )}
        </div>
      </>
    );
  }

  if (tipo === 'contador' || tipo === 'calentador') {
    return (
      <PointElementFields
        element={element}
        engineRef={engineRef}
        selElement={selElement}
        setSelElement={setSelElement}
        setContextMenuState={setContextMenuState}
        mats={mats}
        planosCtx={planosCtx}
      />
    );
  }

  return null;
}
