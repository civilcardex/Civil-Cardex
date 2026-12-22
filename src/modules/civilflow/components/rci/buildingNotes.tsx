/** Textos del perfil de presiones (datos, sin dibujo): notas técnicas PF_NOTAS, info lateral
 *  y diagnóstico piso a piso. Las filas siguen llevando el nombre de su piso. */
import type { PisoOut } from '../../lib/rci/types';
import { fmtNum } from './RCISvgSchemas';

/* ---------------- Textos del perfil (datos, sin dibujo) ---------------- */

/** Una nota técnica del perfil de presiones: título en negrita + cuerpo. */
export interface NotaRci {
  t: string;
  d: string;
}

/** Notas técnicas del perfil de presiones (el PF_NOTAS del HTML, como datos): estática vs
 *  componentes, VRP (Válvula Reductora de Presión), válvulas reguladoras 1½", zonas, jockey y
 *  cheques. Ej: pfNotas(edif.Pc).map(n => <li><b>{n.t}:</b> {n.d}</li>). */
export const PF_NOTAS = (Pc = 175): NotaRci[] => [
  {
    t: 'Estática y materiales',
    d: `la presión estática máxima debe compararse con la presión de trabajo de cada componente (tubería, uniones, válvulas, rociadores, mangueras). Los componentes estándar son de ${Pc} psi; por encima se requieren componentes listados de mayor presión (p. ej. clase 300).`,
  },
  {
    t: 'La VRP protege el piso, no el montante',
    d: 'se instala en la derivación, después de la VCP (Válvula de Control de Piso). El montante sigue con la presión completa a esa altura.',
  },
  {
    t: 'Válvula reguladora en salidas de 1½"',
    d: 'válvula de manguera listada con regulador incorporado, cuando la residual pasa de 100 psi. Un dispositivo restrictor solo limita con flujo; el regulador controla también la estática y es obligatorio si esta pasa de 175 psi. Es distinta de la VRP del piso.',
  },
  {
    t: 'Con VRP',
    d: 'manómetros antes y después, válvula de alivio aguas abajo y prueba periódica de la válvula.',
  },
  {
    t: 'Sobre 350 psi en el punto más bajo',
    d: 'se debe dividir el edificio en zonas de presión.',
  },
  {
    t: 'Jockey',
    d: 'se ajusta para parar cerca de la presión de cierre de la bomba principal más la succión mínima, y arrancar unos 10 psi abajo; la principal arranca 5 psi por debajo de la jockey. Así la red pasa casi todo el tiempo cerca de la estática máxima, y por eso esa presión es la que deben soportar los componentes.',
  },
  {
    t: 'Cheques de retención',
    d: 'NFPA 13 y 14 no los exigen a lo largo del montante ni en el conjunto de control del piso. Sí van en la descarga de la bomba, en la línea de la siamesa, en cada conexión de abastecimiento y entre zonas de presión. Un cheque intermedio en el montante suma pérdidas y puede impedir que el agua de la siamesa llegue a los pisos de abajo.',
  },
];

/** "Para qué sirve" del panel lateral del perfil (los 3 puntos del HTML, como datos). */
export const PERFIL_SIDE_INFO = (Pc = 175): NotaRci[] => [
  {
    t: '¿Alcanza arriba?',
    d: 'En cada piso la disponible debe superar la requerida: holgura ≥ 0.',
  },
  {
    t: '¿Se pasa abajo?',
    d: `La estática no debe exceder ${Pc} psi (componentes) ni la residual de las salidas de 1½" 100 psi.`,
  },
  {
    t: 'En reposo',
    d: '(franja gris) la jockey mantiene la red entre su arranque y su parada, fijados en la bomba; a cada piso llega ese valor menos 1,42 psi por metro de altura.',
  },
];

/** Una fila del panel lateral del perfil: estado (chip) + piso + texto del aviso. */
export interface FilaPerfilSide {
  st: string;
  piso: string;
  txt: string;
}

/** Diagnóstico piso a piso del perfil (el perfilSide del HTML, como datos): qué hacer en cada
 *  piso sin holgura, con VRP o válvula reguladora pendiente, más el aviso del montante cuando
 *  la estática supera Pc. Ej: perfilSideFilas(edif.pf, edif.Pc, edif.hmin). */
export function perfilSideFilas(pf: PisoOut[], Pc = 175, hmin = 0): FilaPerfilSide[] {
  const filas: FilaPerfilSide[] = [];
  for (const o of pf) {
    const a: string[] = [];
    let st = 'OK';
    if (!o.res) {
      a.push(o.f.sinRoc ? 'sin rociadores' : `tipología ${o.tId || ''} sin red`);
      st = 'PENDIENTE';
    } else if (!o.okH) {
      a.push(`faltan ${fmtNum(-(o.holg ?? 0) + hmin, 1)} psi: suba la bomba o reduzca pérdidas`);
      st = 'NO';
    }
    if (o.vrp) {
      /* En Auto la VRP se asume: solo se avisa si falta el dato o si no alcanza la presión
       * antes de la válvula. Incluida y correcta = nada que revisar aquí. */
      if (o.vrpPendiente) {
        a.push(
          `VRP incluida en la derivación (estática ${fmtNum(o.Pst, 1)} > ${Pc})${o.vrpSet ? `, ajuste ≈ ${o.vrpSet} psi` : ''}; falta el dato del fabricante`,
        );
        if (st === 'OK') st = 'REVISAR';
      } else if (o.vrpMargen !== null && o.vrpMargen !== undefined && o.vrpMargen < 0) {
        a.push(
          `VRP incluida en la derivación, pero la presión antes de la válvula no alcanza (margen ${fmtNum(o.vrpMargen, 1)} psi)`,
        );
        st = 'NO';
      }
    }
    if (o.vrpFalta) {
      a.push('requiere VRP y está marcada «No» en Tipologías');
      st = 'NO';
    }
    if (o.regFalta) {
      a.push(
        `requiere válvula reguladora y está marcada «No» en Tipologías (${
          o.regEst
            ? `estática ${fmtNum(o.PstS, 0)} psi > 175`
            : o.regRes
              ? `residual 1½" ${fmtNum(o.res15, 0)} psi > 100`
              : 'elegida por el diseñador'
        })`,
      );
      st = 'NO';
    }
    if (a.length) filas.push({ st, piso: o.f.nombre, txt: `${a.join('; ')}.` });
  }
  const sobre = pf.some((o) => (o.Pst ?? 0) > Pc);
  if (sobre)
    filas.push({
      st: 'REVISAR',
      piso: 'Montante',
      txt: `tramo con estática > ${Pc} psi (en rojo en el esquema): componentes listados de mayor presión.`,
    });
  return filas;
}
