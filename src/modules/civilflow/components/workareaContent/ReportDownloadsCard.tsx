/** Tarjeta «Descargas» del Informe: insignia de estado, memorias finales (formato, descarga,
 *  vista previa y cancelación), anexo de aparatos, planos de red y selector «Redes/equipos a descargar».
 *  Ej: desmarcar san apaga su chip y deja de incluir sus tablas en memorias y planos. */
import { REDES } from '../../constants/uiConfig';
import type { useInfTablas } from './useReportTables.ts';
import type { SeleccionInforme } from './useReportSelection.ts';
import type { AccionesDescargaInforme } from './useReportDownloadActions.ts';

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

/** Bloque de descargas del Informe: cabecera con estado global y los tres generadores.
 *  Ej: con allOk=false el selector de memorias queda deshabilitado y la insignia muestra el motivo. */
export function ReportDownloadsCard({
  tables,
  seleccion,
  descargas,
  onVistaPrevia,
}: {
  tables: ReturnType<typeof useInfTablas>;
  seleccion: SeleccionInforme;
  descargas: AccionesDescargaInforme;
  onVistaPrevia: () => void;
}) {
  const { allOk, hasCheckedNet, estadoLabel, estadoColor, confirmedPlanos } = tables;
  const { redesOpcionesPdf, netsExcluidasPdf, aplicarRed } = seleccion;
  const {
    memoriaFmt,
    setMemoriaFmt,
    memoriaBusy,
    anexoBusy,
    planosBusy,
    descargarMemoria,
    descargarAnexo,
    descargarPlanos,
    cancelarMemoria,
    cancelarAnexo,
    cancelarPlanos,
  } = descargas;

  return (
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
              onClick={descargarMemoria}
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
          <button type="button" onClick={onVistaPrevia} style={{ ...DL_BTN_STYLE, flexShrink: 0 }}>
            Vista previa
          </button>
          {memoriaBusy && (
            <button
              type="button"
              data-lectura="true"
              onClick={cancelarMemoria}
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
            onClick={descargarAnexo}
            style={DL_BTN_STYLE}
          >
            {anexoBusy ? 'Descargando…' : 'Descargar'}
          </button>
          {anexoBusy && (
            <button
              type="button"
              data-lectura="true"
              onClick={cancelarAnexo}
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
            onClick={descargarPlanos}
            style={{ ...DL_BTN_STYLE, opacity: confirmedPlanos.length === 0 ? 0.5 : 1 }}
          >
            {planosBusy ? 'Generando…' : 'Descargar'}
          </button>
          {planosBusy && (
            <button
              type="button"
              data-lectura="true"
              onClick={cancelarPlanos}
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
              Redes/equipos a descargar:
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
  );
}
