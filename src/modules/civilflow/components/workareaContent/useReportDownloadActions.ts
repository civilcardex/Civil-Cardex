/** Acciones y estado de las tres descargas del Informe (memorias finales, anexo de aparatos y
 *  planos de red): controla actividad y cancelación independiente por botón y delega la generación
 *  a useReportDownloads/reportAnnex. Ej: cancelar la memoria no corta la descarga de planos. */
import { useRef, useState } from 'react';
import { ExportCancelada } from '../../utils/exportReportFinal.ts';
import { downloadAnexoPdf } from './reportAnnex.ts';
import { downloadMemoriaFinal, downloadPlanosRed } from './useReportDownloads.ts';
import type { useInfTablas } from './useReportTables.ts';

type TablasInforme = ReturnType<typeof useInfTablas>;
export type MemoriaFormato = 'xlsx' | 'docx' | 'pdf';

/** Estado de actividad/cancelación y disparadores de las tres descargas del Informe. */
export interface AccionesDescargaInforme {
  memoriaFmt: MemoriaFormato;
  setMemoriaFmt: (formato: MemoriaFormato) => void;
  memoriaBusy: boolean;
  anexoBusy: boolean;
  planosBusy: boolean;
  descargarMemoria: () => Promise<void>;
  descargarAnexo: () => Promise<void>;
  descargarPlanos: () => Promise<void>;
  cancelarMemoria: () => void;
  cancelarAnexo: () => void;
  cancelarPlanos: () => void;
}

/** Hook de descargas del Informe: memorias en xlsx/docx/pdf, anexo de aparatos y planos de red.
 *  Ej: `memoriaBusy` queda true solo entre el clic de Descargar y el fin (éxito, error o cancelar). */
export function useReportDownloadActions(args: {
  tables: TablasInforme;
  ocultasExport: Set<string>;
  excluidasTablas: ReadonlySet<string>;
}): AccionesDescargaInforme {
  const { tables, ocultasExport, excluidasTablas } = args;
  const [memoriaFmt, setMemoriaFmt] = useState<MemoriaFormato>('xlsx');
  const [memoriaBusy, setMemoriaBusy] = useState(false);
  const [anexoBusy, setAnexoBusy] = useState(false);
  const [planosBusy, setPlanosBusy] = useState(false);
  // Cancelar (orig. usuario): cada descarga en curso muestra su botón; los generadores
  // consultan el flag entre unidades de trabajo y abortan con ExportCancelada.
  const cancelMemoriaRef = useRef(false);
  const cancelPlanosRef = useRef(false);
  const cancelAnexoRef = useRef<AbortController | null>(null);

  const descargarMemoria = async () => {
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

  const descargarAnexo = async () => {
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

  const descargarPlanos = async () => {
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

  return {
    memoriaFmt,
    setMemoriaFmt,
    memoriaBusy,
    anexoBusy,
    planosBusy,
    descargarMemoria,
    descargarAnexo,
    descargarPlanos,
    cancelarMemoria: () => {
      cancelMemoriaRef.current = true;
    },
    cancelarAnexo: () => cancelAnexoRef.current?.abort(),
    cancelarPlanos: () => {
      cancelPlanosRef.current = true;
    },
  };
}
