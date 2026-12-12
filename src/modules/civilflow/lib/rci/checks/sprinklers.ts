/**
 * Verificaciones de rociadores: separaciones S/L, área por rociador, distancia a muro (DMR),
 * rociadores en operación y su caudal; y dos de criterios por tipología: duración de la
 * descarga y techo alto. Ej: S = 2,4 m con S máx. 4,6 → "2,4 ≤ 4,6 m" en CUMPLE.
 */
import { fmtEs as f1 } from '../fmtEs.ts';
import { num } from '../hydraulics';
import { HZ } from '../tables';
import type { ChecksCtx, TpsItem } from './helpers';

/** Tipología cuyo dimensionamiento NO se da por válido: (1) un piso con zona por encima de 3,66 m
 *  de arrume → revisión hasta corregir la ficha; (2) sin riesgo declarado → pendiente (la densidad
 *  y el área saldrían del mínimo de norma sin respaldo del diseñador). Devuelve null si nada aplica. */
function sinDimensionValido(t: TpsItem): { st: string; val: string; guide: string } | null {
  if (t.fueraAlcance.length) {
    const pisos = t.fueraAlcance.join(', ');
    return {
      st: 'REVISAR',
      val: `Fuera del alcance · ${pisos}`,
      guide: `Una zona de almacenamiento de ${pisos} supera 3,66 m de arrume: el dimensionamiento de ese piso no es válido con criterios de ocupación hasta corregir la ficha (NFPA 13 cap. 20–25).`,
    };
  }
  if (!String(t.riesgo || '').trim())
    return {
      st: 'PENDIENTE',
      val: 'Sin riesgo declarado en el piso base',
      guide:
        'Elija el riesgo en Pisos del edificio: sin él la densidad y el área de diseño no están verificadas.',
    };
  return null;
}

/* S/L por FILA de Pisos del edificio (ped. usuario 2026-11-18): el chequeo lee las CELDAS
 * de la tabla. S debe cumplir 1,8 ≤ S ≤ máximo de SU riesgo (1,8 m es la separación mínima
 * entre rociadores); L solo L ≤ máximo (el mínimo de 1,8 m se mide entre centros reales en el
 * plano, no entre ramales). Sin valor en la celda → PENDIENTE nombrando el piso (antes leía el
 * agregado de tipologías y mostraba «0,00» cuando la fila del representante estaba vacía). */
/** Chequea por piso las separaciones S (entre rociadores) y L (entre ramales) contra el máximo de SU
 *  riesgo, en metros. Ej: S = 2,4 m con S máx. 4,6 → CUMPLE; celda vacía o piso sin riesgo → PENDIENTE. */
function chequearSl(ctx: ChecksCtx, k: 'S' | 'L'): void {
  const { st, add, cita } = ctx;
  const lab =
    k === 'S'
      ? 'Separación entre rociadores 1,8 m ≤ S ≤ S máx. (por piso)'
      : 'Separación entre ramales L ≤ L máx. (por piso)';
  /* Riesgo por fila: solo el declarado en esa fila. Un piso SIN riesgo queda PENDIENTE:
     asignarle «Riesgo leve» en silencio producía cheques falsamente favorables. */
  const filas = (st.pisos.rows || [])
    .map((r, i) => ({ r, i, riesgo: String(r.riesgo || '').trim() }))
    .filter(({ riesgo }) => riesgo !== 'Sin rociadores');
  if (!filas.length) {
    add(
      lab,
      'PENDIENTE',
      'Sin pisos con rociadores',
      cita,
      'Defina pisos en el plano o asigne riesgo en Pisos del edificio.',
      ['tipologias', 'pisos'],
    );
    return;
  }
  const pend: string[] = [];
  const mal: string[] = [];
  filas.forEach(({ r, i, riesgo }) => {
    const nom = r.nombre || `Piso ${i + 1}`;
    if (!riesgo) {
      pend.push(`${nom} (sin riesgo)`);
      return;
    }
    const hz = HZ[riesgo];
    if (!hz) {
      pend.push(`${nom} (riesgo desconocido)`);
      return;
    }
    const max = k === 'S' ? hz.s : hz.l;
    const v = num(r[k]);
    if (!v || v <= 0) pend.push(nom);
    else if ((k === 'S' && v < 1.8 - 1e-9) || v > max + 1e-9)
      mal.push(`${nom}: ${f1(v)} m (${k === 'S' ? `rango 1,8–${f1(max)}` : `máx. ${f1(max)}`} m)`);
  });
  if (mal.length) {
    add(
      lab,
      'NO CUMPLE',
      mal.slice(0, 4).join(' · ') + (mal.length > 4 ? ` · y ${mal.length - 4} más` : ''),
      cita,
      k === 'S'
        ? 'Corrija la columna S en Pisos del edificio: 1,80 m ≤ S ≤ máximo del riesgo. El mínimo también se comprueba entre centros de rociador en el plano.'
        : 'Corrija la columna L en Pisos del edificio: L ≤ máximo del riesgo. El mínimo de 1,80 m se comprueba entre rociadores en el plano.',
      ['tipologias', 'pisos'],
    );
  } else if (pend.length) {
    add(
      lab,
      'PENDIENTE',
      `Sin dato: ${pend.slice(0, 4).join(', ')}${pend.length > 4 ? ` y ${pend.length - 4} más` : ''}`,
      cita,
      k === 'S'
        ? 'Defina la columna S en Pisos del edificio (1,80 m ≤ S ≤ máximo del riesgo).'
        : 'Defina la columna L en Pisos del edificio (L ≤ máximo del riesgo).',
      ['tipologias', 'pisos'],
    );
  } else {
    add(lab, 'CUMPLE', `${k} en rango en los ${filas.length} piso(s)`, cita, '', undefined);
  }
}

/** Separación entre rociadores y entre ramales, área por rociador y distancia a muro (por
 *  tipología); rociadores en operación y caudal ≥ densidad × área (con red calculada). */
export function verificarRociadores(ctx: ChecksCtx): void {
  const { st, addT, cita, tpsRed } = ctx;
  /* S y L se verifican contra las CELDAS de la tabla Pisos del edificio (una fila por piso). */
  chequearSl(ctx, 'S');
  chequearSl(ctx, 'L');
  addT('Área por rociador ≤ cobertura máxima', cita, ['tipologias', 'pisos'], (t) => {
    const fuera = sinDimensionValido(t);
    if (fuera) return fuera;
    const o = t.ro;
    /* Con S o L vacíos el área es 0: «0 ≤ cobertura» NO es cumplimiento. */
    if (!((num(o.S) ?? 0) > 0 && (num(o.L) ?? 0) > 0))
      return {
        st: 'PENDIENTE',
        val: 'Sin S o L válidos en el piso base',
        guide:
          'Defina S y L (separación de rociadores y de ramales) antes de verificar la cobertura.',
      };
    return {
      st: o.Areal <= o.Acmax ? 'CUMPLE' : 'NO CUMPLE',
      val: `${f1(o.Areal, 0)} ≤ ${o.Acmax} ft²`,
      guide: `Reduzca el área efectiva por rociador (S_ef × L_ef) a ${f1(o.Acmax * 0.092903)} m² o menos. Con S_ef = ${f1(o.Sef)} m, L_ef ≤ ${f1((o.Acmax * 0.092903) / o.Sef)} m. S_ef = max(S, 2·Dmuro) y L_ef = max(L, 2·Dmuro): el rociador junto al muro cubre también hasta el muro.`,
    };
  });
  const autoG = !!(st.auto && st.auto.on);
  addT(
    'Rociadores en operación ≥ requeridos por el área de diseño',
    cita,
    ['hidraulica'],
    (t) => {
      const fuera = sinDimensionValido(t);
      if (fuera) return fuera;
      /* Nreq = 0 porque no hay S/L: 0 ≥ 0 NO acredita nada. */
      if (!((num(t.ro.S) ?? 0) > 0 && (num(t.ro.L) ?? 0) > 0) || !(t.ro.Nreq > 0))
        return {
          st: 'PENDIENTE',
          val: 'Sin área de diseño válida (S/L o Nreq)',
          guide:
            'Defina S y L en Pisos del edificio; sin ellos no se puede exigir un número de rociadores.',
        };
      return {
        st: t.Nop >= t.ro.Nreq ? 'CUMPLE' : 'NO CUMPLE',
        val: `${t.Nop} ≥ ${t.ro.Nreq}`,
        guide: autoG
          ? `Faltan ${t.ro.Nreq - t.Nop} rociadores con flujo conectados a la red. Agregue ramales en PLANO (del más remoto hacia el montante) o revise las conexiones de los nudos.`
          : `Faltan ${t.ro.Nreq - t.Nop} rociadores en el cálculo. Active la red automática o conecte más ramales (columna «Ramal conectado»).`,
      };
    },
    tpsRed,
  );
  addT(
    'Caudal de rociadores ≥ densidad × área de diseño',
    cita,
    ['hidraulica'],
    (t) => {
      const fuera = sinDimensionValido(t);
      if (fuera) return fuera;
      if (!((num(t.ro.S) ?? 0) > 0 && (num(t.ro.L) ?? 0) > 0) || !(t.ro.Nreq > 0))
        return {
          st: 'PENDIENTE',
          val: 'Sin área de diseño válida',
          guide: 'Defina S y L en Pisos del edificio antes de comparar caudales.',
        };
      return {
        st: t.Qroc >= t.ro.Qteo - 0.01 ? 'CUMPLE' : 'NO CUMPLE',
        val: `${f1(t.Qroc, 1)} ≥ ${f1(t.ro.Qteo, 1)} gpm`,
        guide:
          'El caudal calculado no alcanza la densidad × área. Revise el K, la presión mínima y que todos los rociadores del área estén incluidos.',
      };
    },
    tpsRed,
  );
}

/** Duración de la descarga adoptada ≥ mínima de la tabla de densidad/área (NFPA 13). */
export function verificarDuracion(ctx: ChecksCtx): void {
  const { st, addT } = ctx;
  addT(
    'Duración adoptada ≥ mínima',
    'NFPA 13 (edición según jurisdicción) Tabla 19.2.3.1.1',
    ['entradas', 'mang.duracion'],
    (t) => {
      const o = t.ro,
        d = num(st.mang.duracion) || o.dmin;
      return {
        st: d >= o.dmin ? 'CUMPLE' : 'NO CUMPLE',
        val: `${d} ≥ ${o.dmin} min`,
        guide:
          o.dmin === o.dmax
            ? `Adopte una duración de ${o.dmin} min o más.`
            : `Adopte una duración de ${o.dmin} min o más (rango ${o.dmin} a ${o.dmax} min).`,
      };
    },
  );
}

/** Techo ≤ 9,14 m (30 ft): por encima aplican los criterios de techos altos de NFPA 13. */
export function verificarTecho(ctx: ChecksCtx): void {
  const { addT } = ctx;
  addT(
    'Techo ≤ 9,14 m (30 ft) para criterios estándar',
    'NFPA 13 (edición según jurisdicción) cap. 19',
    ['entradas', 'clas.htecho'],
    (t) => {
      const h = t.ro.HtFt / 3.28084;
      /* Sin altura de techo del piso no se verifica; por encima de 9,14 m el módulo no modela
         los techos altos: queda en revisión técnica. Ninguno de los dos casos es «Cumple». */
      if (!(t.ro.HtFt > 0))
        return {
          st: 'PENDIENTE',
          val: 'Sin altura de techo del piso',
          guide:
            'Digite la altura de techo (m) del piso en Pisos del edificio para verificar el límite de 9,14 m.',
        };
      return {
        st: h <= 9.14 ? 'CUMPLE' : 'REVISAR',
        val: h <= 9.14 ? `${f1(h)} m` : `${f1(h)} m · Revisión técnica`,
        guide:
          'Con techos de más de 9,14 m aplique los requisitos de techos altos de NFPA 13 (edición según jurisdicción) (densidad mínima y aumento de área según riesgo y K).',
      };
    },
  );
}
