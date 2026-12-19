/** Catálogos de los desplegables del diseño RCI (las opciones que ofrecen los select) y la
 *  siembra de los amarillos de un proyecto nuevo. Puro: sin React ni storage.
 *  Ej: RIESGOS[0] = 'Riesgo leve' (la primera opción del select de riesgo). */

import {
  ESP_DEF,
  HZ,
  NOM,
  PIPES,
  RCI_STANDPIPE_MIN,
  RCI_STANDPIPE_DEFAULT,
} from '../../../lib/rci/tables.ts';
import type { PisoRow, RciState } from '../../../lib/rci/types.ts';
import { normalizarTipo } from '../rciTypes.ts';

/* ============================ Catálogos de los desplegables ============================ */

/** Sí/No tal como lo guardan los selectores del motor (isSi lee exactamente "Sí"). */
export const SINO = ['Sí', 'No'] as const;
/** Decisión por piso: auto la calcula el motor, Sí/No la fuerza el diseñador. */
export const AUTO_SI_NO = ['auto', 'Sí', 'No'] as const;
/** Sistemas de NFPA 13 que cubre el cálculo. */
export const SISTEMAS = ['Húmedo', 'Seco'] as const;
/** Clasificaciones de riesgo (la llave de HZ) + pisos sin rociadores. */
export const RIESGOS: string[] = [...Object.keys(HZ), 'Sin rociadores'];
/** Construcción del techo (define la cobertura máxima en riesgo leve). */
export const CONSTR_OPCIONES = [
  'No combustible / no obstruida',
  'Combustible obstruida',
  'Combustible, elementos < 0,91 m',
] as const;
/** Clases de sistema de montantes (NFPA 14). */
export const CLASES_SP = ['Clase I', 'Clase II', 'Clase III'] as const;
/** Materiales comerciales (la llave de PIPES). */
export const MATERIALES: string[] = Object.keys(PIPES);
/** Diámetros nominales comerciales, con "auto" primero (el motor elige por velocidad). */
export const DIAMETROS = ['auto', ...NOM] as const;
export const DIAMETROS_MONTANTE = ['auto', ...NOM.slice(NOM.indexOf(RCI_STANDPIPE_DEFAULT))];
/** Zonas de amenaza sísmica; vacío = auto con el perfil del país. */
export const ZONAS_SIS = ['', 'Baja', 'Intermedia', 'Alta'] as const;

/* ============================ Semillas del proyecto nuevo ============================ */

/** ¿El campo NumIn/texto está sin llenar? ("" / null / undefined). */
const vacio = (v: unknown): boolean => v === '' || v === null || v === undefined;

/* OJO: el motor lee la planta del piso en MAYÚSCULAS para buscar la red (st.redes[planta]);
 * los planIds del proyecto son numéricos (invariantes a mayúsculas), así que planta = planId
 * siempre matchea la clave que el extractor puso en st.redes. */
/**
 * Siembra los amarillos de un estado recién extraído con los valores del "Nuevo proyecto" (riesgo
 * leve, húmedo, K 5.6…) y mapea cada piso a la red de SU plano, llenando solo lo VACÍO: es idempotente.
 * Ej: sembrarRci(estadoVacio, 'Torre Norte').clas.riesgo = 'Riesgo leve'.
 */
export function sembrarRci(est: RciState, metaProyecto = ''): RciState {
  let cambio = false;
  const graba = <T>(actual: T, defecto: T): T => {
    if (!vacio(actual)) return actual;
    if (vacio(defecto)) return actual;
    cambio = true;
    return defecto;
  };

  const meta = {
    ...est.meta,
    proyecto: graba(est.meta.proyecto, metaProyecto),
  };
  const local = { ...est.local };
  const clas = {
    ...est.clas,
    /* TODO nace VACÍO (ped. usuario 2026-11-20: las celdas de Entradas no muestran ninguna
     * opción hasta que el diseñador elija) — el motor resuelve con sus defaults de norma al
     * calcular (HZ[riesgo]||leve, sistema ''≡Húmedo, mont.mat||Acero SCH 10…). */
    riesgo: graba(est.clas.riesgo, ''),
    sistema: graba(est.clas.sistema, ''),
  };
  const roc = { ...est.roc };
  const tub = { ...est.tub };
  const mang = { ...est.mang };
  const sp = {
    ...est.sp,
    diam: graba(est.sp.diam, RCI_STANDPIPE_MIN),
  };
  const sia = { ...est.sia, cierre: graba(est.sia.cierre, 'No') };
  const bomba = { ...est.bomba };
  /* Cuarto de bombas SIN seed (ped. usuario: nada fabricado) — el diseñador llena la fila
   * Base→CB en Entradas → Selección de bomba. */
  const mont = { ...est.mont, dn: graba(est.mont.dn, RCI_STANDPIPE_DEFAULT) };

  /* Por piso SOLO se siembra la planta (mapeo piso→red, ver doc de arriba) y la DMR (distancia
   * máxima de rociador a muro): los criterios, la salida y la tipología NO se copian — la salida
   * la define el diseñador en Pisos del edificio (ninguna info de gabinetes sale del dibujo;
   * el visor solo avisa si falta dibujar el GAB) y lo demás lo digita el diseñador (ped.
   * usuario: nada fabricado). La DMR nace con la global del proyecto para que los proyectos
   * viejos muestren en Pisos del edificio el valor que el motor ya aplica. */
  const rows = est.pisos.rows.map((r) => {
    let fila = r;
    /* Planta = planId del plano de la fila. El fallback 'A' de cuando la fila aún no tenía
     * plano se CALIENTA aquí si ya tiene planId real: con 'A' la tipología no encuentra su
     * red y el chip queda «Sin red» pese a tener dibujo (orig. usuario). */
    const planIdRow = String((r as PisoRow & { planId?: string }).planId || '');
    const plantaRow = String(r.planta || '').trim();
    if (
      vacio(r.planta) ||
      (planIdRow !== '' &&
        planIdRow !== 'A' &&
        !est.redes?.[plantaRow.toUpperCase()] &&
        (/^\d+$/.test(planIdRow) || plantaRow.toUpperCase() === 'A'))
    ) {
      cambio = true;
      fila = { ...fila, planta: planIdRow || 'A' };
    }
    if (vacio(r.Dmuro) && !vacio(roc.Dmuro)) {
      cambio = true;
      fila = { ...fila, Dmuro: roc.Dmuro };
    }
    /* P mínima del rociador por piso: nace con el valor EFECTIVO (la global del proyecto o
       7 psi, mínimo NFPA 13), para que la celda no aparezca vacía. Un valor digitado antes,
       aunque sea menor, NO se toca (los históricos se conservan y el check los avisa). */
    if (vacio(r.Pmin)) {
      cambio = true;
      fila = { ...fila, Pmin: vacio(roc.Pmin) ? 7 : roc.Pmin };
    }
    /* K del rociador por piso: nace con el valor EFECTIVO (la global del proyecto o 5,6
       gpm/psi½, el usual de NFPA 13) como valor inicial editable — no es garantía de compatibilidad
       con todo rociador o riesgo. Un valor digitado antes NO se toca. */
    if (vacio(r.K)) {
      cambio = true;
      fila = { ...fila, K: vacio(roc.K) ? 5.6 : roc.K };
    }
    return fila;
  });

  /* Proyectos guardados ANTES del «Nivel tipo» tenían `pisoTipo` (como planta) pero no
     `tipoRep`: sin esto el ★ caía en el primer piso de la tabla, que no era quien lo definió.
     Se normaliza EN CARGA (idempotente, sin migración): cada tipo apunta a su primer piso vivo. */
  const tipos = [...new Set(rows.map((r) => normalizarTipo(r.pisoTipo)).filter(Boolean))];
  const tipoRep: Record<string, string> = {};
  for (const t of tipos) {
    const guardado = String(est.pisos.tipoRep?.[t] || '').trim();
    const delTipo = rows.filter((r) => normalizarTipo(r.pisoTipo) === t);
    tipoRep[t] = delTipo.find((r) => r.nombre === guardado)?.nombre || delTipo[0]?.nombre || '';
  }
  const actual = est.pisos.tipoRep || {};
  /* Comparar POR TIPO, no por JSON: el orden de las claves guardadas no debe provocar un
     cambio (y por tanto un autoguardado) en cada carga. */
  if (
    tipos.some(
      (t) =>
        !actual[t] || !rows.some((r) => normalizarTipo(r.pisoTipo) === t && r.nombre === actual[t]),
    ) ||
    Object.keys(actual).some((t) => !tipos.includes(t))
  ) {
    cambio = true;
  }

  /* El material de cada red y de sus filas NO se siembra (ped. usuario 2026-11-20): nace
     vacío y el diseñador elige (el motor cae a Acero SCH 40 al calcular). */
  /* VM por defecto en el catálogo (ped. usuario 2026-12-17): si el catálogo guardado es el
   *  default viejo intacto (VA,DF,CW,VG,VAN,FY), se le añade la mariposa; un catálogo
   *  editado por el usuario (incl. VM borrado a propósito) no se toca. */
  let esp = est.esp;
  const codigosEsp = (esp || []).map((e) => String(e.cod || '').toUpperCase());
  const defViejo = ['VA', 'DF', 'CW', 'VG', 'VAN', 'FY'];
  if (codigosEsp.length === defViejo.length && defViejo.every((c) => codigosEsp.includes(c))) {
    const vm = ESP_DEF().find((e) => e.cod === 'VM');
    if (vm) {
      esp = [...(esp || []), vm];
      cambio = true;
    }
  }
  if (!cambio) return est;
  return {
    ...est,
    meta,
    local,
    clas,
    roc,
    tub,
    mang,
    sp,
    sia,
    bomba,
    mont,
    ...(esp !== est.esp ? { esp } : {}),
    pisos: { ...est.pisos, rows, tipoRep: tipos.length ? tipoRep : est.pisos.tipoRep },
  };
}
