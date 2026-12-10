/** Menú contextual de la línea guía: rotar a 45°/90° según la red que cruza, ajustar automático, crear ramal/tributario desde la guía y voltear su dirección. Ej: clic derecho en una guía san → botón "45°" que rota el tramo al ángulo válido. */
import type { PlanoGuideLine, PlanoRamal } from '../../../lib/PlanoEngine/PlanoState.ts';
import { NETS, allocNetNumber, uniqRamalId } from '../../../lib/PlanoEngine/PlanoState.ts';
import { checkRamalAngles, _firstSegmentAngle } from '../../../lib/PlanoEngine/drawingAngles.ts';
import { calculateRamalLength } from '../../../lib/PlanoEngine/ramalMeasure.ts';
import { asociarRamalABajantes } from '../../../lib/PlanoEngine/drawingUtils.ts';
import {
  autoSplitJunctionAndSumFlow,
  flipRamalFlow,
  findGuideTCrossing,
  ramalFlowDirectionCheck,
} from '../../../lib/PlanoEngine/PlanoEngineDrawing.ts';
import { useDrawingElementContextMenu } from './context.ts';
import {
  findGuideCrossing,
  resolveGuideNet,
  netAllowedSteps,
  autoAdjustGuide,
  guideAngleAlertMessage,
  buildTribFromGuide,
  resolveRamalEndsFromGuide,
  resolveGuideJunctionAccessory,
  findGuideNearCrossing,
  snapGuideArrivalToHost,
  isGuideRelativeAngleValid,
  debeVoltearRamalDeGuia,
  guidePolylineSide,
  getPadreHostAngles,
} from './guideOps.ts';
import {
  anclaTeeEnTronco,
  candidatosTeeDibujo,
  clasificarUnionesRci,
  recortarEnPrimerCruce,
} from '../../../lib/PlanoEngine/intersectionTrim.ts';
import { puntoEnCaja } from '../../../lib/PlanoEngine/junctionAutoSplit.ts';
import { distToPolyline } from '../../../lib/shared/geometry';
import { mergeExtensionPorExtremoConFallback } from '../../../lib/PlanoEngine/finishRamalMergeExtreme.ts';
import { ajustarExtremosRci } from '../../../lib/PlanoEngine/rciEndJunction.ts';
import { aplicarUnionesRci } from '../../../lib/PlanoEngine/rciTeeDecision.ts';

/** Resuelve en vivo la red que la guía cruza (no la activa al dibujarla) para mostrar solo
 *  los botones de ángulo válidos, y arma el resto del menú con esa red efectiva. */
export function GuideLineMenu() {
  const ctx = useDrawingElementContextMenu();
  const guide = ctx.element as PlanoGuideLine;
  const eng = ctx.engineRef.current;
  // Detecta la red real desde el ramal que la guía está cruzando en este momento — no la red que
  // estaba activa cuando se dibujó la guía — así los botones de ángulo mostrados siempre
  // coinciden con la red que efectivamente se va a crear/rotar.
  const effectiveNet = eng ? resolveGuideNet(eng, guide) : guide.net;
  const allowedSteps = netAllowedSteps(effectiveNet);
  // Ítem 1.2: la opción "Crear tributarios" (dividir la guía en dos) solo existe cuando la guía
  // ATRAVIESA el extremo de un ramal — un simple contacto no la habilita. Y solo en af/ac/gas:
  // en san/ll/vent el chequeo de dirección de flujo (el tributario fluye HACIA la unión)
  // rechaza siempre uno de los dos lados del cruce (la unión quedaría en punto muerto), así que
  // el botón plural se oculta y queda el singular.
  const tCrossRaw = eng ? findGuideTCrossing(eng.ramales, guide, effectiveNet) : null;
  const tCross =
    tCrossRaw &&
    (() => {
      const crossed = eng?.ramales.find((r) => r.id === tCrossRaw.ramalId);
      return !!crossed && (crossed.net === 'af' || crossed.net === 'ac' || crossed.net === 'gas');
    })()
      ? tCrossRaw
      : null;

  return (
    <div style={{ padding: '4px 8px', display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div className="dcm-section-label">Línea guía</div>
      {/* Ajuste único auto-orientado: la red determina el paso (45° san/ll/vent, 90° resto) y
          el sistema calcula solo la orientación — sin Superior/Inferior ni izquierda/derecha. */}
      <button
        type="button"
        onClick={() => {
          const eng = ctx.engineRef.current;
          if (!eng) return;
          autoAdjustGuide(eng, guide, ctx.setSelElement, ctx.selElement);
        }}
        className="dcm-action-btn"
      >
        {`Ajustar a ${allowedSteps[0]}°`}
      </button>
      <button
        type="button"
        onClick={() => {
          const eng = ctx.engineRef.current;
          if (!eng) return;
          const liveGuide = eng.guideLines.find((g) => g.id === guide.id) || guide;
          // El flujo se dibuja desde pts[0] hacia el último punto (renderRamales.ts) — se
          // orienta el nuevo ramal para que su flujo apunte siempre al ramal sobre el que se
          // dibujó esta guía (el cruce ES la conexión que crea), con el extremo cercano
          // anclado al cruce exacto para que nazca conectado (split + UD + "Convertir en
          // tributario" disponible).
          /* Sin cruce estricto, la punta/cola a ≤20/zoom px del cuerpo cuenta como llegada
           * (proyección): sin esto el ramal nacía suelto y el anfitrión no se partía aunque
           * la guía se ve tocándolo (orig. usuario 2026-12-10). */
          const piso = String(eng.nivelActual?.n ?? '');
          const dentroDeCaja = (p: number[]) => puntoEnCaja(eng, p, effectiveNet);
          // Si el ramal existente termina a mitad de la guía, esta es el tronco de la tee.
          // Ese contacto divide el tronco al convertirlo y no determina dónde termina la guía.
          const laterales =
            effectiveNet === 'rci'
              ? candidatosTeeDibujo(
                  { ...liveGuide, net: effectiveNet, tipo: 'ramal', piso },
                  eng.ramales,
                  dentroDeCaja,
                ).filter((c) => c.tronco.id === liveGuide.id)
              : [];
          const aproxPunta = Math.max(3, 20 / (eng.zoom || 1));
          // Un único contacto pegado a la punta puede ser una prolongación con sobrante.
          const esExcedenteDeLlegada =
            laterales.length === 1 &&
            [liveGuide.pts[0], liveGuide.pts.at(-1)!].some(
              ([x, y]) =>
                Math.hypot(x - laterales[0].punto[0], y - laterales[0].punto[1]) <= aproxPunta,
            );
          const omitirLateral =
            laterales.length > 0 && !esExcedenteDeLlegada
              ? (id: string, [x, y]: [number, number]) =>
                  laterales.some(
                    ({ rama, punto }) =>
                      rama.id === id && Math.hypot(x - punto[0], y - punto[1]) < 0.5,
                  )
              : undefined;
          const cruceEstricto = findGuideCrossing(eng, liveGuide, effectiveNet, omitirLateral);
          const crossing =
            cruceEstricto ?? findGuideNearCrossing(eng, liveGuide, effectiveNet, omitirLateral);
          let host = eng.ramales.find((r) => r.id === crossing?.ramalId);
          let { pts: guidePts } = resolveRamalEndsFromGuide(
            eng,
            liveGuide,
            crossing,
            !!(cruceEstricto && host && anclaTeeEnTronco(host, cruceEstricto.point)),
          );
          if (effectiveNet === 'rci') {
            /* ROCE de laterales ANTES del recorte (como el dibujo libre): el trazo se
             * desplaza para pasar EXACTO por las puntas ajenas que lo tocan a mitad de
             * cuerpo — sin esto el recorte corta en el primer lateral y las demás
             * uniones ni se clasifican (orig. usuario 2026-12-10). */
            const tmp = {
              id: '__guia_rci__',
              net: effectiveNet,
              tipo: 'ramal',
              padre: null,
              piso,
              pts: guidePts.map((p) => [p[0], p[1]] as [number, number]),
              totalL: 0,
            } as unknown as PlanoRamal;
            ajustarExtremosRci(eng, tmp, { soloRoce: true });
            guidePts = tmp.pts.map((p) => [p[0], p[1]] as [number, number]);
          }
          // RECORTE: si la guía atraviesa un ramal de su red ANTES del cruce elegido, el ramal
          // nuevo se corta en ese primer cruce (mismo criterio que finishRamal: el excedente
          // nunca se rechaza, se recorta y la unión se forma ahí).
          let hostAngOverride: number | null = null;
          {
            const recorte = recortarEnPrimerCruce(guidePts, eng.ramales, effectiveNet, {
              piso,
              dentroDeCaja,
            });
            if (recorte.invalido) {
              eng.triggerAlert(
                'Conexión no permitida',
                'La línea guía se cruza con otro ramal demasiado cerca de su inicio: sepárala del trazo existente.',
              );
              return;
            }
            if (recorte.cortado) {
              guidePts = recorte.pts;
              host = eng.ramales.find((r) => r.id === recorte.cruce?.ramalId);
              const angs = host ? getPadreHostAngles(host, guidePts[guidePts.length - 1]) : [];
              hostAngOverride = angs[0] ?? null;
            }
          }
          // Validación relativa si la guía cruza un ramal (ítem 4): host a 30° + guía a 120° es 90° relativa válida.
          const snapOn = (eng as unknown as { snapMode?: boolean }).snapMode ?? true;
          const hostAng = hostAngOverride ?? (crossing ? crossing.angle : null);
          const terminarConversion = (ramal: PlanoRamal) => {
            if (effectiveNet === 'rci') {
              const uniones = clasificarUnionesRci(
                ramal,
                eng.ramales,
                dentroDeCaja,
                Math.max(0.5, 20 / (eng.zoom || 1)),
              ).filter((u) => u.candidatos.some((c) => c.tronco.id === ramal.id));
              aplicarUnionesRci(eng, ramal, uniones);
            }
            eng.guideLines = eng.guideLines.filter((g) => g.id !== guide.id);
            eng.selId = ramal.id;
            if (ctx.selElement?.id === guide.id) ctx.setSelElement(null);
            eng._emitSelect(ramal);
            eng._markDirty();
            eng.render();
            ctx.setContextMenuState(null);
          };
          const llegada = guidePts[guidePts.length - 1];
          // Un extremo libre admite prolongar el mismo ramal, incluso en línea recta.
          const tocaPunta =
            host &&
            [host.pts[0], host.pts.at(-1)!].some(
              ([x, y]) => Math.hypot(x - llegada[0], y - llegada[1]) < 0.5,
            );
          if (
            effectiveNet === 'rci' &&
            tocaPunta &&
            mergeExtensionPorExtremoConFallback(eng, {
              net: effectiveNet,
              tipo: 'ramal',
              padre: null,
              pts: guidePts,
              totalL: calculateRamalLength(guidePts, eng),
            })
          ) {
            const extendido = eng.ramales.find((r) => r.id === eng.selId)!;
            autoSplitJunctionAndSumFlow(eng, extendido);
            terminarConversion(extendido);
            return;
          }
          // Corrección fina de la llegada (±7.5°) antes de validar: una guía freehand llega a
          // 44.3° y la validación exige exactitud — se corrige el desfase en vez de alertar.
          if (hostAng !== null) {
            const snapped = snapGuideArrivalToHost(guidePts, hostAng, effectiveNet, 'ramal');
            if (!snapped) {
              eng.triggerAlert(
                'Ángulo no permitido',
                guideAngleAlertMessage(effectiveNet, 'ramal'),
              );
              return;
            }
            guidePts = snapped;
          }
          // Validación de guía: SOLO el segmento de LLEGADA, relativo al trazo cruzado — el
          // ajuste a 45°/90° garantiza ese ángulo y el doblez interior del resto de la guía es
          // decisión del usuario (la regla absoluta de checkRamalAngles bloqueaba conversiones
          // legítimas de guías ajustadas con alerta "Ángulo no permitido").
          const arrivalSeg: [number, number][] =
            guidePts.length >= 2
              ? [guidePts[guidePts.length - 2], guidePts[guidePts.length - 1]]
              : guidePts.slice(0, 2);
          const pStart = guidePts[0];
          const pEnd = guidePts[guidePts.length - 1];
          const ramalAngleOk =
            hostAng !== null
              ? isGuideRelativeAngleValid(
                  arrivalSeg[0],
                  arrivalSeg[1],
                  hostAng,
                  effectiveNet,
                  'ramal',
                  snapOn,
                )
              : checkRamalAngles(guidePts, effectiveNet, 'ramal', snapOn);
          if (!ramalAngleOk) {
            eng.triggerAlert('Ángulo no permitido', guideAngleAlertMessage(effectiveNet, 'ramal'));
            return;
          }
          const pfx = NETS.find((n) => n.id === effectiveNet)?.lbl || 'R';
          const cnt = allocNetNumber(eng, effectiveNet, 'ramal', (n) =>
            eng.ramales.some((r) => r.id === `${pfx}${n}` || r.label === `${pfx}${n}`),
          );
          const ramId = `${pfx}${cnt}`;
          const newRamal: PlanoRamal = {
            id: ramId,
            net: effectiveNet,
            tipo: 'ramal',
            padre: null,
            pts: guidePts.map((p) => [p[0], p[1]] as [number, number]),
            totalL: +calculateRamalLength(guidePts, eng).toFixed(3),
            label: ramId,
            ini: '',
            fin: '',
            piso,
            dz: '',
            uc: 0,
            // Ítem 1: etiqueta en el punto medio del trazo REAL [pStart,pEnd] con el ángulo de
            // su primer segmento (igual que los ramales manuales: labelOffset 0 + _firstSegmentAngle)
            // — el gap perpendicular del render queda justo arriba del trazo. Antes usaba el
            // ángulo de la guía original sin reordenar, que quedaba 180° fuera cuando el cruce
            // invertía pStart/pEnd, tirando la etiqueta al lado opuesto del trazo.
            labelX: (pStart[0] + pEnd[0]) / 2,
            labelY: (pStart[1] + pEnd[1]) / 2,
            labelAngle: _firstSegmentAngle(guidePts),
            // Mismo material que el ramal cruzado por la guía (o el default de la red), igual
            // que finishRamal — sin esto la etiqueta del canvas salía sin material.
            material: host?.material || eng._ramalDefaults?.material || '',
            // Red vent: nace en 2" como los trazos dibujados a mano (orig. usuario).
            diametro: effectiveNet === 'vent' ? '2"' : '',
            pendiente: 2,
            bloqueado: false,
            // Sin glifos de accesorio en los dobleces internos: los codos dibujados son parte
            // del trazo de la guía (mismo flag que los tributarios creados desde guía).
            _sinAccMedInterior: true,
          };
          // Orientación como en el trazo manual (orig. usuario): en presión (af/ac/gas/rci) el
          // ramal SALE de la unión — se dibuja del tronco hacia afuera — mientras san/ll drenan
          // HACIA la conexión. `resolveRamalEndsFromGuide` deja el cruce al final (pensado para
          // san/ll); en presión eso dejaba el ramal ENTRANDO a la T y el motor abría el modal
          // "Sentido del tramo nuevo" (regla 5) en vez de resolverlo. Aquí se voltea en silencio,
          // antes del split, igual que el sentido de un ramal dibujado a mano.
          if (debeVoltearRamalDeGuia(eng, newRamal.pts, effectiveNet)) {
            flipRamalFlow(newRamal);
          }
          // El flip invierte pts (san/ll/vent) — el labelAngle quedó calculado ANTES del flip y
          // sale 180° fuera; el gap perpendicular del render empujaba la caja HACIA el trazo en
          // vez de alejarla (orig. usuario: etiqueta solapada "en ocasiones").
          newRamal.labelAngle = _firstSegmentAngle(newRamal.pts);
          // Misma validación de dirección que un ramal terminado a mano (orig. usuario): la
          // guía puede entrar en contraria del ramal que cruza — se bloquea con alerta y la
          // guía se conserva para reposicionarla.
          const flowErr = ramalFlowDirectionCheck(eng, newRamal, [], 0.5);
          if (flowErr) {
            eng.triggerAlert('Dirección de flujo incorrecta', flowErr);
            ctx.setContextMenuState(null);
            return;
          }
          if (effectiveNet === 'rci') {
            /* Mismo ajuste de puntas que el dibujo libre (finishRamal): los extremos a
             * ≤20-40/zoom px del cuerpo se apoyan EXACTOS en él y el roce desplaza este
             * trazo para pasar por las puntas ajenas que lo tocan a mitad de cuerpo. Sin
             * esto, clasificar (0,5 px) no veía esas uniones: ni split ni símbolo de tee
             * (orig. usuario 2026-12-10, caso RRCI9 largo con laterales). */
            ajustarExtremosRci(eng, newRamal, { soloRoce: true });
            /* Fusión por extremo: la llegada puede quedar a ≤30/zoom px de una punta libre
             * cuando el roce desplazó el trazo (laterales exactos, llegada corrida unos px)
             * — se fusiona si además NO está sobre el cuerpo de ese ramal (una llegada a
             * 10 px del extremo pero SOBRE el cuerpo es tee interior, no fusión). */
            const pxPorMG =
              newRamal.totalL && newRamal.totalL > 0
                ? newRamal.pts.reduce(
                    (s, p, i) =>
                      i === 0
                        ? 0
                        : s +
                          Math.hypot(p[0] - newRamal.pts[i - 1][0], p[1] - newRamal.pts[i - 1][1]),
                    0,
                  ) / newRamal.totalL
                : 0;
            const tolFinG = Math.max(0.5, 30 / (eng.zoom || 1), 0.3 * pxPorMG);
            const tocaPuntaExacta = eng.ramales.some(
              (o) =>
                o.id !== newRamal.id &&
                o.net === effectiveNet &&
                !!o.pts &&
                o.pts.length >= 2 &&
                [o.pts[0], o.pts.at(-1)!].some((ep) =>
                  [newRamal.pts[0], newRamal.pts.at(-1)!].some(
                    (np) =>
                      Math.hypot(ep[0] - np[0], ep[1] - np[1]) <= tolFinG &&
                      distToPolyline(np, o.pts!) > 0.5,
                  ),
                ),
            );
            if (
              tocaPuntaExacta &&
              mergeExtensionPorExtremoConFallback(eng, { ...newRamal, id: '' } as never)
            ) {
              const extendido = eng.ramales.find((r) => r.id === eng.selId)!;
              autoSplitJunctionAndSumFlow(eng, extendido);
              terminarConversion(extendido);
              return;
            }
          }
          eng.ramales.push(newRamal);
          // El ramal puede tocar un anfitrión por cada extremo. Procesar ambos puntos.
          (eng as unknown as { _guideTributary: boolean })._guideTributary = true;
          const blocked = autoSplitJunctionAndSumFlow(eng, newRamal);
          (eng as unknown as { _guideTributary: boolean })._guideTributary = false;
          if (blocked) {
            // Conexión bloqueada (ramal sobre tributario): retirar el ramal recién creado y
            // conservar la guía para que el usuario la reposicione.
            eng.ramales = eng.ramales.filter((x) => x.id !== newRamal.id);
            eng.render();
            ctx.setContextMenuState(null);
            return;
          }
          // Igual que un ramal terminado a mano (finishRamal): asociar extremos a bajantes
          // (alimentaIds/recibeDeIds + ini/fin) — sin esto el trazo quedaba suelto: sin
          // checks en paneles, sin UDs heredadas y sin espejo de salida.
          {
            const assoc = asociarRamalABajantes(eng, newRamal, false);
            if (assoc.alert) eng.triggerAlert(assoc.alert.title, assoc.alert.msg);
            if (assoc.rejected) {
              eng.ramales = eng.ramales.filter((x) => x.id !== newRamal.id);
              eng.render();
              ctx.setContextMenuState(null);
              return;
            }
          }
          // Codo de segmentos (arco) en la esquina L del ramal creado desde guía — antes del
          // _markDirty para que el snapshot del historial lo incluya (redo lo restaura).
          resolveGuideJunctionAccessory(eng, newRamal.id);
          terminarConversion(newRamal);
        }}
        className="dcm-action-btn"
      >
        + Crear ramal a partir de línea guía
      </button>
      {tCross ? (
        // Ítem 1.3: la guía atraviesa el extremo de un ramal → se divide en DOS tributarios
        // (uno por cada lado del cruce), heredando la nomenclatura del ramal padre. La guía
        // original se elimina al final.
        <button
          type="button"
          onClick={() => {
            const eng = ctx.engineRef.current;
            if (!eng) return;
            const liveGuide = eng.guideLines.find((g) => g.id === guide.id) || guide;
            const crossing = findGuideTCrossing(eng.ramales, liveGuide, effectiveNet);
            if (!crossing) return;
            const padre = eng.ramales.find((r) => r.id === crossing.ramalId);
            // Misma red restringida que la visibilidad del botón (ver tCross arriba)
            if (!padre || (padre.net !== 'af' && padre.net !== 'ac' && padre.net !== 'gas')) return;
            // Ítem 2: cada lado del cruce aporta su polyline recortada (L/U → dos tributarios
            // multisegmento, uno por lado).
            const gpts = (liveGuide.pts || []).map((p) => [p[0], p[1]] as [number, number]);
            const { sideA, sideB } = guidePolylineSide(gpts, [
              crossing.point[0],
              crossing.point[1],
            ]);
            const viaA = sideA.slice(1, sideA.length - 1);
            const lastB = sideB[sideB.length - 1];
            const viaB = sideB.slice(1, sideB.length - 1).reverse();
            const base = uniqRamalId();
            const t1 = buildTribFromGuide(
              eng,
              padre,
              crossing.point,
              [sideA[0][0], sideA[0][1]],
              base + '_a',
              viaA,
            );
            if (!t1) return;
            const t2 = buildTribFromGuide(
              eng,
              padre,
              crossing.point,
              [lastB[0], lastB[1]],
              base + '_b',
              viaB,
            );
            if (!t2) {
              // El cruce es extremo-con-extremo, así que autoSplit no partió al padre — basta
              // con quitar el primero para no dejar el estado a medias.
              eng.ramales = eng.ramales.filter((r) => r.id !== t1.id);
              return;
            }
            eng.guideLines = eng.guideLines.filter((g) => g.id !== guide.id);
            eng.selId = t2.id;
            if (ctx.selElement?.id === guide.id) ctx.setSelElement(null);
            eng._emitSelect(t2);
            eng.render();
            eng._markDirty();
            ctx.setContextMenuState(null);
          }}
          className="dcm-action-btn"
        >
          + Crear tributarios a partir de línea guía
        </button>
      ) : effectiveNet !== 'rci' ? (
        // rci NO tiene tributarios (doctrina): el botón singular desaparece en esa red.
        <button
          type="button"
          onClick={() => {
            const eng = ctx.engineRef.current;
            if (!eng) return;
            const liveGuide = eng.guideLines.find((g) => g.id === guide.id) || guide;
            const crossing = findGuideCrossing(eng, liveGuide, effectiveNet);
            if (!crossing) {
              eng.triggerAlert(
                'Sin cruce con ramal',
                'La línea guía no cruza ningún ramal. Dibújala sobre un ramal existente para crear un tributario que conecte a él.',
              );
              return;
            }
            const padre = eng.ramales.find((r) => r.id === crossing.ramalId);
            if (!padre) return;
            // Mismo anclaje que "Crear ramal" (resolveRamalEndsFromGuide): lado lejano
            // orientado hacia el cruce, extremo anclado al punto exacto (con snap al vértice
            // del host SOLO si el cruce cae cerca de él — a mitad de cuerpo el anclaje es
            // exacto donde la guía tocó el trazo). Ítem 2: el tributario toma esa polyline
            // completa con sus vértices.
            const { pts: tribPts } = resolveRamalEndsFromGuide(eng, liveGuide, crossing);
            const freeEnd: [number, number] = [tribPts[0][0], tribPts[0][1]];
            const via: [number, number][] = tribPts
              .slice(1, -1)
              .map((p) => [p[0], p[1]] as [number, number]);
            const crossPt: [number, number] = [
              tribPts[tribPts.length - 1][0],
              tribPts[tribPts.length - 1][1],
            ];
            const trib = buildTribFromGuide(eng, padre, crossPt, freeEnd, uniqRamalId(), via);
            if (!trib) return;
            eng.guideLines = eng.guideLines.filter((g) => g.id !== guide.id);
            eng.selId = trib.id;
            if (ctx.selElement?.id === guide.id) ctx.setSelElement(null);
            eng._emitSelect(trib);
            eng.render();
            // Codo de segmentos (arco 90°) en la esquina L del tributario creado desde guía —
            // antes del _markDirty para que el snapshot del historial lo incluya (redo lo restaura).
            resolveGuideJunctionAccessory(eng, trib.id);
            eng._markDirty();
            ctx.setContextMenuState(null);
          }}
          className="dcm-action-btn"
        >
          + Crear tributario a partir de línea guía
        </button>
      ) : null}
      {/* MURO (red rci, ped. usuario): la guía marcada esMuro participa en la verificación de
          distancia de ramales a muros (checks RCI). Toggle sobre el elemento vivo. */}
      {effectiveNet === 'rci' && (
        <button
          type="button"
          onClick={() => {
            const eng = ctx.engineRef.current;
            if (!eng) return;
            const vivo = eng.guideLines.find((g) => g.id === guide.id);
            if (!vivo) return;
            vivo.esMuro = !vivo.esMuro;
            eng.render();
            eng._markDirty();
            ctx.setSelElement?.({ ...ctx.selElement } as never);
            ctx.setContextMenuState(null);
          }}
          className="dcm-action-btn"
        >
          {guide.esMuro ? 'Quitar muro' : 'Definir como muro'}
        </button>
      )}
    </div>
  );
}
