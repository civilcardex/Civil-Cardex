/** Ciclo de descarga de UN plano desde la nube en la restauración (extraído de PlansContext): baja el PDF y solo si no fue retirado y sesión/proyecto siguen vigentes lo cachea en IndexedDB y lo devuelve listo para publicar.
 *  Ej: plano 3 retirado a mitad de la bajada → `{ estado: 'retirado' }`, sin tocar caché ni publicar. El registro en vuelo/fallidos queda en el proveedor. */
import { downloadPlanPDF } from '../services/pdfStorageService.ts';
import { storePDF } from '../services/idbStorage.ts';
import { planItemDeMeta } from '../services/planSelection.ts';
import { devError } from '../../../utils/devError.ts';
import type { PlanMeta } from '../lib/shared/projectTypes.ts';

/** Señales del proveedor para el ciclo: las implementa PlansContext con su registro de
 *  retirados, la sesión capturada al arrancar la restauración y el flag de desmontaje del
 *  efecto. Ninguna señal toca estado: solo se consultan, siempre ANTES de cachear/publicar. */
export interface RestorePlanFileSignals {
  /** Id del proyecto dueño de la restauración, capturado al arrancar el efecto. */
  proyectoId: string;
  /** ¿El usuario retiró este plano? Se consulta tras descargar y de nuevo antes de cachear. */
  estaRetirado: (id: number) => boolean;
  /** ¿Sigue vigente la sesión+proyecto del arranque? Corto-circuita si no llegó el PDF. */
  sesionVigente: () => Promise<boolean>;
  /** ¿El efecto sigue montado, el plano sigue esperado y la generación de restauración
   *  sigue vigente (sin resetPlans de por medio)? Puerta antes de cachear y de publicar. */
  sigueVigente: () => boolean;
}

/** Resultado por plano: solo `'ok'` trae el plano listo para publicar; `'retirado'` limpia el registro en vuelo sin marcar fallido; `'fallido'` deja registrar el fallo si el efecto sigue montado.
 *  Ej: descarga rechazada → `{ estado: 'fallido' }` y la cola sigue con el resto. */
export type RestorePlanFileResult =
  | { estado: 'ok'; item: ReturnType<typeof planItemDeMeta> }
  | { estado: 'retirado' }
  | { estado: 'fallido' };

/** Baja el PDF de un plano (meta) para la restauración: descarga, verifica retirado y
 *  sesión/proyecto ANTES de cachear en IndexedDB, y devuelve el plano solo si sigue vigente.
 *  Ej: meta del plano 4 + señales vigentes → { estado: 'ok', item } y el PDF ya está en caché. */
export async function restorePlanFile(
  m: PlanMeta,
  signals: RestorePlanFileSignals,
): Promise<RestorePlanFileResult> {
  try {
    const file = await downloadPlanPDF(signals.proyectoId, m.id, m.name);
    // Identidad del plano: si el usuario lo retiró mientras bajaba, no se cachea.
    if (signals.estaRetirado(m.id)) return { estado: 'retirado' };
    const vigente = file ? await signals.sesionVigente() : false;
    // G-I5/H-05: cachear exige TAMBIÉN sigueVigente (incluye la generación del workspace) —
    // sin esto, en la ventana resetPlans→cambio de proyecto la sesión aún parecía vigente
    // y el PDF del proyecto anterior repoblaba la caché del nuevo.
    if (file && vigente && signals.sigueVigente() && !signals.estaRetirado(m.id))
      storePDF(m.id, file).catch((e) => {
        devError('storePDF error during cloud restore:', e);
      });
    if (file && vigente && signals.sigueVigente()) {
      return { estado: 'ok', item: planItemDeMeta(m, file) };
    }
  } catch (e) {
    // Un PDF caído no aborta la cola: el resto se publica igual y ese plano queda
    // marcado como fallido para reintentarlo por separado.
    devError('downloadPlanPDF error during cloud restore:', e);
  }
  return { estado: 'fallido' };
}
