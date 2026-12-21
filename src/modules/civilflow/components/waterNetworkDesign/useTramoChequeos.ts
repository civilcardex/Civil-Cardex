import { useEffect } from 'react';
import type { Tramo } from '../../context/tramosReducer';
import { isAf } from '../../utils/waterNetworkRows.ts';
import { chequeoPresionAparato } from '../../utils/waterRowsShared.ts';
import { chequeoVelocidadProyecto } from '../../constants/countryStandards';
import { computeDesignRow } from '../../utils/waterRows/rowPhysics.ts';
import { demandaSuministroViva, redondearQLps } from '../../utils/waterDemand/demandLive.ts';
import { loadFromStorage, saveToStorage } from '../../services/storageService.ts';
import { CHEQUEOS_PRESION_KEY } from '../../constants/storage-keys.ts';

type DiamOpts = Array<{ pulg: number; nominal: string; label?: string; dInt: number }>;
type UpdTramo = (id: string, field: string, val: string | number | boolean) => void;

interface UseTramoChequeosInput {
  tramosOrden: Tramo[];
  pressureByKey: Record<string, { Pin: number; Pfin: number }>;
  updTramo: UpdTramo;
  tr2: Tramo | null;
  componentTotalMap: Record<string, number>;
  /** Q por tramo ya calculado por el grafo (mismo número que la tabla de diseño). */
  qpropMap: Record<string, number>;
  /** Caudal (Q, en lps) de la acometida: es el del tramo tr2; el resto usa su Hunter propio. */
  Qaco: number;
  diamOpts: DiamOpts;
  diamNomMap: Record<string, string>;
  diamIntMap: Record<string, number>;
  lookupFn: (pulg: number) => number;
  okPresion: boolean;
  networkType: 'af' | 'ac';
  pais: string;
  paisCodigo?: string | null;
  pRed: number;
}

/** Persiste los checkpoints de la red: el Pfinal resuelto de cada tramo (para que la instancia
 *  ac (Agua Caliente) lea la presión af (Agua Fría) en el nodo calentador) y la insignia
 *  OK/Revisar de velocidad y presión por tramo, además del store plano que Informes lee sin
 *  visitar esta página. Ej: un tramo con velocidad 3,2 m/s sobre el límite del país queda
 *  velCumple = false en su Tramo aunque nadie abra la tabla. */
export function useTramoChequeos({
  tramosOrden,
  pressureByKey,
  updTramo,
  tr2,
  componentTotalMap,
  qpropMap,
  Qaco,
  diamOpts,
  diamNomMap,
  diamIntMap,
  lookupFn,
  okPresion,
  networkType,
  pais,
  paisCodigo,
  pRed,
}: UseTramoChequeosInput): void {
  // Persistir el Pfinal resuelto de cada tramo para que la instancia AC de este mismo componente
  // pueda leer la presión de AF en el nodo calentador compartido (ver afHeaterPfin arriba).
  useEffect(() => {
    for (const t of tramosOrden) {
      const ownKey = t._key || t.id;
      const resolved = pressureByKey[ownKey];
      if (resolved && t.pFin !== resolved.Pfin) updTramo(ownKey, 'pFin', resolved.Pfin);
    }
  }, [tramosOrden, pressureByKey, updTramo]);

  // Persistir el checkpoint de velocidad (y, para AF, el de presión de acometida) en cada Tramo
  // para que InfTab muestre una insignia real OK/Revisar en lugar de nada.
  useEffect(() => {
    // Chequeos del pase actual → store plano que Informes lee SIN visitar esta página
    // (gate global de informes; writeDiametroToDrawing lo invalida por red al editar).
    const chequeos: Record<string, { velCumple: boolean; presionOk: boolean; qLps: number }> = {};
    for (const t of tramosOrden) {
      const ownKey = t._key || t.id;
      const isTr2 = t === tr2;
      const total = componentTotalMap[ownKey] || 0;
      // Q del tramo desde el grafo (misma tabla/descarga que la fila de diseño). Fallback
      // documentado: si el tramo no está en el grafo se recalcula con su UC agregada.
      const Qprob = isTr2
        ? Qaco
        : (qpropMap[ownKey] ??
          redondearQLps(demandaSuministroViva(paisCodigo ?? pais, total, networkType).qLps));
      const c = computeDesignRow(t, {
        qprob: Qprob,
        diamOpts,
        diamNomMap,
        diamIntMap,
        lookupFn,
      });
      // Chequeo por DIÁMETRO NOMINAL del país (plan 2026-12-01): mismo criterio que la
      // celda de velocidad de la tabla. Un DN sin fila queda PENDIENTE → no verdecito.
      const chkV = chequeoVelocidadProyecto(paisCodigo ?? pais, c.Vmms, c.realPulg || null);
      const velCumple = c.Vmms > 0 ? chkV.estado === 'O.K.' : true;
      if (t.velCumple !== velCumple) updTramo(ownKey, 'velCumple', velCumple);
      let presionOkT: boolean;
      if (isAf(networkType)) {
        presionOkT = okPresion;
        if (t.presionOk !== okPresion) updTramo(ownKey, 'presionOk', okPresion);
      } else {
        // AC: presionOk = chequeo de presión del aparato conectado (sin aparato o sin
        // presión resuelta → chequeo vacío → true, no penaliza la insignia).
        const resuelto = pressureByKey[ownKey];
        // Mismo fallback que DesignTableRow (pRed, no 0): una sola semántica de chequeo.
        const chkP = chequeoPresionAparato(
          t.ini,
          t.fin,
          resuelto?.Pin ?? pRed,
          resuelto?.Pfin ?? pRed,
        );
        presionOkT = chkP !== 'NO';
        if (t.presionOk !== presionOkT) updTramo(ownKey, 'presionOk', presionOkT);
      }
      if (t.qLps !== Qprob) updTramo(ownKey, 'qLps', Qprob);
      chequeos[ownKey] = { velCumple, presionOk: presionOkT, qLps: Qprob };
    }
    const prevChequeos = loadFromStorage<Record<string, typeof chequeos>>(CHEQUEOS_PRESION_KEY, {});
    saveToStorage(CHEQUEOS_PRESION_KEY, { ...prevChequeos, [networkType]: chequeos });
  }, [
    tramosOrden,
    tr2,
    componentTotalMap,
    qpropMap,
    diamNomMap,
    diamIntMap,
    Qaco,
    diamOpts,
    lookupFn,
    okPresion,
    networkType,
    pais,
    paisCodigo,
    pressureByKey,
    updTramo,
    pRed,
  ]);
}
