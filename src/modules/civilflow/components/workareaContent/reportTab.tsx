/** Pestaña «Informe»: resumen del proyecto y verificaciones (izquierda), descargas (debajo) y
 *  configuración de memorias por red (derecha), con vista previa de lo seleccionado.
 *  Ej: una incidencia RCI abre su modal con la norma y «Ir al dato» a la página RCI exacta. */
import { useMemo, useState } from 'react';
import type { useWorkAreaState } from '../useWorkAreaState.ts';
import { useInfTablas } from './useReportTables.ts';
import { useReportSelection } from './useReportSelection.ts';
import { opcionesRedesMemoria } from './reportSelection.ts';
import { useReportDownloadActions } from './useReportDownloadActions.ts';
import { tablasDeMemoria } from './reportSelection.ts';
import { irAlDato } from './reportNavigation.ts';
import { InformeResumen, type RedIncidencias } from './InformeResumen.tsx';
import { IncidenciasModal } from './IncidenciasModal.tsx';
import { MemoriaConfig } from './MemoriaConfig.tsx';
import { MemoriaPreviewModal } from './MemoriaPreviewModal.tsx';
import { ReportDownloadsCard } from './ReportDownloadsCard.tsx';
import type { MemoriaTable } from '../../utils/exportReportFinal.ts';

type WorkAreaState = ReturnType<typeof useWorkAreaState>;

/** Cuerpo de la pestaña Informe: resumen + descargas a la izquierda, configuración a la derecha. */
export function InfTab({ state }: { state: WorkAreaState }) {
  /** Red cuyo detalle de incidencias está abierto (null = cerrado). */
  const [detalle, setDetalle] = useState<RedIncidencias | null>(null);
  /** Tablas de la vista previa abierta (null = cerrada). */
  const [preview, setPreview] = useState<MemoriaTable[] | null>(null);
  const tables = useInfTablas(state);
  // Redes y tablas EXCLUIDAS de memoria y planos: una sola fuente para Descargas y
  // Configuración, persistida por proyecto (sets vacíos = todo incluido).
  const seleccion = useReportSelection(tables, state.redes);
  // «Configuración de memorias» incluye también los equipos (Equipo presión y Bomba aguas
  // residuales) cuando tienen tablas; «Redes/equipos a descargar» (planos) los incluye igual.
  const redesMemoria = useMemo(
    () =>
      opcionesRedesMemoria(
        seleccion.redesOpcionesPdf,
        seleccion.redesTablas.map((r) => r.red),
      ),
    [seleccion.redesOpcionesPdf, seleccion.redesTablas],
  );
  const descargas = useReportDownloadActions({
    tables,
    ocultasExport: seleccion.ocultasExport,
    excluidasTablas: seleccion.excluidasTablas,
  });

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
        <InformeResumen items={tables.items} onVer={setDetalle} />

        <ReportDownloadsCard
          tables={tables}
          seleccion={seleccion}
          descargas={descargas}
          onVistaPrevia={() =>
            setPreview(tablasDeMemoria(tables, seleccion.ocultasExport, seleccion.excluidasTablas))
          }
        />
      </div>

      {/* Columna derecha (≈2/3): configuración de memorias por red. */}
      <div style={{ flex: '1 1 520px', minWidth: 320 }}>
        <MemoriaConfig
          rciCapitulos={tables.rciCapitulos}
          onGuardarRci={tables.guardarInfRci}
          redes={redesMemoria}
          redesTablas={seleccion.redesTablas}
          excluidasRedes={seleccion.netsExcluidasPdf}
          excluidasTablas={seleccion.excluidasTablas}
          onToggleRed={seleccion.aplicarRed}
          onToggleTabla={seleccion.aplicarTabla}
          onTodo={seleccion.aplicarTodo}
        />
      </div>

      {detalle ? (
        <IncidenciasModal
          detalle={detalle}
          incidenciasRci={detalle.red === 'CONTRA INCENDIO' ? tables.rciIncidencias : undefined}
          onIr={(go) => irAlDato(state, detalle.red, go)}
          onClose={() => setDetalle(null)}
        />
      ) : null}
      {preview ? (
        <MemoriaPreviewModal
          titulo="Memorias finales · borrador"
          tablas={preview}
          borrador={!tables.allOk}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </div>
  );
}
