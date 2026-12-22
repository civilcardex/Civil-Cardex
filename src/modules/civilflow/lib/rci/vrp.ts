/**
 * VRP (Válvula Reductora de Presión) de derivación: convierte el dato del fabricante
 * en metros equivalentes (Leq) con la pérdida unitaria J (psi/m) del tramo real.
 * Ej: Victaulic de 4" en acero → 9 m; con J=0,20 psi/m son 1,80 psi de fricción,
 * y el diferencial mínimo de regulación (5,8 psi) se verifica aparte, no se suma.
 */
import { num, parseEsp, pfUnit } from './hydraulics';
import { canonicalRciPipeMaterial } from './tables';

/** Perfil de fabricante elegido en el proyecto: tabla identificada o datos digitados. */
export type PerfilVrpId = 'victaulic867' | 'manual';

/** Modos de pérdida aceptados: tabla por Ø, Leq directa, punto ΔP/Qref, L/D o curva. */
export type ModoVrp = 'tablaVictaulic' | 'leqDirecta' | 'puntoRef' | 'LD' | 'curva';

/**
 * Tabla Victaulic 867-42T-20 rev. C (no adjudicada: solo perfil seleccionable):
 * Leq (m) en acero por tamaño nominal. Ej: 4" → 9 m (no interpolar entre tamaños).
 */
export const VRP_VICTAULIC_867_LEQ_ACERO_M: Record<string, number> = {
  '1 1/2"': 2,
  '2"': 5,
  '2 1/2"': 9,
  '3"': 7,
  '4"': 9,
  '6"': 15,
  '8"': 27,
  '10"': 62,
};

/** Diferencial mínimo de regulación (psi) del mismo modelo: límite inferior aparte de la fricción. */
export const VRP_VICTAULIC_867_DIF_MIN_REG_PSI = 5.8;

/** Ficha identificada del perfil Victaulic: modelo, revisión, material, unidad y fuente. */
export const PERFIL_VRP_VICTAULIC_867 = {
  id: 'victaulic867' as PerfilVrpId,
  modelo: '867-42T-20',
  revision: 'C',
  material: 'Acero',
  unidad: 'm',
  fuente: 'Victaulic I-867-42T-20 rev. C, tabla 2 (PDF p.4)',
  leqPorDnM: VRP_VICTAULIC_867_LEQ_ACERO_M,
  difMinRegulacionPsi: VRP_VICTAULIC_867_DIF_MIN_REG_PSI,
} as const;

/** Un punto publicado de curva de fricción: caudal Q (gpm) y caída ΔP (psi). */
export interface PuntoCurvaVrp {
  q: number;
  dp: number;
}

/** Datos de entrada para resolver una VRP: modo, Ø/material/Q locales y J (psi/m) del tramo.
 *  J puede venir precalculado (pfUnit con el material y Ø interior reales) o derivarse de C/idmm. */
export interface VrpEntrada {
  modo: string;
  dn?: string | null;
  mat?: string | null;
  Q?: number | null;
  J?: number | null;
  C?: number | null;
  idmm?: number | null;
  leqDirecta?: number | string | null;
  dpRef?: number | string | null;
  qRef?: number | string | null;
  valorLD?: number | string | null;
  curva?: PuntoCurvaVrp[] | null;
}

/** Resultado de resolver la fricción de una VRP: Leq (m) y ΔP de fricción (psi).
 *  `pendiente` trae el motivo cuando falta dato o está fuera de rango (nunca 0 silencioso);
 *  `difMinRegulacionPsi` es el mínimo de regulación aparte (solo tabla Victaulic). */
export interface VrpResolucion {
  leq: number | null;
  dpFriccion: number | null;
  pendiente?: string;
  motivo: string;
  difMinRegulacionPsi?: number | null;
}

/** Normaliza un Ø comercial a la llave de NOM ('4"', '2 1/2"'). Ej: '4″' → '4"'; 4 → '4"'. */
function dnNorm(dn: string | number | null | undefined): string {
  if (dn === null || dn === undefined) return '';
  const s = String(dn).replace(/[″”]/g, '"').replace(/\s+/g, ' ').trim();
  if (/^\d+(?:\.\d+)?$/.test(s)) return `${s}"`;
  return s;
}

/** Leq (m) de tabla Victaulic para un Ø nominal, o null si no está publicado. Ej: '4"' → 9. */
export function leqTablaVictaulic(dn: string | number | null | undefined): number | null {
  const clave = dnNorm(dn);
  if (Object.hasOwn(VRP_VICTAULIC_867_LEQ_ACERO_M, clave))
    return VRP_VICTAULIC_867_LEQ_ACERO_M[clave];
  const pulg: Record<number, number> = { 1.5: 2, 2: 5, 2.5: 9, 3: 7, 4: 9, 6: 15, 8: 27, 10: 62 };
  const m = clave
    .replace('"', '')
    .trim()
    .match(/^(\d+(?:\.\d+)?)(?:\s+(\d+)\s*\/\s*(\d+))?$/);
  if (!m) return null;
  const valor = Number(m[1]) + (m[2] ? Number(m[2]) / Number(m[3]) : 0);
  return pulg[valor] ?? null;
}

const pendiente = (motivo: string, extra: Partial<VrpResolucion> = {}): VrpResolucion => ({
  leq: null,
  dpFriccion: null,
  pendiente: motivo,
  motivo,
  difMinRegulacionPsi: null,
  ...extra,
});

/**
 * Resuelve la fricción de UNA VRP en su derivación: tabla por Ø, Leq directa, punto de
 * referencia ΔPref/Qref (ΔP = ΔPref·(Q/Qref)^1,85) o curva publicada interpolada.
 * Ej: punto-ref con ΔPref=3 psi, Qref=Q y J=0,15 psi/m → Leq 20 m y 3 psi (nunca 6).
 * Sin dato válido, fuera de rango o curva sin puntos: pendiente con motivo, jamás 0 ni extrapolación.
 * A caudal cero no divide por J: la tabla/Leq directa se muestran con ΔP=0 y la inferida queda pendiente.
 */
export function resolverVrp(e: VrpEntrada): VrpResolucion {
  const modoRaw = String(e.modo || '').trim();
  const Q = e.Q === null || e.Q === undefined ? NaN : Number(e.Q);
  const qOk = Number.isFinite(Q) && Q >= 0;
  let J = e.J === null || e.J === undefined ? NaN : Number(e.J);
  if (!Number.isFinite(J) && qOk && e.C !== null && e.C !== undefined && e.idmm) {
    const C = Number(e.C),
      idmm = Number(e.idmm);
    if (Number.isFinite(C) && C > 0 && Number.isFinite(idmm) && idmm > 0) J = pfUnit(Q, C, idmm);
  }
  const jOk = Number.isFinite(J) && J >= 0;

  const conJ = (leq: number, difMin: number | null, motivo: string): VrpResolucion => {
    if (!qOk)
      return pendiente('Falta el caudal local de la derivación (Q) para la VRP.', {
        difMinRegulacionPsi: difMin,
      });
    if (Q === 0)
      return {
        leq,
        dpFriccion: 0,
        motivo: `${motivo} A caudal cero la fricción es 0 y no se divide por J.`,
        difMinRegulacionPsi: difMin,
      };
    if (!jOk)
      return {
        leq,
        dpFriccion: null,
        pendiente: `Falta J (pérdida unitaria) del tramo de la VRP: no se puede valorar la fricción de ${leq} m.`,
        motivo,
        difMinRegulacionPsi: difMin,
      };
    return { leq, dpFriccion: J * leq, motivo, difMinRegulacionPsi: difMin };
  };

  if (['tablaVictaulic', 'victaulic867', 'tabla'].includes(modoRaw)) {
    const mat = canonicalRciPipeMaterial(e.mat || undefined);
    if (mat && !mat.startsWith('Acero')) {
      return pendiente(`La tabla Victaulic 867-42T-20 es para acero; el tramo es ${mat}.`, {
        difMinRegulacionPsi: VRP_VICTAULIC_867_DIF_MIN_REG_PSI,
      });
    }
    const leq = leqTablaVictaulic(e.dn);
    if (leq === null) {
      return pendiente(
        `Sin Leq Victaulic 867-42T-20 publicada para Ø ${dnNorm(e.dn) || 'sin definir'}: no interpolar entre tamaños.`,
        { difMinRegulacionPsi: VRP_VICTAULIC_867_DIF_MIN_REG_PSI },
      );
    }
    return conJ(
      leq,
      VRP_VICTAULIC_867_DIF_MIN_REG_PSI,
      'Tabla Victaulic 867-42T-20 (acero) por Ø.',
    );
  }

  if (['leqDirecta', 'Leq', 'leq'].includes(modoRaw)) {
    const v = num(e.leqDirecta);
    if (v === null || !(v > 0))
      return pendiente('Falta la Leq directa documentada de la VRP (m > 0).');
    return conJ(v, null, 'Leq directa documentada de la VRP.');
  }

  if (['puntoRef', 'dp'].includes(modoRaw)) {
    const dpRef = num(e.dpRef),
      qRef = num(e.qRef);
    if (dpRef === null || !(dpRef > 0) || qRef === null || !(qRef > 0)) {
      return pendiente('Falta ΔPref (psi) y Qref (gpm) válidos de la VRP en el catálogo.');
    }
    if (!qOk) return pendiente('Falta el caudal local de la derivación (Q) para la VRP.');
    const dp = dpRef * Math.pow(Q / qRef, 1.85);
    if (Q === 0)
      return {
        leq: null,
        dpFriccion: 0,
        pendiente: 'A caudal cero la Leq inferida por división queda indeterminada (J = 0).',
        motivo: 'Punto de referencia a caudal cero.',
        difMinRegulacionPsi: null,
      };
    if (!jOk || !(J > 0))
      return pendiente('J del tramo nula o sin dato: no se puede convertir ΔP a Leq.', {
        dpFriccion: dp,
      });
    return {
      leq: dp / J,
      dpFriccion: dp,
      motivo: 'Punto ΔPref/Qref aproximado, convertido a Leq con la J del tramo.',
      difMinRegulacionPsi: null,
    };
  }

  if (modoRaw === 'LD') {
    const v = num(e.valorLD),
      idmm = e.idmm === null || e.idmm === undefined ? NaN : Number(e.idmm);
    if (v === null || !(v > 0) || !(idmm > 0))
      return pendiente('Falta L/D o el diámetro interior para la Leq de la VRP.');
    return conJ((v * idmm) / 1000, null, 'Leq = L/D × diámetro interior de la VRP.');
  }

  if (['curva', 'curve'].includes(modoRaw)) {
    const pts = (e.curva || [])
      .filter((p) => Number.isFinite(p.q) && Number.isFinite(p.dp) && p.q >= 0 && p.dp >= 0)
      .sort((a, b) => a.q - b.q);
    if (pts.length < 2)
      return pendiente('Sin curva de fricción del fabricante cargada para la VRP.');
    if (!qOk) return pendiente('Falta el caudal local de la derivación (Q) para la VRP.');
    if (Q < pts[0].q || Q > pts[pts.length - 1].q)
      return pendiente(
        `Q=${Q} gpm fuera del rango publicado de la curva (${pts[0].q}–${pts[pts.length - 1].q} gpm): no extrapolar.`,
      );
    let dp = pts[pts.length - 1].dp;
    for (let i = 1; i < pts.length; i++) {
      if (Q <= pts[i].q) {
        const [a, b] = [pts[i - 1], pts[i]];
        dp = b.q === a.q ? b.dp : a.dp + ((Q - a.q) / (b.q - a.q)) * (b.dp - a.dp);
        break;
      }
    }
    if (Q === 0)
      return {
        leq: null,
        dpFriccion: dp,
        pendiente: 'A caudal cero la Leq inferida por división queda indeterminada (J = 0).',
        motivo: 'Curva de fricción a caudal cero.',
        difMinRegulacionPsi: null,
      };
    if (!jOk || !(J > 0))
      return pendiente('J del tramo nula o sin dato: no se puede convertir ΔP a Leq.', {
        dpFriccion: dp,
      });
    return {
      leq: dp / J,
      dpFriccion: dp,
      motivo: 'Curva de fricción publicada interpolada en el rango.',
      difMinRegulacionPsi: null,
    };
  }

  if (['sinDatos', 'manual', ''].includes(modoRaw)) {
    return pendiente(
      'Falta la ficha de pérdida de la VRP (tabla Victaulic o ΔPref/Qref / Leq directa en el catálogo).',
    );
  }
  return pendiente(`Modo de pérdida de la VRP no soportado («${modoRaw}»).`);
}

/** Cuántas ocurrencias VRP trae un texto esp («VA+2VRP» → 2). Ej: '' → 0. */
export function contarVrpEnEsp(esp: string | null | undefined): number {
  return parseEsp(esp).reduce((s, t) => s + (t.cod === 'VRP' ? t.n : 0), 0);
}

/** Quita UNA ocurrencia VRP del texto esp (la gestionada por la VRP automática ya convertida a Leq).
 *  Ej: 'VA+VRP' → 'VA'; '2VRP' → 'VRP'; 'VRP' → ''. Sin VRP devuelve el texto tal cual. */
export function quitarUnaVrpDelEsp(esp: string | null | undefined): string {
  let quitada = false;
  const partes: string[] = [];
  for (const { n, cod } of parseEsp(esp)) {
    if (cod === 'VRP' && !quitada) {
      quitada = true;
      if (n > 2) partes.push(`${n - 1}VRP`);
      else if (n === 2) partes.push('VRP');
      continue;
    }
    partes.push(`${n > 1 ? n : ''}${cod}`);
  }
  return partes.join('+');
}
