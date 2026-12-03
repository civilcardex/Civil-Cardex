/** Evaluación de una regla normativa con los datos del proyecto. Devuelve siempre la cita y el
 *  estado: un valor referencial, incompleto o pendiente NUNCA produce CUMPLE. Ej: DN 15 con
 *  2,20 m/s en Perú → NO CUMPLE con IS.010 2.3.f. */
import type { ReglaNormativa } from './rules.ts';

export type EstadoChequeo =
  | 'CUMPLE'
  | 'NO CUMPLE'
  | 'PENDIENTE'
  | 'REVISION'
  | 'NO APLICA'
  | 'REFERENCIAL'
  | 'CRITERIO'
  | 'SIN CALCULAR'
  | 'SIN COBERTURA';

export interface EntradaRegla {
  /** Valor medido/calculado en las unidades de la regla. */
  valor?: number | null;
  /** Diámetro nominal en pulgadas ('0.5', '0.75', '1'…). */
  dn?: string | number | null;
  /** Evidencia registrada para requisitos de revisión manual. */
  evidencia?: boolean;
  /** Número de expediente o motivo profesional escrito para la revisión. */
  referencia?: string;
  /** Identificador de la fila que produjo el resultado. */
  tramo?: string;
  /**false = la condición de aplicación no se cumple (se documenta en la celda). */
  aplica?: boolean;
}

export interface ChequeoNormativo {
  reglaId: string;
  estado: EstadoChequeo;
  valor: number | null;
  limite: number | null;
  unidad: string;
  cita: string;
  url: string;
  tabla: string;
  ubicacion: string;
  /** Datos que faltan para resolver el chequeo; se muestran en la tooltip. */
  faltan: string[];
  nota?: string;
}

/** Cita corta con documento, edición, numeral y enlace (misma en tabla, resumen y memoria). */
export function citaRegla(regla: ReglaNormativa): string {
  return `${regla.documento} ${regla.edicion} ${regla.numeral}`.trim();
}

/** Evalúa una regla. `clase: local` exige valor y fila de diámetro; `referencial`, `criterio`,
 *  `pendiente` y `revision_manual` tienen estados propios y no se pintan como cumplimiento. */
export function evaluarRegla(regla: ReglaNormativa, entrada: EntradaRegla = {}): ChequeoNormativo {
  const base = {
    reglaId: entrada.tramo ? `${regla.id}:${entrada.tramo}` : regla.id,
    valor: entrada.valor ?? null,
    limite: null as number | null,
    unidad: regla.magnitud?.unidad ?? '',
    cita: citaRegla(regla),
    url: regla.url,
    tabla: regla.tabla,
    ubicacion: entrada.tramo ? `${regla.ubicacion} · ${entrada.tramo}` : regla.ubicacion,
    faltan: [] as string[],
    nota: entrada.referencia
      ? `${regla.nota ?? ''} Referencia del proyecto: ${entrada.referencia}`.trim()
      : regla.nota,
  };
  const aplica = entrada.aplica !== false;
  if (!aplica)
    return regla.clase === 'revision_manual' && !entrada.referencia?.trim()
      ? { ...base, estado: 'REVISION', faltan: ['motivo documentado de no aplicación'] }
      : { ...base, estado: 'NO APLICA' };
  if (regla.clase === 'referencial') return { ...base, estado: 'REFERENCIAL' };
  if (regla.clase === 'criterio') return { ...base, estado: 'CRITERIO' };
  if (regla.clase === 'pendiente')
    return { ...base, estado: 'PENDIENTE', faltan: ['cotejo del numeral local'] };
  if (regla.clase === 'revision_manual')
    return entrada.evidencia
      ? { ...base, estado: 'CUMPLE' }
      : { ...base, estado: 'REVISION', faltan: ['evidencia registrada'] };

  const mag = regla.magnitud;
  if (!mag || (!mag.porDn && mag.valor === undefined)) return { ...base, estado: 'SIN CALCULAR' };
  const limite = mag.porDn
    ? mag.porDn[
        String(entrada.dn ?? '')
          .trim()
          .toLowerCase()
      ]
    : mag.valor;
  if (limite === undefined) {
    return {
      ...base,
      estado: 'PENDIENTE',
      faltan: [`fila para el diámetro ${String(entrada.dn ?? '?')}`],
    };
  }
  if (entrada.valor == null || !Number.isFinite(entrada.valor)) {
    return { ...base, estado: 'PENDIENTE', limite, faltan: [regla.entrada] };
  }
  const cumple = mag.operador === '<=' ? entrada.valor <= limite : entrada.valor >= limite;
  return { ...base, estado: cumple ? 'CUMPLE' : 'NO CUMPLE', limite };
}

/** Peor estado de una lista: el resumen prioriza incumplimiento, revisión, pendiente y
 *  sin calcular; solo devuelve CUMPLE si todas las reglas aplicables se resolvieron. */
export function peorEstado(items: ChequeoNormativo[]): EstadoChequeo {
  const prioridad: EstadoChequeo[] = [
    'NO CUMPLE',
    'REVISION',
    'PENDIENTE',
    'SIN CALCULAR',
    'REFERENCIAL',
    'CRITERIO',
    'SIN COBERTURA',
    'NO APLICA',
    'CUMPLE',
  ];
  for (const e of prioridad) if (items.some((x) => x.estado === e)) return e;
  return 'CUMPLE';
}
