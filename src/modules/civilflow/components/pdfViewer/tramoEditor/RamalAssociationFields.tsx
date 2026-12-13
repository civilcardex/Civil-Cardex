import { bajanteLabel } from '../../../utils/accessoryAbbreviations.ts';
import { splitPtr } from '../../../utils/keys.ts';
import { puedeConectarRamalABajante, esCaja } from '../../../lib/PlanoEngine/bajanteRules.ts';
import { esVertical } from '../../../lib/PlanoEngine/nodeTypes.ts';
import { camposAsocManual } from '../../../lib/PlanoEngine/PlanoEngineSelectionEdit.ts';
import { diamPulgFromLabel } from '../../../utils/diamInchesFromLabel.ts';
import type PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoElement } from '../../../lib/PlanoEngine/PlanoState.ts';
import { CHECK_GRID_STYLE, CHECK_ROW_STYLE, type ProbedElement } from './context.ts';

const MONO_FONT = "'Geist',monospace";

/** Asociaciones del ramal seleccionado: montantes (af (Agua Fria)/ac (Agua Caliente)/gas (Gas)) y bajantes/cajas (san (Sanitaria)/ll (Lluvias)).
 *  Ej: desmarcar limpia el vinculo en ambos lados (recibeDeIds/alimentaIds del otro elemento y ini/fin del ramal). */
export function RamalAssociationFields({
  selElement,
  activeNet,
  engineRef,
  setSelElement,
}: {
  selElement: ProbedElement | null;
  activeNet: string;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  setSelElement: React.Dispatch<React.SetStateAction<PlanoElement | null>>;
}) {
  return (
    <>
      {selElement?.pts &&
        (engineRef.current?.bajantes?.length ?? 0) > 0 &&
        ['af', 'ac', 'gas'].includes(activeNet) && (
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
              Montantes asociados
            </div>
            <div style={CHECK_GRID_STYLE}>
              {(() => {
                // Estado REAL: se lee del motor vivo (no de la copia de la selección) y el
                // marcado sale de las listas del montante — el mismo estado que muestra el
                // menú contextual (misma sección, misma fuente).
                const eng = engineRef.current;
                if (!eng) return null;
                const montantes = eng.bajantes.filter(
                  (b) => b.net === activeNet && b.tipo === 'montante',
                );
                if (montantes.length === 0)
                  return (
                    <div
                      style={{
                        fontSize: 12,
                        color: '#8AB4D6',
                        fontFamily: MONO_FONT,
                        padding: '4px',
                        gridColumn: 'span 2',
                      }}
                    >
                      Sin montantes en esta red
                    </div>
                  );
                // Índice id→bajante del motor: el .find por cada montante de la lista
                // era O(bajantes) por fila de la lista.
                const bajantesPorId = new Map(eng.bajantes.map((x) => [x.id, x] as const));
                return montantes.map((m) => {
                  const vivo = bajantesPorId.get(m.id) || m;
                  const activo =
                    (vivo.recibeDeIds || []).includes(selElement.id) ||
                    (vivo.alimentaIds || []).includes(selElement.id);
                  return (
                    <label key={m.id} style={CHECK_ROW_STYLE}>
                      <input
                        type="checkbox"
                        checked={activo}
                        onChange={(e) => {
                          const e2 = engineRef.current;
                          if (!e2) return;
                          const v = new Map(e2.bajantes.map((x) => [x.id, x] as const)).get(m.id);
                          if (!v) return;
                          e2.updateElementById(
                            m.id,
                            camposAsocManual(v as never, selElement.id, e.target.checked),
                          );
                          e2.render();
                          e2._markDirty();
                          const fresh = new Map(e2.bajantes.map((x) => [x.id, x] as const)).get(
                            selElement.id,
                          );
                          if (fresh) setSelElement({ ...fresh } as never);
                        }}
                        style={{ accentColor: '#F5A623', margin: 0, flexShrink: 0 }}
                      />
                      <span
                        style={{
                          flex: 1,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {m.code || m.id}
                      </span>
                    </label>
                  );
                });
              })()}
            </div>
          </div>
        )}
      {selElement?.pts &&
        (engineRef.current?.bajantes?.length ?? 0) > 0 &&
        ['san', 'll'].includes(activeNet) && (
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
              Bajantes asociados
            </div>
            <div style={CHECK_GRID_STYLE}>
              {(() => {
                const netBajs = (engineRef.current?.bajantes || []).filter(
                  (b) => b.net === activeNet && esVertical(b),
                );
                if (netBajs.length === 0)
                  return (
                    <div
                      style={{
                        fontSize: 12,
                        color: '#8AB4D6',
                        fontFamily: MONO_FONT,
                        padding: '4px',
                        gridColumn: 'span 2',
                      }}
                    >
                      Sin bajantes en esta red
                    </div>
                  );
                return netBajs.map((b) => {
                  // Igual que "Cajas asociadas": el checkbox refleja AMBAS direcciones —
                  // llegada (recibeDeIds) O salida (alimentaIds) — y el desmarque limpia la
                  // que esté. Antes solo miraba recibeDeIds y la salida nunca se marcaba.
                  const isRecibe = (b.recibeDeIds || []).includes(selElement.id);
                  const isAlimenta = (b.alimentaIds || []).includes(selElement.id);
                  // LDesvio (LD_<upperId>, orig. usuario): su bajante asociado es el del
                  // `origenId` — se muestra CHECKEADO (solo lectura; el enlace se gestiona
                  // desde el menú del bajante).
                  const esLd = String(selElement.id || '').startsWith('LD_');
                  const esSuAsociado =
                    esLd &&
                    splitPtr(
                      String((b as unknown as { origenId?: string }).origenId || ''),
                      '',
                    )[1] === String(selElement.id).slice(3);
                  const isAssoc = isRecibe || isAlimenta || esSuAsociado;
                  return (
                    <label key={b.id} style={CHECK_ROW_STYLE}>
                      <input
                        type="checkbox"
                        checked={isAssoc}
                        disabled={esSuAsociado && !isRecibe && !isAlimenta}
                        onChange={(e) => {
                          // Regla central (ítem 1.2): tope de asociaciones ANTES de escribir.
                          if (e.target.checked && !isAssoc) {
                            const check = puedeConectarRamalABajante(b, selElement);
                            if (!check.ok) {
                              if (check.title && check.msg)
                                engineRef.current?.triggerAlert(check.title, check.msg);
                              e.preventDefault();
                              return;
                            }
                          }
                          if (e.target.checked && !isAssoc && b.recibeDeIds.length === 1) {
                            const existing = new Map(
                              (engineRef.current?.ramales || []).map((x) => [x.id, x] as const),
                            ).get(b.recibeDeIds[0]) as unknown as { diametro?: string } | undefined;
                            const cur = selElement as unknown as { diametro?: string };
                            if (existing && existing.diametro && cur.diametro) {
                              const p1 = diamPulgFromLabel(existing.diametro);
                              const p2 = diamPulgFromLabel(cur.diametro);
                              if (p1 > 0 && p2 > 0 && Math.abs(p1 - p2) > 0.01) {
                                engineRef.current?.triggerAlert(
                                  'Diámetros no compatibles',
                                  'Los dos ramales que llegan a un mismo bajante (Y doble) deben tener el mismo diámetro en sus brazos laterales.',
                                );
                                e.preventDefault();
                                return;
                              }
                            }
                          }
                          const newRecibe = e.target.checked
                            ? b.recibeDeIds.includes(selElement.id)
                              ? b.recibeDeIds
                              : [...b.recibeDeIds, selElement.id]
                            : b.recibeDeIds.filter((id: string) => id !== selElement.id);
                          const newAlimenta = e.target.checked
                            ? b.alimentaIds || []
                            : (b.alimentaIds || []).filter((id: string) => id !== selElement.id);
                          engineRef.current?.updateElementById(b.id, {
                            recibeDeIds: newRecibe,
                            alimentaIds: newAlimenta,
                          });
                          if (!e.target.checked) {
                            // Desmarcar una salida también limpia el ini/fin del ramal si apunta
                            // al código del bajante (igual que "Cajas asociadas").
                            const code = b.code || b.id;
                            const ramalUpdates: Record<string, unknown> = {};
                            if ((selElement as unknown as { fin?: string }).fin === code)
                              ramalUpdates.fin = '';
                            if ((selElement as unknown as { ini?: string }).ini === code)
                              ramalUpdates.ini = '';
                            if (Object.keys(ramalUpdates).length)
                              engineRef.current?.updateElementById(selElement.id, ramalUpdates);
                            if (selElement) setSelElement({ ...selElement, ...ramalUpdates });
                          }
                          engineRef.current?.render();
                          engineRef.current?._markDirty();
                        }}
                        style={{ accentColor: '#F5A623', margin: 0, flexShrink: 0 }}
                      />
                      <span style={{ flex: 1, whiteSpace: 'normal', wordBreak: 'break-word' }}>
                        {b.code || b.id}
                      </span>
                    </label>
                  );
                });
              })()}
            </div>
          </div>
        )}
      {selElement?.pts && ['san', 'll'].includes(activeNet) && (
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
            Cajas asociadas
          </div>
          <div style={CHECK_GRID_STYLE}>
            {(() => {
              const cajas = (engineRef.current?.bajantes || []).filter(
                (b) => b.net === activeNet && esCaja(b),
              );
              if (cajas.length === 0)
                return (
                  <div
                    style={{
                      fontSize: 12,
                      color: '#8AB4D6',
                      fontFamily: MONO_FONT,
                      padding: '4px',
                      gridColumn: 'span 2',
                    }}
                  >
                    Sin cajas en esta red
                  </div>
                );
              return cajas.map((c) => {
                // Asociación lógica = la que crea finishRamal: llegada (recibeDeIds + fin del
                // ramal = código de la caja) O salida (alimentaIds + ini) — el checkbox refleja
                // AMBAS direcciones y el desmarque limpia la que esté.
                const isRecibe = (c.recibeDeIds || []).includes(selElement.id);
                const isAlimenta = (c.alimentaIds || []).includes(selElement.id);
                const isAssoc = isRecibe || isAlimenta;
                return (
                  <label key={c.id} style={CHECK_ROW_STYLE}>
                    <input
                      type="checkbox"
                      checked={isAssoc}
                      onChange={(e) => {
                        const code = c.code || c.id;
                        if (e.target.checked) {
                          // Regla central: la caja admite N entradas de ramales/tributarios —
                          // la guard valida red y dirección antes de escribir.
                          const check = puedeConectarRamalABajante(c, selElement, 'recibe');
                          if (!check.ok) {
                            if (check.title && check.msg)
                              engineRef.current?.triggerAlert(check.title, check.msg);
                            e.preventDefault();
                            return;
                          }
                          engineRef.current?.updateElementById(c.id, {
                            recibeDeIds: [...(c.recibeDeIds || []), selElement.id],
                          });
                          engineRef.current?.updateElementById(selElement.id, { fin: code });
                          if (selElement) setSelElement({ ...selElement, fin: code });
                        } else {
                          // Desmarcar = quitar la relación que tenga: llegada y/o salida.
                          engineRef.current?.updateElementById(c.id, {
                            recibeDeIds: (c.recibeDeIds || []).filter((id) => id !== selElement.id),
                            alimentaIds: (c.alimentaIds || []).filter((id) => id !== selElement.id),
                          });
                          const ramalUpdates: Record<string, unknown> = {};
                          if ((selElement as unknown as { fin?: string }).fin === code)
                            ramalUpdates.fin = '';
                          if ((selElement as unknown as { ini?: string }).ini === code)
                            ramalUpdates.ini = '';
                          if (Object.keys(ramalUpdates).length)
                            engineRef.current?.updateElementById(selElement.id, ramalUpdates);
                          if (selElement) setSelElement({ ...selElement, ...ramalUpdates });
                        }
                        engineRef.current?.render();
                        engineRef.current?._markDirty();
                      }}
                      style={{ accentColor: '#F5A623', margin: 0, flexShrink: 0 }}
                    />
                    <span style={{ flex: 1, whiteSpace: 'normal', wordBreak: 'break-word' }}>
                      {bajanteLabel(c, engineRef.current?.nivelActual?.label)}
                    </span>
                  </label>
                );
              });
            })()}
          </div>
        </div>
      )}
    </>
  );
}
