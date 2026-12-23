/** Estado de la selección «Redes a descargar» + «Configuración de memorias» del Informe: lee y
 *  persiste exclusiones en localStorage y deriva las redes/tablas ofrecidas y ocultas al exportar.
 *  Ej: desmarcar san en Descargas la excluye también de la memoria final y de los planos. */
import { useMemo, useState } from 'react';
import {
  calcularRedesOcultasExport,
  opcionesRedesPdf,
  tablasMemoriaConRed,
  type TablasMemoria,
} from './reportSelection.ts';
import {
  alternarRed,
  alternarTabla,
  construirRedesTablas,
  leerExclusiones,
  persistirExclusiones,
  redesSinTablas,
  seleccionarTodo,
  type RedTablas,
} from './reportExclusions.ts';

/** Selección vigente del Informe y acciones para alternar red/tabla o todo el inventario. */
export interface SeleccionInforme {
  redesOpcionesPdf: string[];
  redesTablas: RedTablas[];
  netsExcluidasPdf: Set<string>;
  excluidasTablas: Set<string>;
  ocultasExport: Set<string>;
  aplicarRed: (net: string, incluir: boolean) => void;
  aplicarTabla: (id: string, incluir: boolean) => void;
  aplicarTodo: (incluir: boolean) => void;
}

/** Hook de selección por red/tabla: una sola fuente para Descargas y Configuración de memorias.
 *  Ej: sin localStorage previo, todo queda incluido (sets vacíos); al desmarcar `san` se guarda. */
export function useReportSelection(
  tables: TablasMemoria,
  redes: ReadonlySet<string>,
): SeleccionInforme {
  // Redes y tablas EXCLUIDAS de memoria y planos: una sola fuente para Descargas y
  // Configuración, persistida por proyecto (sets vacíos = todo incluido).
  const [netsExcluidasPdf, setNetsExcluidasPdf] = useState<Set<string>>(
    () => new Set(leerExclusiones().redes),
  );
  const [excluidasTablas, setExcluidasTablas] = useState<Set<string>>(
    () => new Set(leerExclusiones().tablas),
  );
  const redesOpcionesPdf = useMemo(() => opcionesRedesPdf(redes), [redes]);
  /** Todas las tablas de la memoria con su red (inventario de selección). */
  const memoriaTodas = useMemo(() => tablasMemoriaConRed(tables), [tables]);
  /** Tablas de memoria por red, sin RCI (se configura por capítulos). */
  const redesTablas = useMemo(() => construirRedesTablas(memoriaTodas), [memoriaTodas]);
  const aplicarRed = (net: string, incluir: boolean): void => {
    const e = alternarRed({
      red: net,
      incluir,
      redesExcluidas: netsExcluidasPdf,
      tablasExcluidas: excluidasTablas,
      tablasDeRed: redesTablas.find((r) => r.red === net)?.tablas ?? [],
    });
    setNetsExcluidasPdf(new Set(e.redes));
    setExcluidasTablas(new Set(e.tablas));
    persistirExclusiones(e);
  };
  const aplicarTabla = (id: string, incluir: boolean): void => {
    const e = alternarTabla({
      id,
      incluir,
      redesExcluidas: netsExcluidasPdf,
      tablasExcluidas: excluidasTablas,
    });
    setNetsExcluidasPdf(new Set(e.redes));
    setExcluidasTablas(new Set(e.tablas));
    persistirExclusiones(e);
  };
  const aplicarTodo = (incluir: boolean): void => {
    const e = seleccionarTodo({
      incluir,
      redesOpciones: redesOpcionesPdf,
      redesTablas,
    });
    setNetsExcluidasPdf(new Set(e.redes));
    setExcluidasTablas(new Set(e.tablas));
    persistirExclusiones(e);
  };
  /** Redes sin ninguna tabla marcada: también quedan fuera de los planos. */
  const redesSinTablasSet = useMemo(
    () => redesSinTablas(redesTablas, excluidasTablas),
    [redesTablas, excluidasTablas],
  );
  // Regla de exportación: se imprime lo ACTIVO y CHEQUEADO. La exclusión efectiva = las
  // desmarcadas (red o todas sus tablas) + toda red del catálogo sin estar activa.
  const ocultasExport = useMemo(
    () => calcularRedesOcultasExport(new Set([...netsExcluidasPdf, ...redesSinTablasSet]), redes),
    [netsExcluidasPdf, redesSinTablasSet, redes],
  );

  return {
    redesOpcionesPdf,
    redesTablas,
    netsExcluidasPdf,
    excluidasTablas,
    ocultasExport,
    aplicarRed,
    aplicarTabla,
    aplicarTodo,
  };
}
