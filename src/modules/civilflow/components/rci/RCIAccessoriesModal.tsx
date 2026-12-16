/** Modal de accesorios del brazo/tramo (patrón accPanel del HTML v1.7.82): cantidades
 *  editables de accesorios típicos NFPA 13 y especiales del catálogo de Entradas, con Leq
 *  unitaria corregida y total en vivo. Al guardar, el caller persiste los conteos con
 *  accManual (ganan sobre los del dibujo al re-extraer). Solo lectura si no hay onGuardar. */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavRci } from './RCIUI.tsx';
import { fmtEs } from '../../lib/rci/fmtEs.ts';
import type { EspAcc } from '../../lib/rci/tables.ts';
import { MATERIALES, detalleAccesoriosBrazo } from '../../utils/rci/RCIRowsModel.ts';
import { AccessoryCountRows } from './AccessoryCountRows.tsx';
import {
  borradorInicial,
  cambiosDesdeBorrador,
  codigosInvalidosDesdeEsp,
  detalleDesdeBorrador,
  type AccChanges,
  type BorradorAccesorios,
  type FilaAccModal,
} from './accessoryDraft.ts';

export type { AccChanges };

const IN: CSSProperties = {
  width: 64,
  fontFamily: 'var(--mono)',
  fontSize: 12,
  padding: '1px 4px',
  borderRadius: 2,
  border: '1px solid var(--line)',
  background: 'var(--bg2)',
  color: 'var(--txt)',
  textAlign: 'center',
};
const BTN: CSSProperties = {
  border: '1px solid var(--acc)',
  borderRadius: 3,
  padding: '3px 12px',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
  background: 'transparent',
  color: 'var(--acc)',
};
const BTN_ON: CSSProperties = { ...BTN, background: 'var(--acc)', color: '#fff' };

export function RciAccessoriesModal({
  titulo,
  contextoTxt,
  vivo,
  fila,
  sistema,
  catEsp,
  esRamal,
  matRed,
  onGuardar,
  onUsarDibujo,
  onCerrar,
}: {
  titulo: string;
  /** Línea de contexto (material · Ø · d int · C); si falta, se arma desde el detalle. */
  contextoTxt?: string;
  /** Estadísticas vivas del último cálculo (Leq/Pérdidas/Q/P…). */
  vivo?: { label: string; valor: string }[];
  fila: FilaAccModal;
  sistema: string;
  catEsp?: EspAcc[];
  /** Muestra el selector «Material solo para este ramal» (solo en ramales). */
  esRamal?: boolean;
  /** Material de la red para la opción por defecto del selector. */
  matRed?: string;
  onGuardar: (cambios: AccChanges) => void;
  /** Vuelve a los accesorios del dibujo (limpia la marca manual). */
  onUsarDibujo?: () => void;
  onCerrar: () => void;
}) {
  const detalle0 = useMemo(
    () => detalleAccesoriosBrazo(fila, sistema, catEsp),
    [fila, sistema, catEsp],
  );
  const { irA } = useNavRci();
  /* «Entradas» del subtítulo de especiales: cierra el panel y va a Entradas → Tubería,
   * donde vive el catálogo de accesorios especiales (TablaEsp). */
  const irEntradas = (): void => {
    onCerrar();
    irA('entradas', 'tuberia');
  };
  /* Único propietario del borrador: cantidades, especiales, Leq adicional y material.
   * Las filas solo editan vía los callbacks de AccessoryCountRows. */
  const [borrador, setBorrador] = useState<BorradorAccesorios>(() =>
    borradorInicial(detalle0, fila),
  );

  const badTokens = codigosInvalidosDesdeEsp(fila.esp);

  const draft = useMemo(
    () => detalleDesdeBorrador(fila, borrador, sistema, catEsp, esRamal),
    [fila, borrador, sistema, catEsp, esRamal],
  );

  const contexto =
    contextoTxt ??
    `${detalle0.mat ?? fila.mat ?? '—'} · Ø ${detalle0.dn ? detalle0.dn : 'auto (se calcula)'}${
      detalle0.idMm !== null ? ` · d int ${fmtEs(detalle0.idMm, 1)} mm` : ''
    } · C = ${detalle0.C ?? '—'}`;

  const guardar = (): void => {
    onGuardar(cambiosDesdeBorrador(fila, borrador, esRamal));
    onCerrar();
  };

  /* Panel lateral DERECHO arrastrable (ped. usuario): fijo a la derecha y movible por su
   * cabecera, para alternar entre el panel y la tabla sin cerrarlo (no bloquea el fondo). */
  const panelRef = useRef<HTMLElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCerrar();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onCerrar]);
  /* Arrastre por DELTA desde el rect inicial + listeners en window: no depende del cambio
   * de anclaje (right→left) ni de la captura sobre la cabecera, así el panel sigue al
   * cursor desde el primer píxel sin saltos (antes saltaba hacia abajo al primer movimiento). */
  const dragStart = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if ((e.target as HTMLElement).closest('button')) return;
    const el = panelRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const startLeft = r.left;
    const startTop = r.top;
    const move = (ev: PointerEvent): void => {
      const w = panelRef.current?.offsetWidth ?? 440;
      const x = Math.min(
        Math.max(0, startLeft + (ev.clientX - startX)),
        Math.max(0, window.innerWidth - w),
      );
      const y = Math.min(
        Math.max(0, startTop + (ev.clientY - startY)),
        Math.max(0, window.innerHeight - 48),
      );
      setPos({ x, y });
    };
    const up = (): void => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  return createPortal(
    <aside
      ref={panelRef}
      aria-label={titulo}
      style={{
        position: 'fixed',
        zIndex: 80,
        width: 440,
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: pos ? `calc(100vh - ${pos.y}px - 12px)` : 'calc(100vh - 88px)',
        overflowY: 'auto',
        left: pos ? pos.x : undefined,
        right: pos ? undefined : 12,
        top: pos ? pos.y : 76,
        background: 'var(--bg1, #15181f)',
        color: 'var(--txt)',
        border: '1px solid var(--line)',
        borderRadius: 8,
        boxShadow: '0 12px 32px rgba(0,0,0,.45)',
        padding: 12,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
        <div
          onPointerDown={dragStart}
          title="Arrastrar el panel"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            cursor: 'grab',
            touchAction: 'none',
            userSelect: 'none',
          }}
        >
          <b style={{ flex: 1 }}>{titulo}</b>
          <button type="button" aria-label="Cerrar" onClick={onCerrar} style={BTN}>
            ×
          </button>
        </div>
        {vivo && vivo.length ? (
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            {vivo.map((v) => (
              <span key={v.label}>
                <span style={{ color: 'var(--txt3)' }}>{v.label}: </span>
                <b>{v.valor}</b>
              </span>
            ))}
          </div>
        ) : null}
        <p style={{ margin: 0, color: 'var(--txt2)' }}>
          {contexto}
          {esRamal ? ' · solo los del brazo; las tees de los rociadores no se cuentan' : ''}
        </p>
        <AccessoryCountRows
          detalle0={detalle0}
          draft={draft}
          counts={borrador.counts}
          espCounts={borrador.espCounts}
          leqOtrosTxt={borrador.leqOtrosTxt}
          badTokens={badTokens}
          onCountChange={(cod, valor) =>
            setBorrador((b) => ({ ...b, counts: { ...b.counts, [cod]: valor } }))
          }
          onEspCountChange={(cod, valor) =>
            setBorrador((b) => ({ ...b, espCounts: { ...b.espCounts, [cod]: valor } }))
          }
          onLeqOtrosChange={(valor) => setBorrador((b) => ({ ...b, leqOtrosTxt: valor }))}
          onIrEntradas={irEntradas}
        />
        {detalle0.dn === '' ? (
          <p style={{ margin: 0, color: 'var(--txt3)' }}>
            Con Ø «Auto» las longitudes se muestran cuando el ramal tiene resultado.
          </p>
        ) : null}
        {esRamal ? (
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span>Material solo para este ramal</span>
            <select
              value={borrador.matSel}
              onChange={(e) => setBorrador((b) => ({ ...b, matSel: e.target.value }))}
              aria-label="Material solo para este ramal"
              style={{ ...IN, width: 200, textAlign: 'left' }}
            >
              <option value="">Igual a la red ({matRed || 'Acero SCH 40'})</option>
              {MATERIALES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
          {onUsarDibujo ? (
            <button
              type="button"
              onClick={onUsarDibujo}
              title="Descarta lo digitado y vuelve a los accesorios detectados del dibujo"
              style={{ ...BTN, marginRight: 'auto' }}
            >
              Usar los del dibujo
            </button>
          ) : null}
          <button type="button" onClick={onCerrar} style={BTN}>
            Cancelar
          </button>
          <button type="button" onClick={guardar} style={BTN_ON}>
            Guardar
          </button>
        </div>
      </div>
    </aside>,
    document.body,
  );
}

export default RciAccessoriesModal;
