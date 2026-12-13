import {
  codoPolarityOk,
  codoNivelPermitidoEn,
} from '../../../lib/PlanoEngine/PlanoEngineDrawing.ts';
// BajanteDirectionSelector: dirección sube/baja/continua con reglas por red y nivel.
// Extraído verbatim de bajanteMenu (des-monolitización 2026-10-06).
import { pisoLbl } from '../../../constants';
import { direccionBajaPermitida, esMontanteRci } from '../../../lib/PlanoEngine/directionRules.ts';
import { hasTeeAtPoint } from '../../../lib/PlanoEngine/ventElbowTeeFix';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoBajante, PlanoElement } from '../../../lib/PlanoEngine/PlanoState.ts';
import type { Piso } from '../../../lib/shared/projectTypes.ts';
import { type ContextMenuState } from './context.ts';
import { decideDirectionChange, directionOptionStates } from './bajanteDirectionChoices.ts';

/** Selector de dirección de flujo del bajante/montante (Sube/Baja/Continua) con validaciones de coherencia contra los ramales conectados,
 * y botón para activar o quitar el desplazamiento fantasma. Ej: en el último piso, pedir "Baja" se bloquea con alerta. */
export function BajanteDirectionSelector({
  element,
  isGhostClick = false,
  selectedNivel,
  pisos,
  engineRef,
  selElement,
  setSelElement,
  setContextMenuState,
}: {
  element: PlanoBajante;
  isGhostClick?: boolean;
  selectedNivel: number | null;
  pisos: Piso[];
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  setContextMenuState: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
}) {
  const currentGhostLabel = selectedNivel !== null ? pisoLbl(selectedNivel) : '';
  const gd = element.ghostData?.[currentGhostLabel];
  const oppositeParentDir =
    element.direccion === 'sube'
      ? 'baja'
      : element.direccion === 'baja'
        ? 'sube'
        : element.direccion;
  const ghostDir = isGhostClick
    ? gd && gd.direccion !== undefined
      ? gd.direccion
      : oppositeParentDir
    : element.direccion;
  /* Montante RCI: dirección FIJA 'sube' — solo Sube activa, el resto deshabilitado. */
  const montanteRci = esMontanteRci(element);

  const updateGhostField = (field: string, val: string) => {
    if (!engineRef.current) return;
    const gd2 = { ...(element.ghostData || {}) };
    const cd = { ...(gd2[currentGhostLabel] || {}) };
    (cd as Record<string, string>)[field] = val;
    gd2[currentGhostLabel] = cd;
    engineRef.current?.updateElementById(element.id, { ghostData: gd2 });
    const fresh = engineRef.current?.bajantes.find((b) => b.id === element.id);
    if (fresh) {
      setContextMenuState((prev) => (prev ? { ...prev, element: { ...fresh } } : null));
      if (selElement?.id === element.id) {
        setSelElement({ ...selElement, ghostData: gd2 } as never);
      }
    }
  };

  return (
    <>
      <div className="dcm-section-label">Dirección de flujo</div>
      <div className="dcm-dir-grid">
        {directionOptionStates(element, ghostDir).map((state) => {
          const opt = state.opt;
          const isActive = state.isActive;
          return (
            <button
              type="button"
              key={opt}
              disabled={state.disabled}
              onClick={() => {
                if (!engineRef.current) return;
                if (montanteRci) return;
                if (isGhostClick) {
                  updateGhostField('direccion', opt.toLowerCase());
                  engineRef.current?.render();
                  return;
                }
                // Índice id→ramal del plano, perezoso y único por clic: la decisión y la
                // resincronización del codo del montante de abajo comparten este caché.
                // Ante ids repetidos gana el último (new Map sobrescribe), como antes.
                // "Continua", las salidas tempranas de arriba (fantasma, montante rci fijo)
                // y las ramas de la decisión que no consultan ramales ni lo crean.
                const ramalesDelPlano = engineRef.current?.ramales || [];
                let ramalPorIdCache: Map<string, (typeof ramalesDelPlano)[number]> | undefined;
                const obtenerRamalPorId = () => {
                  ramalPorIdCache ??= new Map(ramalesDelPlano.map((r) => [r.id, r] as const));
                  return ramalPorIdCache;
                };
                const decision = decideDirectionChange({
                  element,
                  opt: state.value,
                  obtenerRamalPorId,
                  pisos,
                  selectedNivel,
                  bajaPermitida: direccionBajaPermitida(engineRef.current, element),
                });
                if (!decision.ok) {
                  engineRef.current?.triggerAlert(decision.alert.title, decision.alert.message);
                  return;
                }
                const updates = decision.updates;
                if (Object.keys(updates).length > 0) {
                  engineRef.current?.updateElementById(element.id, updates);
                  // El accesorio de un montante (codo90rmSube/Baja en extremo de ramal, o
                  // teeSube/Baja en división a mitad de cuerpo) se escribió una sola vez al
                  // crearse y nunca se resincronizó al cambiar la dirección después — siempre se
                  // quedaba con el valor inicial. Aquí se recalcula a partir de la dirección
                  // ACTUAL, localizando el punto exacto por posición (extremo → codo, vértice
                  // interior → tee) en lugar de asumir que siempre es un extremo.
                  if (
                    element.tipo === 'montante' &&
                    (updates.direccion === 'sube' || updates.direccion === 'baja')
                  ) {
                    const isSube = updates.direccion === 'sube';
                    const codoId = isSube ? 'codo90rmSube' : 'codo90rmBaja';
                    const teeId = isSube ? 'teeSube' : 'teeBaja';
                    const TOL = 0.5;
                    // Ítems 12/13: validar la polaridad del codo contra el flujo del ramal ANTES
                    // de escribir — codoSube exige que el flujo LLEGUE al punto, codoBaja que
                    // SALGA. Sin esto, cambiar la dirección del montante podía escribir un codo
                    // contradictorio con la flecha del ramal.
                    for (const rid of element.recibeDeIds || []) {
                      const ram = obtenerRamalPorId().get(rid);
                      if (!ram || !ram.pts?.length) continue;
                      const idx = ram.pts.findIndex(
                        ([px, py]) => Math.hypot(px - element.x, py - element.y) < TOL,
                      );
                      if (idx === -1) continue;
                      const pt = ram.pts[idx];
                      if (idx === 0 || idx === ram.pts.length - 1) {
                        // Ítem 5: codos de nivel prohibidos en intersecciones entre ramales (tee)
                        const isVentTeeBaj =
                          ram.net === 'vent' && hasTeeAtPoint(engineRef.current!, pt, ram.net);
                        if (
                          !isVentTeeBaj &&
                          engineRef.current &&
                          !codoNivelPermitidoEn(engineRef.current, ram.id, pt)
                        ) {
                          engineRef.current?.triggerAlert(
                            'Codo de nivel no permitido aquí',
                            'Los codos sube/baja solo pueden ubicarse entre el cuerpo del ramal y sus extremos, no en intersecciones entre ramales.',
                          );
                          return;
                        }
                        if (!isVentTeeBaj && !codoPolarityOk(ram, pt, codoId, TOL)) {
                          engineRef.current?.triggerAlert(
                            'Polaridad de codo incorrecta',
                            isSube
                              ? 'El codo 90° sube exige que la cola de la flecha apunte a este punto (el flujo debe salir de aquí hacia el codo). Invierte la dirección del ramal o usa "baja".'
                              : 'El codo 90° baja exige que la cabeza de la flecha apunte a este punto (el flujo debe llegar aquí desde el codo). Invierte la dirección del ramal o usa "sube".',
                          );
                          return;
                        }
                      }
                    }
                    for (const rid of element.recibeDeIds || []) {
                      const ram = obtenerRamalPorId().get(rid);
                      if (!ram || !ram.pts?.length) continue;
                      const idx = ram.pts.findIndex(
                        ([px, py]) => Math.hypot(px - element.x, py - element.y) < TOL,
                      );
                      if (idx === -1) continue;
                      if (idx === 0)
                        engineRef.current?.updateElementById(ram.id, { accesorioInicio: codoId });
                      else if (idx === ram.pts.length - 1)
                        engineRef.current?.updateElementById(ram.id, { accesorioFin: codoId });
                      else
                        engineRef.current?.updateElementById(ram.id, {
                          accMed: { ...(ram.accMed || {}), [`accMed${idx}`]: teeId },
                        });
                    }
                  }
                  const fresh = engineRef.current?.bajantes.find((b) => b.id === element.id);
                  if (fresh) {
                    setContextMenuState((prev) =>
                      prev ? { ...prev, element: { ...fresh } } : null,
                    );
                  }
                  if (selElement?.id === element.id) {
                    setSelElement({ ...selElement, ...updates });
                  }
                }
              }}
              className="dcm-dir-btn"
              data-on={isActive ? 'true' : 'false'}
            >
              <div
                className={
                  opt === 'Sube' ? 'dcm-dir-up' : opt === 'Baja' ? 'dcm-dir-down' : 'dcm-dir-flat'
                }
              >
                {opt === 'Sube' ? '\u2B06' : opt === 'Baja' ? '\u2B07' : '\u279C'}
              </div>
              <span className="dcm-ellipsis">{opt}</span>
            </button>
          );
        })}
      </div>
      {montanteRci ? (
        <div style={{ fontSize: 11, color: '#9BA8AA', padding: '2px 0 6px' }}>
          Dirección fija: el montante RCI siempre sube.
        </div>
      ) : null}
      {!isGhostClick && (
        <button
          type="button"
          onClick={() => {
            if (!engineRef.current) return;
            const lvl = selectedNivel !== null ? pisoLbl(selectedNivel) : '';
            const isFantasma = element.isFantasma;
            // Un bajante que ya tiene un ramal/tributario conectado no puede convertirse en
            // fantasma — el desplazamiento lo separaría visualmente de lo que realmente está
            // alimentando, así que se bloquea la activación con una advertencia explícita.
            if (!isFantasma && (element.recibeDeIds?.length ?? 0) > 0) {
              engineRef.current.triggerAlert(
                'No se puede activar fantasma',
                'Este bajante ya tiene un ramal o tributario conectado. Desconéctalo antes de activar el desplazamiento.',
              );
              return;
            }
            const updates: Record<string, unknown> = { isFantasma: !isFantasma };
            if (!isFantasma && lvl) {
              const currentDesp = { ...(element.desplazamientos || {}) };
              if (!currentDesp[lvl]) {
                currentDesp[lvl] = { dx: 2, dy: 0 };
                updates.desplazamientos = currentDesp;
              }
            }
            engineRef.current?.updateElementById(element.id, updates);
            setTimeout(() => {
              const fresh = engineRef.current?.bajantes.find((b) => b.id === element.id);
              if (fresh) {
                setContextMenuState((prev) => (prev ? { ...prev, element: { ...fresh } } : null));
                if (selElement?.id === element.id) {
                  setSelElement({ ...selElement, ...updates });
                }
              }
            }, 50);
            engineRef.current?.render();
          }}
          className="dcm-fantasma-btn"
          data-on={element.isFantasma ? 'true' : 'false'}
        >
          {element.isFantasma
            ? 'Desactivar desplazamiento del bajante'
            : 'Activar desplazamiento del bajante'}
        </button>
      )}
    </>
  );
}
