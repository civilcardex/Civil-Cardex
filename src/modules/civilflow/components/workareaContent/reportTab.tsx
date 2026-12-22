/** Pestaña «Informe»: resumen del proyecto y verificaciones (izquierda), descargas (debajo) y
 *  configuración de memorias por red (derecha), con vista previa de lo seleccionado.
 *  Ej: una incidencia RCI abre su modal con la norma y «Ir al dato» a la página RCI exacta. */
import { useMemo, useState, useRef } from 'react';
import { ExportCancelada } from '../../utils/exportReportFinal.ts';
import { downloadAnexoPdf } from './reportAnnex.ts';
import { downloadMemoriaFinal, downloadPlanosRed } from './useReportDownloads.ts';
import type { useWorkAreaState } from '../useWorkAreaState.ts';
import { useInfTablas } from './useReportTables.ts';
import { REDES } from '../../constants/uiConfig';
import { RUTA_DE } from '../../utils/rci/RCIRowsModelExtras.ts';
import {
  calcularRedesOcultasExport,
  opcionesRedesPdf,
  tablasDeMemoria,
  tablasMemoriaConRed,
} from './reportSelection.ts';
import { InformeResumen, type RedIncidencias } from './InformeResumen.tsx';
import { IncidenciasModal } from './IncidenciasModal.tsx';
import { MemoriaConfig } from './MemoriaConfig.tsx';
import { MemoriaPreviewModal } from './MemoriaPreviewModal.tsx';
import type { MemoriaTable } from '../../utils/reportExportShared.ts';

type WorkAreaState = ReturnType<typeof useWorkAreaState>;

/** Clave local de las redes/tablas excluidas de memoria y planos (una sola selección). */
const EXCLUIDAS_KEY = 'civilflow_inf_memoria_excluidas_v1';

/** Selección persistida: redes excluidas (planos) y tablas excluidas (`red|título`, memoria). */
interface Exclusiones {
  redes: string[];
  tablas: string[];
}

/** Lee la selección; el formato viejo (array de redes) se migra sin perder nada. */
function leerExclusiones(): Exclusiones {
  try {
    const raw = localStorage.getItem(EXCLUIDAS_KEY);
    if (!raw) return { redes: [], tablas: [] };
    const x = JSON.parse(raw) as unknown;
    if (Array.isArray(x)) return { redes: x as string[], tablas: [] };
    const o = (x || {}) as Partial<Exclusiones>;
    return {
      redes: Array.isArray(o.redes) ? o.redes : [],
      tablas: Array.isArray(o.tablas) ? o.tablas : [],
    };
  } catch {
    return { redes: [], tablas: [] };
  }
}

function persistirExclusiones(e: Exclusiones): void {
  try {
    localStorage.setItem(EXCLUIDAS_KEY, JSON.stringify(e));
  } catch {
    /* la selección sigue viva en memoria */
  }
}

const DL_CHIP_STYLE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '10px 2px',
  borderBottom: '1px solid var(--line)',
  flexWrap: 'wrap',
};
const DL_LABEL_STYLE: React.CSSProperties = {
  flex: 1,
  fontSize: 14,
  fontWeight: 600,
  color: 'var(--txt)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  minWidth: 130,
};
const DL_BTN_STYLE: React.CSSProperties = {
  flexShrink: 0,
  padding: '7px 16px',
  borderRadius: 'var(--r)',
  border: '1px solid var(--line)',
  background: 'var(--bg2)',
  color: 'var(--txt)',
  fontSize: 13,
  fontWeight: 700,
  cursor: 'pointer',
  transition: 'filter .15s',
};

/** Cuerpo de la pestaña Informe: resumen + descargas a la izquierda, configuración a la derecha. */
export function InfTab({ state }: { state: WorkAreaState }) {
  const [memoriaFmt, setMemoriaFmt] = useState<'xlsx' | 'docx' | 'pdf'>('xlsx');
  const [memoriaBusy, setMemoriaBusy] = useState(false);
  const [anexoBusy, setAnexoBusy] = useState(false);
  const [planosBusy, setPlanosBusy] = useState(false);
  /** Red cuyo detalle de incidencias está abierto (null = cerrado). */
  const [detalle, setDetalle] = useState<RedIncidencias | null>(null);
  /** Tablas de la vista previa abierta (null = cerrada). */
  const [preview, setPreview] = useState<MemoriaTable[] | null>(null);
  // Cancelar (orig. usuario): cada descarga en curso muestra su botón; los generadores
  // consultan el flag entre unidades de trabajo y abortan con ExportCancelada.
  const cancelMemoriaRef = useRef(false);
  const cancelPlanosRef = useRef(false);
  const cancelAnexoRef = useRef<AbortController | null>(null);
  // Redes y tablas EXCLUIDAS de memoria y planos: una sola fuente para Descargas y
  // Configuración, persistida por proyecto (sets vacíos = todo incluido).
  const [netsExcluidasPdf, setNetsExcluidasPdf] = useState<Set<string>>(
    () => new Set(leerExclusiones().redes),
  );
  const [excluidasTablas, setExcluidasTablas] = useState<Set<string>>(
    () => new Set(leerExclusiones().tablas),
  );
  const redesOpcionesPdf = useMemo(() => opcionesRedesPdf(state.redes), [state.redes]);
  const tables = useInfTablas(state);
  /** Todas las tablas de la memoria con su red (inventario de selección). */
  const memoriaTodas = useMemo(() => tablasMemoriaConRed(tables), [tables]);
  /** Tablas de memoria por red, sin RCI (RCI se configura por capítulos). */
  const redesTablas = useMemo(() => {
    const m = new Map<string, { id: string; titulo: string }[]>();
    for (const t of memoriaTodas) {
      if (!t.red || t.red === 'rci') continue;
      const arr = m.get(t.red) || [];
      arr.push({ id: `${t.red}|${t.title}`, titulo: t.title });
      m.set(t.red, arr);
    }
    return [...m.entries()].map(([red, tablas]) => ({ red, tablas }));
  }, [memoriaTodas]);
  const aplicarRed = (net: string, incluir: boolean): void => {
    const ids = (redesTablas.find((r) => r.red === net)?.tablas ?? []).map((t) => t.id);
    const nr = new Set(netsExcluidasPdf);
    const nt = new Set(excluidasTablas);
    if (incluir) {
      nr.delete(net);
      for (const id of ids) nt.delete(id);
    } else {
      nr.add(net);
      for (const id of ids) nt.add(id);
    }
    setNetsExcluidasPdf(nr);
    setExcluidasTablas(nt);
    persistirExclusiones({ redes: [...nr], tablas: [...nt] });
  };
  const aplicarTabla = (id: string, incluir: boolean): void => {
    const nt = new Set(excluidasTablas);
    const nr = new Set(netsExcluidasPdf);
    if (incluir) {
      nt.delete(id);
      // Volver a marcar una tabla reactiva su red: si no, la red seguía excluida al exportar.
      nr.delete(id.split('|')[0]);
    } else {
      nt.add(id);
    }
    setNetsExcluidasPdf(nr);
    setExcluidasTablas(nt);
    persistirExclusiones({ redes: [...nr], tablas: [...nt] });
  };
  const aplicarTodo = (incluir: boolean): void => {
    const nr = incluir ? new Set<string>() : new Set(redesOpcionesPdf);
    const nt = incluir
      ? new Set<string>()
      : new Set(redesTablas.flatMap((r) => r.tablas.map((t) => t.id)));
    setNetsExcluidasPdf(nr);
    setExcluidasTablas(nt);
    persistirExclusiones({ redes: [...nr], tablas: [...nt] });
  };
  /** Redes sin ninguna tabla marcada: también quedan fuera de los planos. */
  const redesSinTablas = useMemo(
    () =>
      new Set(
        redesTablas
          .filter((r) => r.tablas.length && r.tablas.every((t) => excluidasTablas.has(t.id)))
          .map((r) => r.red),
      ),
    [redesTablas, excluidasTablas],
  );
  // Regla de exportación: se imprime lo ACTIVO y CHEQUEADO. La exclusión efectiva = las
  // desmarcadas (red o todas sus tablas) + toda red del catálogo sin estar activa.
  const ocultasExport = useMemo(
    () =>
      calcularRedesOcultasExport(new Set([...netsExcluidasPdf, ...redesSinTablas]), state.redes),
    [netsExcluidasPdf, redesSinTablas, state.redes],
  );
  const confirmedPlanos = tables.confirmedPlanos;
  const hasCheckedNet = tables.hasCheckedNet;
  const allOk = tables.allOk;
  const items = tables.items;
  const estadoLabel = tables.estadoLabel;
  const estadoColor = tables.estadoColor;

  /** Navega al dato de una incidencia: abre la pestaña Redes con la red activa correcta (RCI
   *  además recibe la sub-pestaña y el campo exactos por el handoff). */
  const irAlDato = (red: string, go?: string[]): void => {
    if (red === 'CONTRA INCENDIO') {
      const ruta = go ? RUTA_DE(go) : { tab: 'verificaciones' as const, sub: 'todas' };
      const pedido = { tab: ruta.tab, sub: ruta.sub, campo: ruta.campo };
      try {
        sessionStorage.setItem('rci_ir_a', JSON.stringify(pedido));
      } catch {
        /* sin sessionStorage: el evento aún puede navegar si RCI está montado */
      }
      window.dispatchEvent(new CustomEvent('rci-ir-a', { detail: pedido }));
      state.setRedActiva('rci');
      state.setTab('redes');
      return;
    }
    const net = REDES.find((r) => r.lbl.toUpperCase() === red.toUpperCase())?.id;
    if (net) {
      state.setRedActiva(net);
      state.setTab('redes');
    }
  };

  const handleDescargarMemoria = async () => {
    setMemoriaBusy(true);
    cancelMemoriaRef.current = false;
    try {
      await downloadMemoriaFinal({
        tablas: tables,
        formato: memoriaFmt,
        ocultas: ocultasExport,
        excluidasTablas,
        cancelada: () => cancelMemoriaRef.current,
      });
    } catch (e) {
      if (!(e instanceof ExportCancelada))
        alert(`Error generando memorias: ${e instanceof Error ? e.message : 'Error desconocido'}`);
    } finally {
      setMemoriaBusy(false);
    }
  };

  const handleDescargarAnexo = async () => {
    setAnexoBusy(true);
    cancelAnexoRef.current = new AbortController();
    try {
      await downloadAnexoPdf(cancelAnexoRef.current.signal);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        alert(`Error descargando anexo: ${e instanceof Error ? e.message : 'Error desconocido'}`);
    } finally {
      setAnexoBusy(false);
      cancelAnexoRef.current = null;
    }
  };

  const handleDescargarPlanos = async () => {
    setPlanosBusy(true);
    cancelPlanosRef.current = false;
    try {
      await downloadPlanosRed({
        plans: tables.plans,
        pisos: tables.pisos,
        ocultas: ocultasExport,
        cancelada: () => cancelPlanosRef.current,
      });
    } catch (e) {
      if (!(e instanceof ExportCancelada))
        alert(`Error descargando planos: ${e instanceof Error ? e.message : 'Error desconocido'}`);
    } finally {
      setPlanosBusy(false);
    }
  };

  return (
    <div
      className="fu"
      data-tour="cf-tab-inf"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 12,
        alignItems: 'flex-start',
        flex: 1,
        minHeight: 0,
      }}
    >
      {/* Columna izquierda (≈1/3): resumen + descargas. */}
      <div
        style={{
          flex: '0 1 33%',
          minWidth: 300,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <InformeResumen items={items} onVer={setDetalle} />

        <section className="card">
          <div className="card-h">
            <h2 className="card-t">
              <img
                src="/iconos_civilflow/descargas.webp"
                alt="Descargas"
                width={20}
                height={20}
                style={{ width: 20, height: 20, verticalAlign: 'middle', marginRight: 4 }}
                loading="lazy"
              />
              Descargas
            </h2>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '2px 8px',
                borderRadius: 999,
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: 0.2,
                background: !hasCheckedNet
                  ? 'var(--bg2)'
                  : tables.normGate.sinCobertura.length && allOk
                    ? 'rgba(245,158,11,.15)'
                    : allOk
                      ? 'rgba(34,197,94,.15)'
                      : 'rgba(239,68,68,.15)',
                color: estadoColor,
                border: `1px solid ${estadoColor}`,
              }}
            >
              {estadoLabel}
            </span>
          </div>
          <div
            className="card-b"
            style={{ display: 'flex', flexDirection: 'column', padding: '4px 10px' }}
          >
            <div style={DL_CHIP_STYLE}>
              <img
                src="/iconos_civilflow/memorias_finales.webp"
                alt=""
                width={20}
                height={20}
                style={{ width: 20, height: 20, flexShrink: 0 }}
                loading="lazy"
              />
              <span style={DL_LABEL_STYLE}>Memorias finales</span>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'stretch',
                  borderRadius: 'var(--r)',
                  overflow: 'hidden',
                  border: '1px solid var(--line)',
                  opacity: allOk ? 1 : 0.5,
                  flexShrink: 0,
                }}
              >
                <select
                  aria-label="Formato de descarga"
                  data-lectura="true"
                  disabled={!allOk || memoriaBusy}
                  value={memoriaFmt}
                  onChange={(e) => setMemoriaFmt(e.target.value as 'xlsx' | 'docx' | 'pdf')}
                  style={{
                    padding: '6px 6px 6px 10px',
                    fontSize: 13,
                    fontWeight: 600,
                    border: 'none',
                    borderRight: '1px solid var(--line)',
                    background: 'var(--bg2)',
                    color: 'var(--txt)',
                    cursor: allOk ? 'pointer' : 'not-allowed',
                  }}
                >
                  <option value="xlsx">Excel</option>
                  <option value="docx">Word</option>
                  <option value="pdf">PDF</option>
                </select>
                <button
                  type="button"
                  data-lectura="true"
                  disabled={!allOk || memoriaBusy}
                  onClick={handleDescargarMemoria}
                  style={{
                    padding: '6px 14px',
                    fontSize: 13,
                    fontWeight: 700,
                    border: 'none',
                    cursor: allOk ? 'pointer' : 'not-allowed',
                    background: allOk ? 'var(--acc)' : 'var(--bg2)',
                    color: allOk ? '#0f1115' : 'var(--txt3)',
                  }}
                >
                  {memoriaBusy ? 'Generando…' : 'Descargar'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => setPreview(tablasDeMemoria(tables, ocultasExport, excluidasTablas))}
                style={{ ...DL_BTN_STYLE, flexShrink: 0 }}
              >
                Vista previa
              </button>
              {memoriaBusy && (
                <button
                  type="button"
                  data-lectura="true"
                  onClick={() => {
                    cancelMemoriaRef.current = true;
                  }}
                  style={{ ...DL_BTN_STYLE, color: '#E7786B', borderColor: '#E7786B' }}
                >
                  Cancelar
                </button>
              )}
            </div>

            <div style={DL_CHIP_STYLE}>
              <img
                src="/iconos_civilflow/detalle_aparatos.webp"
                alt=""
                width={20}
                height={20}
                style={{ width: 20, height: 20, flexShrink: 0 }}
                loading="lazy"
              />
              <span style={DL_LABEL_STYLE}>Anexo — Detalle aparatos</span>
              <button
                type="button"
                data-lectura="true"
                disabled={anexoBusy}
                onClick={handleDescargarAnexo}
                style={DL_BTN_STYLE}
              >
                {anexoBusy ? 'Descargando…' : 'Descargar'}
              </button>
              {anexoBusy && (
                <button
                  type="button"
                  data-lectura="true"
                  onClick={() => cancelAnexoRef.current?.abort()}
                  style={{ ...DL_BTN_STYLE, color: '#E7786B', borderColor: '#E7786B' }}
                >
                  Cancelar
                </button>
              )}
            </div>

            <div style={DL_CHIP_STYLE}>
              <img
                src="/iconos_civilflow/planos_red.webp"
                alt=""
                width={20}
                height={20}
                style={{ width: 20, height: 20, flexShrink: 0 }}
                loading="lazy"
              />
              <span style={DL_LABEL_STYLE}>Planos de red</span>
              <button
                type="button"
                data-lectura="true"
                disabled={planosBusy || confirmedPlanos.length === 0}
                onClick={handleDescargarPlanos}
                style={{ ...DL_BTN_STYLE, opacity: confirmedPlanos.length === 0 ? 0.5 : 1 }}
              >
                {planosBusy ? 'Generando…' : 'Descargar'}
              </button>
              {planosBusy && (
                <button
                  type="button"
                  data-lectura="true"
                  onClick={() => {
                    cancelPlanosRef.current = true;
                  }}
                  style={{ ...DL_BTN_STYLE, color: '#E7786B', borderColor: '#E7786B' }}
                >
                  Cancelar
                </button>
              )}
            </div>

            {redesOpcionesPdf.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '4px 12px',
                  padding: '8px 2px 2px',
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'var(--txt3)',
                    textTransform: 'uppercase',
                    letterSpacing: 0.3,
                  }}
                >
                  Redes a descargar:
                </span>
                {redesOpcionesPdf.map((net) => {
                  const checked = !netsExcluidasPdf.has(net);
                  return (
                    <label
                      key={net}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 12.5,
                        cursor: 'pointer',
                        color: checked ? 'var(--txt)' : 'var(--txt3)',
                        userSelect: 'none',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => aplicarRed(net, !checked)}
                        style={{ accentColor: 'var(--acc)', cursor: 'pointer' }}
                      />
                      {REDES.find((r) => r.id === net)?.lbl || net}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Columna derecha (≈2/3): configuración de memorias por red. */}
      <div style={{ flex: '1 1 520px', minWidth: 320 }}>
        <MemoriaConfig
          rciCapitulos={tables.rciCapitulos}
          onGuardarRci={tables.guardarInfRci}
          redes={redesOpcionesPdf}
          redesTablas={redesTablas}
          excluidasRedes={netsExcluidasPdf}
          excluidasTablas={excluidasTablas}
          onToggleRed={aplicarRed}
          onToggleTabla={aplicarTabla}
          onTodo={aplicarTodo}
        />
      </div>

      {detalle ? (
        <IncidenciasModal
          detalle={detalle}
          incidenciasRci={detalle.red === 'CONTRA INCENDIO' ? tables.rciIncidencias : undefined}
          onIr={(go) => irAlDato(detalle.red, go)}
          onClose={() => setDetalle(null)}
        />
      ) : null}
      {preview ? (
        <MemoriaPreviewModal
          titulo="Memorias finales · borrador"
          tablas={preview}
          borrador={!allOk}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </div>
  );
}
