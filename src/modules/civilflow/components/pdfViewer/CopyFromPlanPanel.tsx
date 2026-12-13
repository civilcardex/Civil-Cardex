/** Panel "Copiar desde otro plano": elige piso origen, tipos de elemento (ramales, bajantes...) y trae el dibujo al piso actual. Ej: replicar la red af (Agua Fria) del Piso 1 en el Piso 2 con un clic, sin redibujar. */
import { memo, useCallback, useMemo, useState } from 'react';
import { ModalOverlay } from '../../../../components/shared/ModalShell.tsx';
import { devError } from '../../../../utils/devError.ts';
import { origenDePlan } from '../../utils/crossFloorStorage.ts';
import { pisoLbl } from '../../constants';
import { loadFromStorage, saveTrazosToDB } from '../../services/storageService.ts';
import { copyDrawingFromPlan, type CopyOpciones } from '../../utils/copyPlan/index.ts';
import {
  alternarTipo,
  estadoSeleccionRed,
  fijarSeleccionRed,
  nivelDePlano,
  origenTieneFantasmas,
  otrosPlanes,
  parseSrcPlanData,
  redesDisponibles,
  seleccionesDeCopia,
  seleccionPideModalFantasmas,
  tiposParaRed,
  type SrcPlanData,
} from '../../utils/copyPlan/copyPlanSelection.ts';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoNet } from '../../lib/PlanoEngine/PlanoState.ts';
import type { Piso } from '../../lib/shared/projectTypes.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
const CopyFromPlanPanel_S1: React.CSSProperties = {
  width: '100%',
  padding: '4px 6px',
  background: '#1a1c21',
  border: '1px solid #3a494a',
  borderRadius: 3,
  color: '#e2e2e8',
  fontSize: 12,
  fontFamily: "'Geist',monospace",
  cursor: 'pointer',
};
const CopyFromPlanPanel_S2: React.CSSProperties = {
  maxHeight: 160,
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  background: '#181a1e',
  borderRadius: 3,
  padding: '4px 0',
  border: '1px solid rgba(0,220,229,.08)',
};
const CopyFromPlanPanel_S3: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  cursor: 'pointer',
  fontSize: 12,
  fontFamily: "'Geist',monospace",
  color: '#c8c8d0',
  padding: '2px 2px',
  borderRadius: 2,
  userSelect: 'none',
};
const CopyFromPlanPanel_S4: React.CSSProperties = {
  fontFamily: "'Geist',monospace",
  fontSize: 12,
  marginBottom: 6,
  textTransform: 'uppercase',
  letterSpacing: 1.5,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  userSelect: 'none',
  fontWeight: 600,
  transition: 'color .15s',
};
const CopyFromPlanPanel_S5: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 5,
  cursor: 'pointer',
  fontSize: 12,
  userSelect: 'none',
  padding: '1px 2px',
  borderRadius: 2,
  transition: 'background .1s',
};
const CopyFromPlanPanel_S6: React.CSSProperties = {
  flex: 1,
  padding: '6px 0',
  border: 'none',
  borderRadius: 3,
  fontSize: 12,
  fontFamily: "'Geist',monospace",
  fontWeight: 700,
  letterSpacing: 1,
  transition: 'all .15s',
};

const NET_OPTIONS = [
  { id: 'ramal', label: 'Ramales' },
  { id: 'tributario', label: 'Tributarios' },
  { id: 'bajante', label: 'Bajantes' },
  { id: 'montante', label: 'Montantes' },
  { id: 'contador', label: 'Contadores' },
  { id: 'calentador', label: 'Calentadores' },
  { id: 'red_publica', label: 'Red pública' },
];

interface CopyFromPlanPanelProps {
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  currentId: string | number | undefined;
  currentIdRef: React.MutableRefObject<string | number | undefined>;
  planosCtx: { plans: PlanItem[] };
  pisos: Piso[];
  visibleNets: PlanoNet[];
}

function CopyFromPlanPanel_({
  engineRef,
  currentId,
  currentIdRef,
  planosCtx,
  pisos,
  visibleNets,
}: CopyFromPlanPanelProps) {
  const [open, setOpen] = useState(false);
  const [srcPlanId, setSrcPlanId] = useState<string | null>(null);
  const [netSelections, setNetSelections] = useState<Record<string, Set<string>>>({});
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  // Modal de fantasmas: false = cerrado; si el origen tiene fantasmas se pregunta qué copiar.
  const [fantModal, setFantModal] = useState(false);
  const [fantPick, setFantPick] = useState<'fantasmas' | 'originales' | 'ambos'>('ambos');

  const currentNivel = useMemo(
    () => nivelDePlano(planosCtx.plans, currentId || currentIdRef.current),
    [planosCtx.plans, currentId, currentIdRef],
  );

  const otherPlans = useMemo(
    () => otrosPlanes(planosCtx.plans, currentId || currentIdRef.current, currentNivel),
    [planosCtx.plans, currentId, currentIdRef, currentNivel],
  );

  const srcPlan = useMemo(
    () => otherPlans.find((p) => String(p.id) === srcPlanId),
    [otherPlans, srcPlanId],
  );

  const srcPlanData = useMemo((): SrcPlanData | null => {
    if (!srcPlanId) return null;
    const raw = loadFromStorage(`trazos_${srcPlanId}`, null);
    if (!raw) return null;
    return parseSrcPlanData(raw);
  }, [srcPlanId]);

  // ¿El piso origen tiene bajantes FANTASMA entre pisos? Marcador real = `isFantasma`
  // (el mismo de render/selección/borrado). Antes se detectaba con direccion 'sube' — los
  // montantes SIEMPRE fluyen 'sube' (la asociación entre pisos lo fuerza) y cualquier
  // bajante puede fluir hacia arriba → el modal salía sin haber fantasmas (orig. usuario).
  const origenConFantasmas = useMemo(() => origenTieneFantasmas(srcPlanData), [srcPlanData]);

  const availableNets = useMemo(
    () => redesDisponibles(srcPlanData, visibleNets),
    [srcPlanData, visibleNets],
  );

  const getTiposForNet = useCallback(
    (netId: string) => tiposParaRed(srcPlanData, netId),
    [srcPlanData],
  );

  const handleNetToggle = useCallback((netId: string, tipoId: string) => {
    setNetSelections((prev) => alternarTipo(prev, netId, tipoId));
  }, []);

  const handleToggleAllForNet = useCallback(
    (netId: string, checked: boolean) => {
      const tipos = checked ? getTiposForNet(netId) : new Set<string>();
      setNetSelections((prev) => fijarSeleccionRed(prev, netId, checked, tipos));
    },
    [getTiposForNet],
  );

  const doCopy = useCallback(
    async (modo: CopyOpciones['fantasmas']) => {
      const eng = engineRef.current;
      const targetId = currentId || currentIdRef.current || '';
      if (!eng || !targetId || !srcPlanId || Object.keys(netSelections).length === 0) return;

      setFeedback(null);
      setBusy(true);
      try {
        const selections = seleccionesDeCopia(netSelections);

        const result = copyDrawingFromPlan(
          eng,
          String(targetId),
          srcPlanId,
          selections,
          {
            // Alineación de láminas (mismo punto físico del AutoCAD marcado como origen de
            // calibración en cada piso): sin esto, una lámina desalineada respecto a la del piso
            // origen dejaba la copia a metros de donde debía — cotas distintas entre pisos.
            // Única fuente del origen (meta primero, doc fallback): plans del contexto puede
            // estar vacío durante la restauración async y desactivaba la traslación en silencio.
            origenSrc: origenDePlan(String(srcPlanId)),
            origenDst: origenDePlan(String(targetId)),
          },
          { fantasmas: modo },
        );

        if (result.copied > 0) {
          try {
            const work = eng.saveWork();
            if (work) {
              work.ts = Date.now();
              await saveTrazosToDB(String(targetId), work);
            }
          } catch {
            /* ignore */
          }
          setFeedback({
            ok: true,
            msg: `✓ ${result.copied} elemento${result.copied !== 1 ? 's' : ''} copiado${result.copied !== 1 ? 's' : ''}`,
          });
        } else {
          let msg = 'No se copiaron elementos';
          if (result.skippedNets.length > 0) msg += ': ' + result.skippedNets.join(', ');
          setFeedback({ ok: false, msg });
        }
      } catch (e) {
        devError('[CF-COPIA] error en doCopy:', e);
        setFeedback({ ok: false, msg: 'Error al copiar' });
      } finally {
        setBusy(false);
      }
    },
    [engineRef, srcPlanId, netSelections, currentId, currentIdRef],
  );

  // Con fantasmas en el origen: preguntar qué copiar; sin ellos: copia directa.
  const handleCopy = useCallback(() => {
    // [CF-COPIA] diagnóstico DEV: por qué sale/no sale el modal de fantasmas.
    devError(
      `[CF-COPIA] click COPIAR origen=${String(srcPlanId)} origenConFantasmas=${origenConFantasmas} bajantes=${JSON.stringify(
        (srcPlanData?.bajantes || []).map((b) => ({
          id: b.id,
          direccion: (b as { direccion?: string }).direccion ?? '—',
        })),
      )}`,
    );
    // Modal SIEMPRE que la selección incluya bajantes (orig. usuario): pregunta si copia
    // originales, fantasmas o ambos. Sin bajantes en la selección, copia directo.
    const hayBajantes = seleccionPideModalFantasmas(netSelections);
    if (hayBajantes) {
      setFantPick('ambos');
      setFantModal(true);
      return;
    }
    void doCopy('ambos');
  }, [netSelections, doCopy, origenConFantasmas, srcPlanData?.bajantes, srcPlanId]);

  const hasSelection = Object.keys(netSelections).length > 0;

  if (otherPlans.length === 0) return null;

  const RADIO_ROW: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '6px 8px',
    cursor: 'pointer',
    fontSize: 12.5,
    color: 'var(--txt)',
  };

  return (
    <div
      style={{
        padding: '10px 12px 8px',
        borderBottom: '1px solid #3a494a',
        background: open
          ? 'linear-gradient(180deg, rgba(0,220,229,.04) 0%, transparent 100%)'
          : 'transparent',
        borderLeft: open ? '2px solid #00dce5' : '2px solid transparent',
        transition: 'background .2s, border-color .2s',
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        style={{
          ...CopyFromPlanPanel_S4,
          color: open ? '#00dce5' : '#849495',
          background: 'none',
          border: 'none',
          padding: 0,
          width: '100%',
          textAlign: 'left',
          font: 'inherit',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 10.5 }}>
          Copiar elementos
        </span>
        <span
          style={{
            fontSize: 12,
            color: open ? '#00dce5' : '#5a7a7a',
            padding: '1px 5px',
            borderRadius: 3,
            background: open ? 'rgba(0,220,229,.12)' : 'transparent',
            transition: 'color .15s, background-color .15s',
          }}
        >
          {open ? '▼' : '▶'}
        </span>
      </button>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
          <select
            value={srcPlanId || ''}
            aria-label="Seleccionar plano de origen"
            onChange={(e) => {
              setSrcPlanId(e.target.value || null);
              setNetSelections({});
              setFeedback(null);
            }}
            style={CopyFromPlanPanel_S1}
          >
            <option value="">— Seleccionar origen —</option>
            {otherPlans.map((p) => {
              const piso = pisos.find((s) => String(s.n) === String(p.nivel));
              return (
                <option key={p.id} value={p.id}>
                  {piso ? pisoLbl(piso.n) : `Nv. ${p.nivel}`} — {p.name || p.id}
                </option>
              );
            })}
          </select>

          {srcPlan && availableNets.length > 0 && (
            <div style={CopyFromPlanPanel_S2}>
              {availableNets.map((net) => {
                const tipos = getTiposForNet(net.id);
                const selTipos = netSelections[net.id] || new Set();
                const { allSelected, someSelected } = estadoSeleccionRed(tipos, selTipos);

                return (
                  <div
                    key={net.id}
                    style={{
                      borderBottom: '1px solid rgba(58,73,74,.3)',
                      padding: '3px 6px',
                    }}
                  >
                    <label style={CopyFromPlanPanel_S3}>
                      <input
                        type="checkbox"
                        checked={allSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = someSelected;
                        }}
                        onChange={() => handleToggleAllForNet(net.id, !allSelected)}
                        style={{ accentColor: net.col }}
                      />
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          display: 'inline-block',
                          background: net.col,
                          flexShrink: 0,
                          boxShadow: someSelected ? `0 0 6px ${net.col}` : 'none',
                        }}
                      />
                      <span style={{ color: '#c8c8d0', fontWeight: 400 }}>{net.name}</span>
                    </label>

                    {tipos.size > 0 && (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 1,
                          padding: '2px 0 2px 22px',
                        }}
                      >
                        {NET_OPTIONS.filter((opt) => tipos.has(opt.id)).map((opt) => (
                          <label
                            key={opt.id}
                            style={{
                              ...CopyFromPlanPanel_S5,
                              color: selTipos.has(opt.id) ? '#d0d0e0' : '#7a8a8a',
                              background: selTipos.has(opt.id)
                                ? 'rgba(255,255,255,.03)'
                                : 'transparent',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={selTipos.has(opt.id)}
                              onChange={() => handleNetToggle(net.id, opt.id)}
                              style={{ accentColor: net.col }}
                            />
                            {opt.label}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {srcPlan && availableNets.length === 0 && (
            <div
              style={{
                fontSize: 12,
                color: '#6b8cae',
                padding: '6px 8px',
                background: '#181a1e',
                borderRadius: 3,
                textAlign: 'center',
              }}
            >
              El plano origen no tiene datos de redes
            </div>
          )}

          {feedback && (
            <div
              style={{
                fontSize: 12,
                fontFamily: "'Geist',monospace",
                padding: '4px 6px',
                borderRadius: 3,
                background: feedback.ok ? 'rgba(45,125,70,.15)' : 'rgba(220,50,50,.15)',
                color: feedback.ok ? '#4ade80' : '#f87171',
                textAlign: 'center',
              }}
            >
              {feedback.msg}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <button
              type="button"
              onClick={handleCopy}
              disabled={!hasSelection || busy}
              style={{
                ...CopyFromPlanPanel_S6,
                background:
                  hasSelection && !busy ? 'linear-gradient(135deg, #1a8a4e, #2dbb6a)' : '#2a2d32',
                color: hasSelection && !busy ? '#fff' : '#5a5d62',
                cursor: hasSelection && !busy ? 'pointer' : 'default',
                boxShadow: hasSelection && !busy ? '0 1px 6px rgba(26,138,78,.4)' : 'none',
                textShadow: hasSelection && !busy ? '0 1px 2px rgba(0,0,0,.3)' : 'none',
              }}
              onMouseEnter={(e) => {
                if (hasSelection && !busy) e.currentTarget.style.filter = 'brightness(1.2)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.filter = 'none';
              }}
            >
              {busy ? '⌛ Copiando…' : 'COPIAR'}
            </button>
          </div>
        </div>
      )}

      {/* ModalOverlay (dialog nativo, top layer): monta SOLO con fantModal (antes era un
          portal SIEMPRE montado con display toggle — el dialog no lo necesita). CAMBIO de
          comportamiento aceptado: click-fuera ahora también cierra; Escape antes se
          manejaba con listener manual, hoy lo da el evento cancel nativo del dialog. */}
      {fantModal && (
        <ModalOverlay onClose={() => setFantModal(false)} ariaLabel="Qué copiar con fantasmas">
          <div
            style={{
              background: 'var(--bg2)',
              color: 'var(--txt)',
              border: '1px solid var(--line)',
              borderRadius: 8,
              padding: 16,
              minWidth: 300,
              boxShadow: '0 8px 32px rgba(0,0,0,.5)',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
              El piso origen tiene bajantes fantasmas entre pisos
            </div>
            <div style={{ fontSize: 12, color: 'var(--txt2)', marginBottom: 8 }}>
              ¿Qué deseas copiar al piso actual?
            </div>
            <label style={RADIO_ROW}>
              <input
                type="radio"
                name="fant-copia"
                checked={fantPick === 'fantasmas'}
                onChange={() => setFantPick('fantasmas')}
              />
              Solo fantasmas
            </label>
            <label style={RADIO_ROW}>
              <input
                type="radio"
                name="fant-copia"
                checked={fantPick === 'originales'}
                onChange={() => setFantPick('originales')}
              />
              Solo originales
            </label>
            <label style={RADIO_ROW}>
              <input
                type="radio"
                name="fant-copia"
                checked={fantPick === 'ambos'}
                onChange={() => setFantPick('ambos')}
              />
              Ambos
            </label>
            <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => setFantModal(false)}
                style={{
                  padding: '5px 12px',
                  borderRadius: 4,
                  border: '1px solid var(--line)',
                  background: 'transparent',
                  color: 'var(--txt2)',
                  cursor: 'pointer',
                  fontSize: 12,
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setFantModal(false);
                  void doCopy(fantPick);
                }}
                style={{
                  padding: '5px 12px',
                  borderRadius: 4,
                  border: 'none',
                  background: 'linear-gradient(135deg, #1a8a4e, #2dbb6a)',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                Copiar
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}
    </div>
  );
}

export const CopyFromPlanPanel = memo(CopyFromPlanPanel_);
