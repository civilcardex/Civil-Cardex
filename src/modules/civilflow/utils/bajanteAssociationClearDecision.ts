// Localización EXACTA de un enlace entre pisos al desasociar, sin escribir nada: dados los
// roles físicos ya resueltos por el llamador, devuelve qué LD_ (ramal desvio entrepisos),
// fantasma XFG (fantasma entrepisos), anillo, claves espejo y punteros se deben limpiar.
// Ej: roles upper BAN1@piso2 / lower BAN2@piso1 -> el único LD_ a retirar es LD_BAN1.
import { ldesvioIdFor } from './crossFloorStorage.ts';
import { splitPtr } from './keys.ts';

/** Roles físicos (piso de ARRIBA / piso de ABAJO) ya resueltos por `resolveLinkRoles`:
 *  primero el fantasma guardado y solo sin él la derivación por npt (nivel de piso
 *  topografico). Esta decisión NO los recalcula: los recibe hechos. Ej: upper BAN1@2. */
export interface BajanteLinkRoles {
  upperPlanId: string;
  upperId: string;
  lowerPlanId: string;
  lowerId: string;
}

/** Entrada de la localización: los dos extremos del enlace tal como los pasa quien llama a
 *  desasociar (`source`/`target`) y los roles ya resueltos (null = sin fantasma ni npt).
 *  Ej: source BAN1@2 -> target BAN2@1 con roles del fantasma guardado. */
export interface BajanteClearLinkInput {
  sourcePlanId: string;
  sourceBajanteId: string;
  targetPlanId: string;
  targetBajanteId: string;
  /** Red del enlace ('san', 'af', ...): entra en las claves espejo `${net}_LD_...`. */
  sourceNet: string;
  roles: BajanteLinkRoles | null;
}

/** Qué se debe limpiar de ESTE enlace y nada más, sin escribir: retiros de LD_ y de
 *  fantasma en orden, el anillo por piso/LD_, las claves espejo y los punteros esperados.
 *  Ej: modo 'exacto' retira LD_BAN1; modo 'barridoAmplio' lista las 4 combinaciones legacy. */
export interface BajanteClearDecision {
  roles: BajanteLinkRoles | null;
  /** Id exacto del desvío: `LD_<upperId>` si hay roles; null en barrido amplio. */
  exactLd: string | null;
  /** 'exacto' con roles y LD_; 'barridoAmplio' (legacy) sin ellos. */
  modo: 'exacto' | 'barridoAmplio';
  /** Ramales LD_ a retirar, en orden: `{planId}` + `LD_<sourceBajanteId>`. */
  retirosLd: Array<{ planId: string; sourceBajanteId: string }>;
  /** Fantasmas XFG (fantasma entrepisos) a retirar: `{targetPlanId}` guarda el de
   *  `{sourcePlanId}/{sourceBajanteId}`. */
  retirosGhost: Array<{ targetPlanId: string; sourcePlanId: string; sourceBajanteId: string }>;
  /** Registro asociado del LD_ en el destino (recibeDeIds/asocManual): solo en exacto. */
  desasociarLd: { planId: string; bajanteId: string; ldId: string } | null;
  /** Anillo (desplazamientos) a limpiar: pisos a recorrer, LD_ que lo marca y bajantes
   *  vivos candidatos de cada piso cargado. */
  anillo: { planIds: string[]; ldIds: string[]; bajanteIdsVivos: string[] };
  /** Fantasma vivo del motor a filtrar en modo exacto (el del piso inferior). */
  fantasmaMotorExacto: { sourcePlanId: string; sourceBajanteId: string } | null;
  /** Pares (piso, bajante) del filtro amplio de fantasmas vivos sin roles. */
  fantasmasMotorAmplios: Array<{ sourcePlanId: string; sourceBajanteId: string }>;
  /** Claves espejo `${net}_${ldId}_${planId}` a borrar de aparatos/hidro de ESTE enlace. */
  clavesLdEspejo: string[];
  /** Clave espejo exacta del fallback sin libro (`${net}_${exactLd}_${lowerPlanId}`). */
  claveLdExacta: string | null;
  /** Clave espejo legada del fallback sin libro ni LD_ exacto (`${net}_${LD_<sourceId>}_${targetPlanId}`). */
  claveLdLegada: string;
  /** Clave de la foto de lo propio de este enlace (`${targetPlanId}|${targetBajanteId}`). */
  fotoKey: string;
  /** Puntero que debe valer hoy el destino para limpiarlo: `${sourcePlanId}|${sourceBajanteId}`. */
  punteroOrigenEsperado: string;
  /** Puntero que debe valer hoy la fuente para limpiarlo: `${targetPlanId}|${targetBajanteId}`. */
  punteroDescargaEsperado: string;
}

/** Localiza el enlace exacto a limpiar sin escribir (puro): con roles devuelve solo su
 *  LD_/fantasma/anillo/claves; sin roles, el barrido amplio legacy de siempre.
 *  @param.roles - roles ya resueltos por `resolveLinkRoles` (fantasma guardado primero,
 *    npt (nivel de piso topografico) después); aquí NO se re-derivan de ningún NPT.
 *  @returns la limpieza completa de este enlace. Ej: upper BAN1@2/lower BAN2@1 →
 *    exactLd 'LD_BAN1', retirosLd en pisos 1 y 2, anillo solo con ese LD_. */
export function locateBajanteClearLink(input: BajanteClearLinkInput): BajanteClearDecision {
  const { sourcePlanId, sourceBajanteId, targetPlanId, targetBajanteId, sourceNet, roles } = input;
  const punteroOrigenEsperado = `${sourcePlanId}|${sourceBajanteId}`;
  const punteroDescargaEsperado = `${targetPlanId}|${targetBajanteId}`;
  const fotoKey = punteroDescargaEsperado;
  const claveLdLegada = `${sourceNet}_${ldesvioIdFor(sourceBajanteId)}_${targetPlanId}`;
  const fantasmasMotorAmplios = [
    { sourcePlanId, sourceBajanteId },
    { sourcePlanId: targetPlanId, sourceBajanteId: targetBajanteId },
  ];
  const exactLd = roles ? ldesvioIdFor(roles.upperId) : null;

  if (roles && exactLd) {
    return {
      roles,
      exactLd,
      modo: 'exacto',
      retirosLd: [
        { planId: roles.lowerPlanId, sourceBajanteId: roles.upperId },
        { planId: roles.upperPlanId, sourceBajanteId: roles.upperId },
      ],
      retirosGhost: [
        {
          targetPlanId: roles.upperPlanId,
          sourcePlanId: roles.lowerPlanId,
          sourceBajanteId: roles.lowerId,
        },
      ],
      desasociarLd: { planId: roles.lowerPlanId, bajanteId: roles.lowerId, ldId: exactLd },
      anillo: {
        planIds: [roles.lowerPlanId, roles.upperPlanId],
        ldIds: [exactLd],
        bajanteIdsVivos: [roles.lowerId, roles.upperId],
      },
      fantasmaMotorExacto: {
        sourcePlanId: roles.lowerPlanId,
        sourceBajanteId: roles.lowerId,
      },
      fantasmasMotorAmplios,
      clavesLdEspejo: [
        `${sourceNet}_${exactLd}_${roles.lowerPlanId}`,
        `${sourceNet}_${exactLd}_${roles.upperPlanId}`,
      ],
      claveLdExacta: `${sourceNet}_${exactLd}_${roles.lowerPlanId}`,
      claveLdLegada,
      fotoKey,
      punteroOrigenEsperado,
      punteroDescargaEsperado,
    };
  }

  const ldSource = ldesvioIdFor(sourceBajanteId);
  const ldTarget = ldesvioIdFor(targetBajanteId);
  return {
    roles,
    exactLd: null,
    modo: 'barridoAmplio',
    retirosLd: [
      { planId: sourcePlanId, sourceBajanteId },
      { planId: targetPlanId, sourceBajanteId: targetBajanteId },
      { planId: targetPlanId, sourceBajanteId },
      { planId: sourcePlanId, sourceBajanteId: targetBajanteId },
    ],
    retirosGhost: [
      { targetPlanId, sourcePlanId, sourceBajanteId },
      { targetPlanId: sourcePlanId, sourcePlanId: targetPlanId, sourceBajanteId: targetBajanteId },
    ],
    desasociarLd: null,
    anillo: {
      planIds: [...new Set([targetPlanId, sourcePlanId])],
      ldIds: [ldSource, ldTarget],
      bajanteIdsVivos: [targetBajanteId, sourceBajanteId],
    },
    fantasmaMotorExacto: null,
    fantasmasMotorAmplios,
    clavesLdEspejo: [ldSource, ldTarget].flatMap((ld) =>
      [targetPlanId, sourcePlanId].map((pid) => `${sourceNet}_${ld}_${pid}`),
    ),
    claveLdExacta: null,
    claveLdLegada,
    fotoKey,
    punteroOrigenEsperado,
    punteroDescargaEsperado,
  };
}

/** Punteros actuales (`planId|id`) leídos por quien llama justo antes de decidir. */
export interface BajanteLinkPointers {
  descargaEnId?: string | null;
  origenId?: string | null;
}

/** Qué punteros limpiar según la FOTO actual capturada: solo si cada extremo sigue
 *  apuntando a ESTE enlace. Ej: destino reasociado a '3|BAN9' → no se limpia su origen. */
export interface BajantePointerCleanupDecision {
  limpiarOrigenDestino: boolean;
  limpiarDescargaFuente: boolean;
  origenEsperado: string;
  descargaEsperada: string;
}

/** ¿Sigue este puntero apuntando a ESTE enlace? Se comprueba justo antes de cada
 *  escritura: una reasociación posterior deja el enlace nuevo intacto. Un puntero
 *  legacy desnudo sin `planId` (sin `|`) solo compara por id. Ej: 'BAN2' vs
 *  '2|BAN2' → true; '3|BAN9' vs '2|BAN1' → false (no tocar). */
export function pointerStillBelongsToLink(
  actual: string | null | undefined,
  esperado: string,
): boolean {
  if (actual == null) return false;
  if (actual.includes('|')) return actual === esperado;
  return splitPtr(actual, '')[1] === splitPtr(esperado, '')[1];
}

/** Decide qué punteros limpiar desde la foto actual, sin escribir: el origen del destino
 *  solo si sigue apuntando a la fuente, y la descarga de la fuente solo si sigue
 *  apuntando al destino (una copia atrasada apunta a otro enlace y no se toca).
 *  @returns flags de limpieza + valores esperados para re-comprobar al escribir.
 *  Ej: destino ya en '3|BAN9' → limpiarOrigenDestino false, el nuevo enlace sobrevive. */
export function decideBajantePointerCleanup(input: {
  origenEsperado: string;
  descargaEsperada: string;
  fuente: BajanteLinkPointers;
  destino: BajanteLinkPointers;
}): BajantePointerCleanupDecision {
  return {
    limpiarOrigenDestino: pointerStillBelongsToLink(input.destino.origenId, input.origenEsperado),
    limpiarDescargaFuente: pointerStillBelongsToLink(
      input.fuente.descargaEnId,
      input.descargaEsperada,
    ),
    origenEsperado: input.origenEsperado,
    descargaEsperada: input.descargaEsperada,
  };
}
