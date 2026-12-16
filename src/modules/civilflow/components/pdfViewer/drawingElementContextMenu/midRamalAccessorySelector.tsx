/** Sección "accesorio a mitad de ramal" del menú contextual (clic sobre el cuerpo del trazo): valida polaridad y diámetros antes de insertar en el vértice. Ej: yee en el cuerpo de RAF2 o tee con llave terminal, nunca un codo sube/baja ahí. */
import { useState, useEffect } from 'react';
import { getAccessoryOptions } from '../../../utils/accessoryOptions.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoElement, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';
import { codoPolarityOk } from '../../../lib/PlanoEngine/PlanoEngineDrawing.ts';
import { hasTeeAtPoint } from '../../../lib/PlanoEngine/ventElbowTeeFix';
import { diamPulgFromLabel } from '../../../utils/diamInchesFromLabel.ts';
import { bumpHidroAccesorio } from '../../../utils/syncExtremeAccessory.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import type { ContextMenuState } from './context.ts';
import { ramalVivoDelPlanoCargado } from './ramalMenuHelpers.ts';
import {
  renumeraRociadores,
  rociadorFluye,
  fijarFluyeRociador,
  valorRociadorNuevo,
} from '../../../lib/PlanoEngine/RCIAutoDraw.ts';
import { emitAparatosClear, EV_APARATOS_CLEAR, EV_STORAGE } from '../../../utils/fixtureEvents.ts';
import { RCI_ESTADO_VIVO_KEY } from '../../../constants/storage-keys.ts';
import type { EspAcc } from '../../../lib/rci/tables.ts';
import { MidRamalAparatos } from './MidRamalAparatos.tsx';
import {
  resolverObjetivoMidAcc,
  resolverPolaridadCuerpoMidAcc,
  prepararCambioMidAcc,
} from './midAccessoryChange.ts';

/** La sección de aparatos (af (Agua Fria)/ac (Agua Caliente)/gas (Gas)/san (Sanitaria)) vive en MidRamalAparatos; aquí van solo accesorios del cuerpo. */
export function MidRamalAccessorySelector({
  element,
  midRamalHit,
  engineRef,
  selElement,
  setSelElement,
  setContextMenuState,
  catEsp,
}: {
  element: PlanoRamal;
  midRamalHit: { segmentIdx: number; x: number; y: number };
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  selElement: PlanoElement | null;
  setSelElement: (el: PlanoElement | null) => void;
  setContextMenuState: React.Dispatch<React.SetStateAction<ContextMenuState | null>>;
  planosCtx?: { plans: PlanItem[] };
  /** Catálogo de especiales de Entradas (rci); sin prop se lee del estado vivo guardado. */
  catEsp?: EspAcc[];
}) {
  // Reactividad del menú (orig. usuario: quedaba congelado tras "Quitar" — era sordo a los
  // eventos de conteo que sí escucha el panel derecho). El tick fuerza re-derivar currentApp
  // (que se relee de storage en cada render).
  const [, setMenuTick] = useState(0);
  useEffect(() => {
    const bump = (): void => setMenuTick((n) => n + 1);
    window.addEventListener(EV_APARATOS_CLEAR, bump);
    window.addEventListener(EV_STORAGE, bump);
    return () => {
      window.removeEventListener(EV_APARATOS_CLEAR, bump);
      window.removeEventListener(EV_STORAGE, bump);
    };
  }, []);

  /* Una acción realizada (elegir/quitar) mantiene la sección visible aunque el punto clicado
   *  sea una punta y el campo haya quedado vacío (ped. usuario 2026-11-19: al borrar el
   *  rociador el desplegable desaparecía — no se podía elegir otro). Se resetea al reabrir
   *  (el menú remonta este componente). DEBE ir antes del return de abajo (hooks). */
  const [actuado, setActuado] = useState(false);

  /* rci: al abrir el menú estampa el consecutivo ROC-N de los rociadores del piso (un
   *  'rociador' pelado de un guardado viejo se normaliza a 'rociador#N' al instante —
   *  ped. usuario: el desplegable muestra el tipo y el glifo su número). Idempotente. */
  useEffect(() => {
    if (element.net !== 'rci') return;
    const eng = engineRef.current;
    if (!eng || !(eng.ramales || []).some((r) => r.net === 'rci')) return;
    renumeraRociadores(eng);
    eng.render();
  }, [element.net, engineRef]);
  // La 'llaveTerminal' simple solo tiene sentido en un extremo real del ramal (termina la
  // tubería allí) — en el cuerpo debe ir mediante 'teeLlaveTerminal' (un tee con la pierna
  // libre tapada), por eso se excluye la válvula pelada de este selector de cuerpo aunque
  // getAccessoryOptions la incluya para el editor de extremos.
  // Cuerpo de ramal de presión (ped. usuario): SIN codos sube/baja — la polaridad solo
  // tiene sentido en extremos (el flujo pasa de largo en el cuerpo). Ni se ofrecen.
  const SUBE_BAJA = new Set(['codoSube', 'codoBaja', 'codo90rmSube', 'codo90rmBaja']);
  /* Especiales de Entradas para rci (ped. usuario): del prop o del espejo vivo guardado
   * (el menú remonta al abrir, así que la lectura siempre está fresca). */
  const catEspRci: EspAcc[] | undefined = (() => {
    if (element.net !== 'rci') return undefined;
    if (catEsp) return catEsp;
    try {
      const raw = window.localStorage.getItem(RCI_ESTADO_VIVO_KEY);
      const est = raw ? (JSON.parse(raw) as { esp?: unknown }) : null;
      return Array.isArray(est?.esp) ? (est.esp as EspAcc[]) : undefined;
    } catch {
      return undefined;
    }
  })();
  const options = getAccessoryOptions(element.net, catEspRci).filter(
    (o) => o.value !== 'llaveTerminal' && !SUBE_BAJA.has(o.value),
  );
  if (options.length === 0) return null;

  // Clic sobre un EXTREMO (orig. usuario): el punto coincide con una PUNTA del trazo
  // (pts[0] o la última) — el menú de extremo ofrece SOLO aparatos; el accesorio de cuerpo
  // (y su vértice accMed) es de clics a mitad del trazo. Los VÉRTICES INTERIORES no cuentan:
  // un rociador borrado deja el vértice huérfano y sin esto el desplegable no volvía a salir
  // (ped. usuario 2026-11-19).
  // Si ya existe un vértice accMed (casi) exactamente en el punto clicado, se edita ese
  // en lugar de insertar un vértice nuevo. Umbral 12 px = radio del glifo del rociador
  // (ped. usuario 2026-11-13: clic sobre el símbolo debe EDITARLO y mostrar «Rociador
  // colgante», no "Ninguno" + duplicado). Rociador en EXTREMO (ped. usuario 2026-11-19):
  // vive en accesorioInicio/Fin, no en accMed — el clic sobre la punta detecta cuál.
  // La resolución va desde el snapshot `element` del menú; las escrituras usan `fresh`.
  const { clicEnExtremo, existingKey, campoExtremo, valExistente, currentVal } =
    resolverObjetivoMidAcc({ element, hit: midRamalHit });

  return (
    <div style={{ padding: '4px 8px', borderTop: '1px solid #3a494a', marginTop: 4 }}>
      {/* Bug (orig. usuario): al asignar, el vértice insertado cae EXACTO al clic → al reabrir,
          clicEnExtremo salía true y el desplegable desaparecía sin poder eliminar. Si hay un
          accMed/extremo existente en el punto, el desplegable se muestra igual. */}
      {element.net !== 'san' && (!clicEnExtremo || valExistente || actuado) && (
        <>
          <div className="dcm-section-label-row">Accesorio en cuerpo del ramal</div>
          <select
            value={currentVal}
            aria-label="Accesorio en cuerpo del ramal"
            onChange={(e) => {
              const accId = e.target.value;
              /* Los rociadores NUEVOS entran como «No fluye» (ped. plan 2026-11-27); el usuario
                 los activa con la casilla Fluye. Un rociador que ya existía conserva su estado
                 aunque se cambie de tipo; reemplazar OTRO accesorio (codo → rociador) también
                 nace sin flujo. */
              const accEscrito =
                element.net === 'rci' && !/rociador/i.test(valExistente)
                  ? valorRociadorNuevo(accId)
                  : accId;
              /* Los chequeos de separación S y de distancia a muro ya NO bloquean al colocar un
                 rociador (ped. usuario 2026-12-03): se verifican al «Cerrar dibujo». */
              // Suelta el foco: si queda en el <select>, el Ctrl+Z del motor no llega (el
              // keydown se aborta sobre selects) y el usuario no puede deshacer la asignación.
              e.target.blur();
              setActuado(true);
              const eng = engineRef.current;
              if (!eng) return;
              const fresh = ramalVivoDelPlanoCargado(eng, element.id);
              if (!fresh) return;

              if (
                accId === 'codoReventilado' &&
                (diamPulgFromLabel(fresh.diametro || '') < 3 ||
                  diamPulgFromLabel(fresh.diametro || '') > 4)
              ) {
                eng.triggerAlert(
                  'Diámetro no permitido',
                  'La tubería principal sanitaria con codo reventilado solo admite diámetro de 3" o 4".',
                );
                return;
              }

              // Ítems 12/13: polaridad del codo de 90° sube/baja en el CUERPO — en el cuerpo el
              // flujo pasa de largo (ni llega ni sale), así que ni sube ni baja son válidos ahí.
              // ponytail: vent T — skip polarity when point already forms T. Rama defensiva:
              // este selector excluye sube/baja de las opciones, así que no debería llegar.
              if (
                accId === 'codoSube' ||
                accId === 'codoBaja' ||
                accId === 'codo90rmSube' ||
                accId === 'codo90rmBaja'
              ) {
                const isVentTee =
                  fresh.net === 'vent' &&
                  hasTeeAtPoint(eng, [midRamalHit.x, midRamalHit.y], fresh.net);
                const polarityOk = isVentTee
                  ? true
                  : codoPolarityOk(fresh, [midRamalHit.x, midRamalHit.y], accId, 0.5);
                const decision = resolverPolaridadCuerpoMidAcc({ accId, isVentTee, polarityOk });
                if (!decision.ok) {
                  eng.triggerAlert(decision.titulo, decision.mensaje);
                  return;
                }
              }

              const prep = prepararCambioMidAcc({
                fresh,
                hit: midRamalHit,
                accId,
                accEscrito,
                existingKey,
                campoExtremo,
                currentVal,
              });

              // Una elección de accesorio = UN snapshot: updateElementById ya marca dirty
              // internamente, y el bump de conteos en medio dejaba DOS snapshots — el
              // primer Ctrl+Z restauraba el intermedio (con el accesorio ya puesto) y
              // parecía no hacer nada.
              eng.pauseHistory();
              if (prep.kind === 'extremo') {
                /* Rociador en EXTREMO (ped. usuario 2026-11-19): vive en accesorioInicio/Fin —
                 *  elegir escribe ese campo, «Ninguno» lo quita. El vértice NO se toca. Entra al
                 *  consecutivo ROC-N; la separación S se verifica al «Cerrar dibujo». */
                eng.updateElementById(element.id, prep.updates);
                if (element.net === 'rci' && accId && /rociador/i.test(accId)) {
                  renumeraRociadores(eng);
                }
                setSelElement(null);
                setContextMenuState((prev) =>
                  prev ? { ...prev, element: { ...prev.element, ...prep.updates } } : null,
                );
              } else if (prep.kind === 'existente') {
                const newAccMed = prep.accMed;
                eng.updateElementById(element.id, { accMed: newAccMed });
                // rci: el rociador MANUAL entra al consecutivo ROC-N.
                if (element.net === 'rci' && accId && /rociador/i.test(accId)) {
                  renumeraRociadores(eng);
                }
                if (selElement?.id === element.id)
                  setSelElement({ ...selElement, accMed: newAccMed });
                // Sin esto, `element` (la copia congelada de contextMenuState del momento en que se
                // abrió el menú) nunca refleja la escritura: el desplegable seguía mostrando
                // "Ninguno" tras la PRIMERA elección, y cada elección posterior caía en la rama de
                // "insertar vértice nuevo" (más abajo) en vez de actualizar este — dejando el
                // glifo antiguo en pantalla junto al nuevo, y "Ninguno" sin encontrar nada que
                // eliminar.
                setContextMenuState((prev) =>
                  prev ? { ...prev, element: { ...prev.element, accMed: newAccMed } } : null,
                );
              } else if (prep.kind === 'insertar') {
                // Se inserta un vértice nuevo en el punto clicado (dividiendo el segmento, no el
                // ramal) y se ancla allí el accesorio.
                const newPts = prep.pts;
                const shiftedAccMed = prep.accMed;
                eng.updateElementById(element.id, { pts: newPts, accMed: shiftedAccMed });
                /* Sin reversión por separación S (ped. usuario 2026-12-03): el rociador queda
                   colocado; la separación y la distancia a muro se verifican al «Cerrar dibujo». */
                if (element.net === 'rci' && /rociador/i.test(accId)) renumeraRociadores(eng);
                if (selElement?.id === element.id)
                  setSelElement({
                    ...(selElement as PlanoRamal),
                    pts: newPts,
                    accMed: shiftedAccMed,
                  });
                setContextMenuState((prev) =>
                  prev
                    ? {
                        ...prev,
                        element: {
                          ...(prev.element as PlanoRamal),
                          pts: newPts,
                          accMed: shiftedAccMed,
                        },
                      }
                    : null,
                );
              }
              // teeTapon/teeLlaveTerminal ya no se ofrecen en el contador de accesorios del panel
              // lateral (son glifos puros de cuerpo, elegidos solo desde este desplegable) — pero
              // siguen contando como tee de paso a efectos de pérdida de carga, igual que un "Tee
              // paso lado" contabilizado manualmente. Se incrementa/decrementa ese conteo
              // automáticamente para que cambiar de uno de estos dos no deje un conteo huérfano.
              if (prep.teeDelta.cambio) {
                // _loadedPlanId, NO eng.planId — este último está declarado en el engine pero nunca
                // se asigna, así que siempre es undefined; usarlo escribía el conteo bajo la clave
                // `${net}_${id}_` (planId vacío) mientras el panel lateral lee
                // `${net}_${id}_${realPlanId}`, con lo que el conteo caía en una clave que nada
                // mostraba jamás.
                const planId = eng._loadedPlanId ?? '';
                if (prep.teeDelta.restaTeeLado)
                  bumpHidroAccesorio(element.net || 'af', 'teeLado', -1, element.id, planId);
                if (prep.teeDelta.sumaTeeLado)
                  bumpHidroAccesorio(element.net || 'af', 'teeLado', 1, element.id, planId);
                // bumpHidroAccesorio escribe directo en localStorage — el contador de accesorios
                // del panel lateral de FixturesPanel solo vuelve a leer localStorage en respuesta
                // a este evento (o a sus propias llamadas inc/dec), así que sin despacharlo aquí
                // el conteo se actualiza en disco pero el panel sigue mostrando el número
                // obsoleto hasta que algo más lo dispare.
                if (typeof window !== 'undefined') emitAparatosClear();
              }
              eng.resumeHistory();
              eng.render();
              eng._markDirty();
            }}
            className="dcm-select"
          >
            <option value="">Ninguno</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {/* FLUYE / NO FLUYE (ped. usuario 2026-11-13): el rociador del vértice participa o no
           * en el cálculo — el flag NF se añade/quita ANTES del '#' en cualquier tipo
           * ('rociador#N' ↔ 'rociadorNF#N', 'rociadorMontante#N' ↔ 'rociadorMontanteNF#N').
           * El tipo elegido JAMÁS se pierde: el desplegable muestra el base sin NF. */}
          {element.net === 'rci' && valExistente && /rociador/i.test(valExistente) && (
            <label className="dcm-fluye">
              <input
                type="checkbox"
                checked={rociadorFluye(valExistente)}
                onChange={(e) => {
                  const eng = engineRef.current;
                  if (!eng) return;
                  const fresh = ramalVivoDelPlanoCargado(eng, element.id);
                  if (!fresh) return;
                  /* Solo cambia el rociador pulsado (inicio, fin o intermedio, incluidos los
                     auto-dibujados): ni el tipo ni el consecutivo ROC-N se renombran. */
                  const fluye = e.target.checked;
                  if (campoExtremo) {
                    const v = fresh[campoExtremo] || '';
                    const nuevo = fijarFluyeRociador(v, fluye);
                    eng.updateElementById(element.id, { [campoExtremo]: nuevo });
                    setContextMenuState((prev) =>
                      prev
                        ? { ...prev, element: { ...prev.element, [campoExtremo]: nuevo } }
                        : null,
                    );
                  } else if (existingKey) {
                    const am = { ...(fresh.accMed || {}) };
                    am[existingKey] = fijarFluyeRociador(am[existingKey] || '', fluye);
                    eng.updateElementById(element.id, { accMed: am });
                    setContextMenuState((prev) =>
                      prev ? { ...prev, element: { ...prev.element, accMed: am } } : null,
                    );
                  }
                }}
              />
              Fluye en el cálculo
            </label>
          )}
        </>
      )}

      {['af', 'ac', 'gas', 'san'].includes(element.net) && (
        <MidRamalAparatos
          element={element}
          midRamalHit={midRamalHit}
          engineRef={engineRef}
          selElement={selElement}
          setSelElement={setSelElement}
          setContextMenuState={setContextMenuState}
        />
      )}
    </div>
  );
}
