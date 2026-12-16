/** Tareas puras de descarga del Informe (memorias y planos de red): arman los datos y llaman al generador,
 *  sin estado propio. El estado de actividad y la cancelación de cada operación viven en reportTab.tsx, una
 *  referencia independiente por botón; aquí solo llega la consulta `cancelada` de la operación en curso.
 *  Ej: cancelar la memoria no toca la descarga de planos porque cada una consulta su propia referencia. */
import {
  generateMemoriaExcel,
  generateMemoriaDocx,
  generateMemoriaPdf,
  type MemoriaData,
} from '../../utils/exportReportFinal.ts';
import { downloadPlanosPdf } from '../../utils/exportPlans.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import type { Piso } from '../../lib/shared/projectTypes.ts';
import type { useInfTablas } from './useReportTables.ts';
import { construirTablaNormativa, seleccionarTablasMemoria } from './reportSelection.ts';

type TablasInforme = ReturnType<typeof useInfTablas>;

/** Genera la memoria final en el formato elegido con las tablas de las redes activas Y chequeadas: el mismo
 *  selector "Redes a descargar" gobierna memorias y planos (las no activas nunca entran); `cancelada` aborta
 *  entre tablas vía ExportCancelada y el caller la traga en silencio. Ej: formato pdf con la red ll (Lluvias)
 *  excluida -> el libro sale sin las tablas de lluvias. */
export async function downloadMemoriaFinal(args: {
  tablas: TablasInforme;
  formato: 'xlsx' | 'docx' | 'pdf';
  ocultas: ReadonlySet<string>;
  cancelada: () => boolean;
}): Promise<void> {
  const { tablas } = args;
  const tables = seleccionarTablasMemoria({
    san: [
      tablas.ucSanTable,
      tablas.sanTable,
      tablas.bajVentSanTable,
      tablas.sanAccTable,
      tablas.tuberiasSanTable,
    ],
    ll: [tablas.llTable, tablas.llBajTable, tablas.llCanalTable, tablas.tuberiasLlTable],
    af: [
      tablas.ucAfTable,
      tablas.afTable,
      tablas.accAfTable,
      tablas.accAfDiamTable,
      tablas.tuberiasAfTable,
    ],
    aco: tablas.buildAcometidaTables(),
    ac: [
      tablas.ucAcTable,
      tablas.acTable,
      ...tablas.heaterTables,
      tablas.accAcTable,
      tablas.accAcDiamTable,
      tablas.tuberiasAcTable,
    ],
    gas: [tablas.gasTable],
    bom: tablas.buildBombaTables(),
    ep: tablas.buildEpTables(),
    rci: [tablas.rciTable, tablas.rciZonasTable],
    normativa: construirTablaNormativa(tablas.normChecks),
    ocultas: args.ocultas,
  });
  if (tables.length === 0) {
    throw new Error(
      'No hay tablas para generar. Asegúrate de que las redes tengan datos dibujados.',
    );
  }
  const data: MemoriaData = {
    proyNombre: tablas.proy.nombre,
    rows: tablas.items.slice(0, 5).map(([k, v]) => [k, v] as [string, string]),
    tables,
  };
  if (args.formato === 'xlsx') await generateMemoriaExcel(data, args.cancelada);
  else if (args.formato === 'pdf') await generateMemoriaPdf(data, args.cancelada);
  else await generateMemoriaDocx(data, args.cancelada);
}

/** Descarga los planos de red confirmados en un solo PDF (formato de documento portátil), sin las redes de
 *  `ocultas`; `cancelada` consulta la referencia de ESTA operación entre láminas. Ej: con af (Agua Fría)
 *  excluida, sus trazos no salen en ningún plano del PDF. */
export async function downloadPlanosRed(args: {
  plans: PlanItem[];
  pisos: Piso[];
  ocultas: Set<string>;
  cancelada: () => boolean;
}): Promise<void> {
  await downloadPlanosPdf(args.plans, args.pisos, args.ocultas, args.cancelada);
}
