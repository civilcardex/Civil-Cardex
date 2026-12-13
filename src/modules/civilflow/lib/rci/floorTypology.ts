/**
 * Tipología de pisos: agrupa pisos con criterios equivalentes para compartir el cálculo.
 * Ej: dos plantas iguales comparten tipología, pero se separan si una cambia su presión
 * mínima (Pmin) u otro criterio de la llave (critKey).
 */
import { num } from './hydraulics';
import { criterios } from './criteria';
import { normalizarTipo, repDeTipo } from '../../utils/rci/rciTypes.ts';
import { round2 } from '../../../../utils/round.ts';
import type { Criterios, NumIn, PisoRow, RciState, Tips, Tipologia } from './types';

/** Redondeo a 2 decimales para las llaves de agrupación (evita que 6.1 vs 6.100001 separe pisos). */
const r2 = (v: unknown): number | null => {
  const n = num(v);
  return n === null ? null : round2(n);
};

/** Llave de criterios de un piso: riesgo, sistema, techo, QR, construcción, pendiente, ocultos,
 *  K, S, L, DMR (distancia máxima de rociador a muro) (+ planta). Pisos con la misma llave y
 *  planta comparten tipología y red; null si el piso es «Sin rociadores». Ej: dos pisos iguales
 *  con Pmin de 7 y 12 psi → llaves distintas. */
export const critKey = (
  p: {
    riesgo: string;
    sistema: string;
    htecho: NumIn;
    qr: string;
    constr: string;
    techoIncl: string;
    ocultoComb: string;
    K: NumIn;
    Pmin?: NumIn;
    S: NumIn;
    L: NumIn;
    Dmuro?: NumIn;
    planta?: string;
  },
  planta = true,
  dmuroGlobal?: NumIn,
  pminGlobal?: NumIn,
): string | null =>
  p.riesgo === 'Sin rociadores'
    ? null
    : JSON.stringify([
        p.riesgo,
        p.sistema,
        r2(p.htecho),
        p.qr,
        p.constr,
        p.techoIncl,
        p.ocultoComb,
        r2(p.K),
        /* Pmin EFECTIVA: la red compartida calcula con la del representante; dos pisos con
           7 y 12 psi no pueden agruparse aunque el resto de criterios coincida. */
        r2(p.Pmin === undefined || p.Pmin === '' || p.Pmin === null ? pminGlobal : p.Pmin),
        r2(p.S),
        r2(p.L),
        /* DMR EFECTIVO: vacío hereda la global, igual que en el cálculo — si no, un piso con
           DMR vacío y otro con la global escrita se separarían pese a calcular igual. */
        r2(p.Dmuro === undefined || p.Dmuro === '' || p.Dmuro === null ? dmuroGlobal : p.Dmuro),
        ...(planta
          ? [
              String(p.planta || '')
                .trim()
                .toUpperCase(),
            ]
          : []),
      ]);

/** Agrupa st.pisos.rows en tipologías: primero los pisos en "Auto" por llave de criterios,
 *  luego los forzados (tip ≠ "auto"). El representativo es, por defecto, el piso más alto.
 *  Ej: dos plantas con la misma llave comparten grupo y su representativo es la más alta. */
export function clasificar(st: RciState): Tips {
  const P = st.pisos,
    rows = P.rows;
  const nv = (i: number): number => {
    const n = num(rows[i].npt);
    return n === null ? 1e9 : n;
  };
  const idx = rows.map((_, i) => i).sort((a, b) => nv(a) - nv(b));
  const groups: Tipologia[] = [],
    byKey: Record<string, Tipologia> = {},
    byTipoKey: Record<string, Tipologia> = {},
    tipOf: (string | null)[] = rows.map(() => null);
  /* Los grupos por «Nivel tipo» usan ids TTn: los forzados legados (tip='T1') siguen
     apuntando a los automáticos Tn y nunca se mezclan con un tipo recién creado. */
  const porId = new Map<string, Tipologia>();
  let nTipo = 0,
    nAuto = 0;
  const newGroup = (k: string | null, tipo?: string): Tipologia => {
    const g: Tipologia = {
      id: tipo ? `TT${++nTipo}` : `T${++nAuto}`,
      key: k,
      ...(tipo ? { tipo, variante: false } : {}),
      pisos: [],
      mixed: [],
      base: 0,
      auto: !tipo,
      highest: 0,
      rep: 0,
      roc: null as unknown as Criterios,
      hts: [],
      enEntradas: false,
      planta: 'A',
      riesgo: '',
    };
    groups.push(g);
    porId.set(g.id, g);
    if (k) {
      if (tipo) byTipoKey[k] = byTipoKey[k] || g;
      else byKey[k] = byKey[k] || g;
    }
    return g;
  };

  /* 1) «Nivel tipo»: mismo tipo + mismos criterios (sin planta) comparten UNA red (la del ★).
     Si un piso del tipo difiere en criterios, cae en otro grupo (variante) con su propia red. */
  idx.forEach((i) => {
    const p = rows[i],
      tipo = normalizarTipo(p.pisoTipo);
    if (!tipo) return;
    const k = critKey(p, false, st.roc.Dmuro, st.roc.Pmin);
    if (k === null) return;
    const llave = `${tipo}|${k}`;
    (byTipoKey[llave] || newGroup(llave, tipo)).pisos.push(i);
  });

  /* 2) Pisos SIN tipo: agrupamiento clásico por criterios (+ planta) y forzados legados. */
  idx.forEach((i) => {
    const p = rows[i];
    if (normalizarTipo(p.pisoTipo)) return;
    const k = critKey(p, true, st.roc.Dmuro, st.roc.Pmin);
    if (k === null || (p.tip && p.tip !== 'auto')) return;
    (byKey[k] || newGroup(k)).pisos.push(i);
  });
  idx.forEach((i) => {
    const p = rows[i];
    if (normalizarTipo(p.pisoTipo)) return;
    const k = critKey(p, true, st.roc.Dmuro, st.roc.Pmin);
    if (k === null || !p.tip || p.tip === 'auto') return;
    const g = porId.get(p.tip) || byKey[k] || newGroup(k);
    g.pisos.push(i);
  });
  groups.forEach((g) => {
    g.pisos.sort((a, b) => nv(a) - nv(b));
    g.pisos.forEach((i) => (tipOf[i] = g.id));
    /* Criterios: los del ★ en un «Nivel tipo»; en Auto, los del piso base clásico.
       Una sola pasada arma mixed (difieren de la llave) y base (coinciden). */
    const conTipo = !!g.tipo;
    g.mixed = [];
    const base: number[] = [];
    g.pisos.forEach((i) => {
      const k = conTipo
        ? `${g.tipo}|${critKey(rows[i], false, st.roc.Dmuro, st.roc.Pmin)}`
        : critKey(rows[i], true, st.roc.Dmuro, st.roc.Pmin);
      if (k !== g.key) g.mixed.push(i);
      else base.push(i);
    });
    let repI: number | undefined;
    if (conTipo) {
      /* El ★ es el PRIMERO que definió el tipo (guardado en tipoRep). Si no está en este
         grupo, es una variante: manda el primer piso del grupo y su propia red. */
      const nombre = repDeTipo(st, g.tipo!);
      for (const i of g.pisos) {
        if (rows[i].nombre && rows[i].nombre === nombre) {
          repI = i;
          break;
        }
      }
      g.variante = repI === undefined;
    } else {
      const repName = (P.rep || {})[g.id];
      for (const i of g.pisos) {
        if (rows[i].nombre && rows[i].nombre === repName) {
          repI = i;
          break;
        }
      }
      g.auto = repI === undefined;
    }
    g.highest = g.pisos[g.pisos.length - 1];
    g.rep = conTipo ? (repI ?? g.pisos[0]) : repI === undefined ? g.highest : repI;
    g.base = conTipo ? g.rep : (base[base.length - 1] ?? g.rep);
    const rp = rows[g.base];
    g.roc = criterios(
      {
        riesgo: rp.riesgo,
        sistema: rp.sistema,
        htecho: rp.htecho,
        qr: rp.qr,
        constr: rp.constr,
        techoIncl: rp.techoIncl,
        ocultoComb: rp.ocultoComb,
      },
      {
        K: rp.K,
        /* Pmin por piso (vacío = la global roc.Pmin), igual que S/L/K. */
        Pmin: rp.Pmin === undefined || rp.Pmin === '' ? st.roc.Pmin : rp.Pmin,
        /* S/L por piso con herencia de la global (igual que Pmin, ped. usuario 2026-11-19):
         *  vacíos en la fila → los de Entradas; sin esto el reparto de rociadores (Nramal/
         *  Nreq) da 0 y la tabla Fluyen queda toda en cero. */
        S: rp.S === undefined || rp.S === '' ? st.roc.S : rp.S,
        L: rp.L === undefined || rp.L === '' ? st.roc.L : rp.L,
        /* DMR vacío = la global (roc.Dmuro), igual que el resto de defaults del proyecto. */
        Dmuro: rp.Dmuro === undefined || rp.Dmuro === '' ? st.roc.Dmuro : rp.Dmuro,
      },
    );
    g.hts = [...new Set(g.pisos.map((i) => r2(rows[i].htecho)))];
    /* La llave compara el DMR EFECTIVO (vacío = la global, igual que la línea del criterio de
     * arriba): si comparara el crudo, una fila sin DMR no matchearía Entradas aunque el
     * criterio con el que se calcula sea idéntico. */
    g.enEntradas =
      critKey(rp, false, st.roc.Dmuro, st.roc.Pmin) ===
      critKey(
        {
          riesgo: st.clas.riesgo,
          sistema: st.clas.sistema,
          htecho: st.clas.htecho,
          qr: st.clas.qr,
          constr: st.clas.constr,
          techoIncl: st.clas.techoIncl,
          ocultoComb: st.clas.ocultoComb,
          K: st.roc.K,
          Pmin: st.roc.Pmin,
          S: st.roc.S,
          L: st.roc.L,
          Dmuro: st.roc.Dmuro,
        },
        false,
        st.roc.Dmuro,
        st.roc.Pmin,
      );
    /* Planta de la tipología: la sembrada en la fila… salvo el fallback 'A' de cuando la
     * fila aún no tenía plano (o una clave sin red): si el planId real de la fila sí tiene
     * red en el estado, manda él — si no, la tipología queda «Sin red» pese a tener el
     * dibujo extraído bajo su plano (orig. usuario: Piso 2 completo y chip «Sin red»). */
    const filaBase = rows[g.base] as PisoRow & { planId?: string };
    const plantaFila = String(filaBase.planta || '')
      .trim()
      .toUpperCase();
    const planIdFila = String(filaBase.planId || '').trim();
    /* Solo se cura si la planta sembrada no tiene red Y (es el fallback 'A'/vacía o el
     * planId real es numérico): una planta explícita de variante ('B' con planId de
     * ejemplo 'A') se respeta siempre. */
    const planIdNumerico = /^\d+$/.test(planIdFila);
    g.planta =
      planIdFila && !st.redes?.[plantaFila] && (planIdNumerico || !plantaFila || plantaFila === 'A')
        ? planIdFila
        : plantaFila || planIdFila || 'A';
    g.sistema = rows[g.base].sistema;
    g.riesgo = rp.riesgo;
  });
  /* Proyectos viejos guardaron `activa`/`rep` con ids Tn. Si el piso activo pasó a un
     «Nivel tipo» (TTn), el id ya no existe: se recupera por el NOMBRE del representativo. */
  const resolver = (id: string): string => {
    /* Primero la IDENTIDAD del piso que se estaba revisando: un Tn reutilizado por otro
       representativo no debe robarle la selección. Si no hay rep guardado, cae al id legado. */
    const nombre = (P.rep || {})[id];
    const porRep = nombre && groups.find((x) => rows[x.rep]?.nombre === nombre);
    if (porRep) return porRep.id;
    if (groups.some((g) => g.id === id)) return id;
    return id;
  };
  const activaId = resolver(P.activa || '');
  /* Si varias tipologías tienen los mismos criterios (difieren solo en la planta), "En cálculo" es la que se cargó */
  const match = groups.filter((g) => g.enEntradas);
  if (match.length > 1 && match.some((g) => g.id === activaId))
    match.forEach((g) => {
      g.enEntradas = g.id === activaId;
    });
  /* activeId replica el activeTipId() del HTML: la tipología activa de la UI o la primera */
  const activeId = (groups.find((x) => x.id === activaId) || groups[0] || { id: 'T1' }).id;
  return { groups, tipOf, idx, activeId };
}
