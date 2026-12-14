import { diamPulgFromLabel } from '../diamInchesFromLabel.ts';
import { fmtPulg } from '../formatUtils.ts';
import {
  ACC_MED_CODOS,
  CODO_90_IDS,
  HYDRO_TEE_IDS,
  compactYeeDiam,
  type HidroEntry,
} from '../sanFittingsCatalog.ts';
import type { RamalDibujo, TribDibujo } from './collection';
import type { Tramo } from '../../context/tramosReducer';

/** Diámetro en pulgadas de un tramo: se prefiere el string parseado y se cae al número guardado. */
export function pulgDeTramo(d: string | undefined, num?: number): number {
  return diamPulgFromLabel(d || '') || num || 0;
}

/** Todo lo que el conteo por tramo necesita, ya armado por contarAccesorios. */
export interface ContextoConteoTramo {
  net: 'san' | 'll' | 'af' | 'ac' | 'gas' | 'rci';
  catalog: { id: string; nombre: string }[];
  hidroData: Record<string, HidroEntry>;
  yeeDiams: Record<string, { simple: string[]; doble: string[] }>;
  ventCodoCombos: Record<string, string[]>;
  ramalPorClave: Map<string, RamalDibujo | TribDibujo>;
  accMedCodoCounts: Record<string, Record<string, number>>;
  accMed45Counts: Record<string, Record<string, number>>;
  extremoSan: Map<string, { apIni?: string; apFin?: string; accIni?: string; accFin?: string }>;
  addAcc: (diam: string, accId: string, count: number) => void;
}

/** Desglosa las piezas que aporta cada tramo para revisar el total. Ej: dos ramales de pisos distintos con el mismo
 * código se cuentan por separado. La agregación final (addAcc) y los mapas por plano y ramal se arman en
 * contarAccesorios; aquí solo va el aporte de este tramo. */
export function contarTramo(t: Tramo, ctx: ContextoConteoTramo): void {
  const {
    net,
    catalog,
    hidroData,
    yeeDiams,
    ventCodoCombos,
    ramalPorClave,
    accMedCodoCounts,
    accMed45Counts,
    extremoSan,
    addAcc,
  } = ctx;
  const pulgOf = pulgDeTramo;
  if (t.esBajante) return;
  const mainDiamStr = fmtPulg(
    pulgOf(t.diametro || t.diametroOriginal, t.diamDisPulg || t.diamPulg),
  );
  if (t.tipo === 'tributario') {
    const accIni = t.accesorioInicio;
    if (accIni) {
      const dStr = fmtPulg(
        pulgOf(t.diametroInicio || t.diametro || t.diametroOriginal, t.diamDisPulg || t.diamPulg),
      );
      const accId =
        accIni === 'codoSube'
          ? 'codo90rmSube'
          : accIni === 'codoBaja'
            ? 'codo90rmBaja'
            : net === 'san' && accIni === 'codo45'
              ? 'codo45rc'
              : accIni;
      /* En rci el codo se cuenta por geometría dibujada (counting.ts), no por marcador. */
      if (accId !== 'sifon' && !(net === 'rci' && CODO_90_IDS.has(accId))) addAcc(dStr, accId, 1);
    }
    const accFin = t.accesorioFin;
    if (accFin) {
      const dStr = fmtPulg(
        pulgOf(t.diametroFin || t.diametro || t.diametroOriginal, t.diamDisPulg || t.diamPulg),
      );
      const accId =
        accFin === 'codoSube'
          ? 'codo90rmSube'
          : accFin === 'codoBaja'
            ? 'codo90rmBaja'
            : net === 'san' && accFin === 'codo45'
              ? 'codo45rc'
              : accFin;
      // ponytail: sifón no entra al resumen de accesorios (es un aparato)
      if (accId !== 'sifon' && !(net === 'rci' && CODO_90_IDS.has(accId))) addAcc(dStr, accId, 1);
    }
    // Accesorios implícitos que ya cuenta hidroData para el tributario — codo 90° sube junto a
    // un aparato en AF/AC, codo de bajante en LL, accMed, codoReventilado san autodetectado —
    // se suman con dedupe contra lo ya contado de accesorioInicio/Fin (replicando el alias
    // teeLado de calcHydroAccessories para que la resta no quede corta).
    const key = `${net}_${t.id}_${t.planId}`;
    const srcAcc = hidroData[key]?.accesorios || {};
    const direct: Record<string, number> = {};
    const teeLadoAlias = new Set(['teeTapon', 'teeLlaveTerminal', 'teeSube', 'teeBaja']);
    const directAccId = (acc: string) =>
      acc === 'codoSube'
        ? 'codo90rmSube'
        : acc === 'codoBaja'
          ? 'codo90rmBaja'
          : // Codo de plano 45° en extremo (p. ej. esquina L tras desarmar una yee doble):
            // misma pieza que codo45rc, nomenclatura del catálogo.
            net === 'san' && acc === 'codo45'
            ? 'codo45rc'
            : acc;
    for (const acc of [t.accesorioInicio, t.accesorioFin]) {
      if (!acc) continue;
      const id = directAccId(acc);
      direct[id] = (direct[id] || 0) + 1;
      if (teeLadoAlias.has(id)) direct['teeLado'] = (direct['teeLado'] || 0) + 1;
    }
    const codoMed = accMedCodoCounts[String(t._key || `${t.id}-${t.planId}`)] || {};
    const codo45Med = accMed45Counts[String(t._key || `${t.id}-${t.planId}`)] || {};
    /* Ø del punto en el TRIBUTARIO con taper (misma regla que la rama principal): accMed al
     * Ø del extremo más cercano; lo movido se resta del pool (otrosDiam). */
    const dIniT = fmtPulg(
      pulgOf(t.diametroInicio || t.diametro || t.diametroOriginal, t.diamDisPulg || t.diamPulg),
    );
    const dFinT = fmtPulg(
      pulgOf(t.diametroFin || t.diametro || t.diametroOriginal, t.diamDisPulg || t.diamPulg),
    );
    const otrosDiamT: Record<string, number> = {};
    if (
      (net === 'af' || net === 'ac' || net === 'gas' || net === 'rci') &&
      dIniT !== dFinT &&
      (t.diametroInicio || t.diametroFin)
    ) {
      const ram = ramalPorClave.get(`${t.id}-${t.planId}`);
      if (ram?.accMed && ram.pts && ram.pts.length > 1) {
        const n = ram.pts.length;
        for (const [k, val] of Object.entries(ram.accMed)) {
          if (!val || HYDRO_TEE_IDS.has(val) || ACC_MED_CODOS.has(val) || val === 'codo45rc')
            continue;
          const m = k.match(/^accMed(\d+)$/);
          if (!m) continue;
          const dStr = parseInt(m[1], 10) / (n - 1) < 0.5 ? dIniT : dFinT;
          if (dStr === mainDiamStr) continue;
          addAcc(dStr, val, 1);
          otrosDiamT[val] = (otrosDiamT[val] || 0) + 1;
        }
      }
    }
    // El motor es dueño del conteo de yees cuando YA recalculó este tramo (claves yee
    // presentes): uniones ENTRE tributarios se registran bajo el id del tributario host y
    // DEBEN mostrarse en su fila — antes el skip incondicional las hacía desaparecer del
    // resumen (orig. usuario: contaba 2 de 3).
    const engineYeeKnown = 'yeeSimple' in srcAcc || 'yeeDoble' in srcAcc;
    for (const a of catalog) {
      if ((net === 'af' || net === 'ac' || net === 'gas') && HYDRO_TEE_IDS.has(a.id)) continue;
      /* En rci los codos los cuenta la geometría dibujada (counting.ts): los estampados
       * viejos en uniones hoy de 3 brazos no deben resucitar como codos. */
      if (net === 'rci' && CODO_90_IDS.has(a.id)) continue;
      if (a.id === 'yeeSimple' || a.id === 'yeeDoble') {
        if (engineYeeKnown) {
          const n = srcAcc[a.id] || 0;
          if (n > 0) addAcc(mainDiamStr, a.id, n);
        }
        continue;
      }
      const extra = Math.max(
        0,
        (srcAcc[a.id] || 0) -
          (direct[a.id] || 0) -
          (codoMed[a.id] || 0) -
          (codo45Med[a.id] || 0) -
          (otrosDiamT[a.id] || 0),
      );
      if (extra > 0) addAcc(mainDiamStr, a.id, extra);
    }
  } else {
    const key = `${net}_${t.id}_${t.planId}`;
    const srcAcc = hidroData[key]?.accesorios || {};
    // El motor es dueño del conteo de yees cuando YA recalculó este host (alguna clave yee
    // presente — las claves a 0 las elimina el recuento dueño). Sin recalculo previo se usa
    // el camino geométrico legado.
    const engineYeeKnown = 'yeeSimple' in srcAcc || 'yeeDoble' in srcAcc;
    const tKey = String(t._key || `${t.id}-${t.planId}`);
    const yd = yeeDiams[tKey] || { simple: [], doble: [] };
    const ventC = ventCodoCombos[tKey] || [];
    const codoMed = accMedCodoCounts[tKey] || {};
    const codo45Med = accMed45Counts[tKey] || {};
    // ponytail: direct accesorioInicio/Fin fallback — sifón/codos count even if hidroData is stale
    const directCount: Record<string, number> = {};
    const directAccId = (acc: string) =>
      acc === 'codoSube'
        ? 'codo90rmSube'
        : acc === 'codoBaja'
          ? 'codo90rmBaja'
          : net === 'san' && acc === 'codo45'
            ? 'codo45rc'
            : acc;
    /* Ø del PUNTO (ped. usuario): un accesorio cuenta al diámetro del tramo donde cayó, no
     * al global. Extremos: SU diámetro (diametroInicio/Fin). accMed: el Ø del extremo más
     * cercano por índice de vértice. Todo lo contado a Ø ≠ global se resta del pool de
     * hidroData (otrosDiam) para no duplicar en el genérico de abajo. Sin taper el
     * comportamiento es idéntico al anterior. */
    const dIni = fmtPulg(
      pulgOf(t.diametroInicio || t.diametro || t.diametroOriginal, t.diamDisPulg || t.diamPulg),
    );
    const dFin = fmtPulg(
      pulgOf(t.diametroFin || t.diametro || t.diametroOriginal, t.diamDisPulg || t.diamPulg),
    );
    const otrosDiam: Record<string, number> = {};
    for (const [acc, dStr] of [
      [t.accesorioInicio, dIni],
      [t.accesorioFin, dFin],
    ] as const) {
      if (!acc) continue;
      const id = directAccId(acc);
      if (dStr === mainDiamStr) {
        directCount[id] = (directCount[id] || 0) + 1;
      } else {
        /* En rci el codo de extremo lo cuenta la geometría (counting.ts), no el marcador:
         * los estampados viejos en uniones hoy de 3 brazos no deben contar como codos. */
        if (!(net === 'rci' && CODO_90_IDS.has(id))) addAcc(dStr, id, 1);
        otrosDiam[id] = (otrosDiam[id] || 0) + 1;
      }
    }
    if (
      (net === 'af' || net === 'ac' || net === 'gas' || net === 'rci') &&
      dIni !== dFin &&
      (t.diametroInicio || t.diametroFin)
    ) {
      const ram = ramalPorClave.get(`${t.id}-${t.planId}`);
      if (ram?.accMed && ram.pts && ram.pts.length > 1) {
        const n = ram.pts.length;
        for (const [k, val] of Object.entries(ram.accMed)) {
          if (!val || HYDRO_TEE_IDS.has(val) || ACC_MED_CODOS.has(val) || val === 'codo45rc')
            continue;
          const m = k.match(/^accMed(\d+)$/);
          if (!m) continue;
          const dStr = parseInt(m[1], 10) / (n - 1) < 0.5 ? dIni : dFin;
          if (dStr === mainDiamStr) continue;
          addAcc(dStr, val, 1);
          otrosDiam[val] = (otrosDiam[val] || 0) + 1;
        }
      }
    }
    for (const a of catalog) {
      const fromSrc = Math.max(
        0,
        (srcAcc[a.id] || 0) -
          (codoMed[a.id] || 0) -
          (codo45Med[a.id] || 0) -
          (otrosDiam[a.id] || 0),
      );
      const v = Math.max(fromSrc, directCount[a.id] || 0);
      /* En rci el codo se cuenta por geometría dibujada (counting.ts), no por esta ruta. */
      if (net === 'rci' && CODO_90_IDS.has(a.id)) continue;
      if (a.id === 'yeeSimple') {
        // Conteo = VERDAD del motor (srcAcc es dueño y se recalcula del dibujo con el mismo
        // host canónico): la cercanía entre uniones ya no inventa dobles ni pierde simples
        // respecto a los glifos dibujados (orig. usuario: 3 simples contadas 2). Cuando el
        // motor NO ha recalculado (sin entrada de hidro para el host) se conserva el
        // comportamiento geométrico legado. Nomenclatura: brazos compactados.
        const nSimple = engineYeeKnown ? srcAcc['yeeSimple'] || 0 : -1;
        if (!engineYeeKnown) {
          const hasDoble = yd.doble.length > 0 || (srcAcc['yeeDoble'] || 0) > 0;
          if (!hasDoble) {
            if (yd.simple.length > 0) yd.simple.forEach((diamCombo) => addAcc(diamCombo, a.id, 1));
            else if (v > 0) {
              const combo = compactYeeDiam([mainDiamStr, mainDiamStr, mainDiamStr]);
              if (combo) addAcc(combo, a.id, v);
            }
          }
        } else if (yd.simple.length > 0 && yd.simple.length === nSimple) {
          yd.simple.forEach((diamCombo) => addAcc(diamCombo, a.id, 1));
        } else if (nSimple > 0) {
          const combo = compactYeeDiam([mainDiamStr, mainDiamStr, mainDiamStr]);
          if (combo) addAcc(combo, a.id, nSimple);
        }
      } else if (a.id === 'yeeDoble') {
        // Ídem: el conteo doble lo manda el motor (emparejamiento con alineación de tronco);
        // yd.doble solo rotula cuando coincide, y sin motor se conserva el legado.
        const nDoble = engineYeeKnown ? srcAcc['yeeDoble'] || 0 : -1;
        if (!engineYeeKnown) {
          if (yd.doble.length > 0) yd.doble.forEach((diamCombo) => addAcc(diamCombo, a.id, 1));
          else if (v > 0) {
            const combo = compactYeeDiam([mainDiamStr, mainDiamStr, mainDiamStr, mainDiamStr]);
            if (combo) addAcc(combo, a.id, v);
          }
        } else if (yd.doble.length > 0 && yd.doble.length === nDoble) {
          yd.doble.forEach((diamCombo) => addAcc(diamCombo, a.id, 1));
        } else if (nDoble > 0) {
          const combo = compactYeeDiam([mainDiamStr, mainDiamStr, mainDiamStr, mainDiamStr]);
          if (combo) addAcc(combo, a.id, nDoble);
        }
      } else if (a.id === 'codoReventilado') {
        // Item 7: un codo reventilado que une san con vent muestra el diámetro de ambos
        // ramales (san×vent), no solo el del ramal sanitario.
        if (ventC.length > 0) ventC.forEach((combo) => addAcc(combo, a.id, v));
        else if (v > 0) addAcc(mainDiamStr, a.id, v);
      } else if (v > 0) {
        // Las tees hidro (AF/AC/gas) se cuentan SOLO desde los marcadores del dibujo
        // (bloque más abajo) para darles la nomenclatura de tres brazos sin duplicarlas.
        if ((net === 'af' || net === 'ac' || net === 'gas') && HYDRO_TEE_IDS.has(a.id)) continue;
        addAcc(mainDiamStr, a.id, v);
      }
    }
  }

  // Codo 90 del EXTREMO con aparato o codo reventilado manual (san, orig. usuario): el
  // símbolo de aparato conecta con 1 codo 90 del diámetro de ESE extremo, y el codo
  // reventilado que reemplaza al 90 NO lo suprime — el 90 se sigue contando. Solo un
  // extremo que ya produce un 90 propio (sifón → +1 sube, codoSube/codoBaja) no suma otro.
  // El reventilado AUTOdetectado (unión vent⊥san, sin accesorio en el extremo) no suma 90:
  // es pieza de unión, no un 90 reemplazado.
  if (net === 'san') {
    const ex = extremoSan.get(`${t.id}-${t.planId}`);
    if (ex) {
      const pares: Array<{ ap?: string; acc?: string; d: number }> = [
        {
          ap: ex.apIni,
          acc: ex.accIni,
          d: pulgOf(
            t.diametroInicio || t.diametro || t.diametroOriginal,
            t.diamDisPulg || t.diamPulg,
          ),
        },
        {
          ap: ex.apFin,
          acc: ex.accFin,
          d: pulgOf(t.diametroFin || t.diametro || t.diametroOriginal, t.diamDisPulg || t.diamPulg),
        },
      ];
      for (const p of pares) {
        if (!p.ap && p.acc !== 'codoReventilado') continue;
        if (['sifon', 'codoSube', 'codo90rmSube', 'codoBaja', 'codo90rmBaja'].includes(p.acc || ''))
          continue;
        const dStr = fmtPulg(p.d);
        if (dStr && dStr !== '—') addAcc(dStr, 'codo90rm', 1);
      }
    }
  }
}
