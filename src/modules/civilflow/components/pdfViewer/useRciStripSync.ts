/**
 * Sincronización de la franja RCI (Red Contra Incendio) con el piso ACTIVO del visor
 * (M-06, auditoría 2026-12-11): lee S/L del espejo local y cuenta los rociadores del
 * dibujo cargado, y se refresca cuando el espejo cambia por fuera (pestaña RCI, otra
 * pestaña del navegador, guardado) o al cambiar de piso.
 * Ej: guardar S en la pestaña RCI dispara EV_RCI_VIVO_SAVED → la franja relee.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  EV_PLAN_LOADED,
  EV_RCI_VIVO_SAVED,
  EV_STORAGE,
  EV_TRAZOS_SAVED,
  emitRciVivoSaved,
  trazosSavedDe,
} from '../../utils/fixtureEvents.ts';
import { fusionarEspejoRci, leerEstadoRci, type RciStripLectura } from './rciStripState.ts';
import { RCI_ESTADO_VIVO_KEY, VISOR_ACTIVE_PLAN_ID_KEY } from '../../constants/storage-keys.ts';
import {
  getActiveProyectoId,
  loadFromStorage,
  saveToStorage,
} from '../../services/storageService.ts';
import { cargarEditorRci } from '../../services/projectDataService.ts';
import { rociadorFluye } from '../../lib/PlanoEngine/RCIAutoDraw.ts';
import type { RciState } from '../../lib/rci/types.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';

/** Conteo de rociadores del piso activo leído del engine vivo. Ej: {dibujados: 12, enFlujo: 9}. */
export interface RocCuenta {
  dibujados: number;
  enFlujo: number;
  /** Hay al menos un gabinete (GAB) dibujado en este plano (solo para el aviso de la franja). */
  gabDibujado: boolean;
}

export function useRciStripSync(args: {
  engineRef: RefObject<PlanoEngine | null>;
  currentId: number | null | undefined;
  currentIdRef: RefObject<string | number | null | undefined>;
  planos: PlanItem[];
}): { rciLectura: RciStripLectura | null; rocCuenta: RocCuenta; refrescarRci: () => void } {
  const { engineRef, currentId, currentIdRef, planos } = args;
  const [rciLectura, setRciLectura] = useState<RciStripLectura | null>(null);
  const [rocCuenta, setRocCuenta] = useState<RocCuenta>({
    dibujados: 0,
    enFlujo: 0,
    gabDibujado: false,
  });
  /** Pisos cuyo espejo ya se intentó sembrar desde la copia persistida (una vez por piso). */
  const rciSembrado = useRef(new Set<string>());

  const planIdActivo = useCallback((): string => {
    const eng = engineRef.current as { _loadedPlanId?: string | number | null } | null;
    const p = eng?._loadedPlanId ?? currentIdRef.current;
    return p != null && String(p) !== ''
      ? String(p)
      : (localStorage.getItem(VISOR_ACTIVE_PLAN_ID_KEY) ?? '');
  }, [engineRef, currentIdRef]);

  const refrescarRci = useCallback(
    (pid?: string) => {
      const planId = pid ?? planIdActivo();
      const lectura = leerEstadoRci(planId);
      setRciLectura(lectura);
      /* Sin fila en el espejo local (proyecto recién abierto, espejo de otro proyecto…) se trae
       * UNA vez la copia persistida y se siembra el espejo: la franja S/L y su edición siguen
       * disponibles. El evento rehace la lectura ya con el espejo escrito. */
      if (!lectura && planId && !rciSembrado.current.has(planId)) {
        const proyectoId = String(getActiveProyectoId() ?? '');
        if (proyectoId) {
          // Reserva mientras carga; si falla se libera para reintentar en el próximo refresco
          // (antes quedaba marcado para siempre y la franja se quedaba sin datos).
          rciSembrado.current.add(planId);
          void cargarEditorRci(proyectoId)
            .then(({ datos: st, revision }) => {
              if (getActiveProyectoId() !== proyectoId || !st) {
                rciSembrado.current.delete(planId);
                return;
              }
              // FUSIÓN, no reemplazo: el espejo local puede tener S/L más frescos que la BD
              // (su guardado falló en silencio); solo se añaden los pisos que falten.
              const fusion = fusionarEspejoRci(
                loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null),
                { ...st, revisionLocal: revision },
                new Set(planos.map((pl) => String(pl.id))),
              );
              saveToStorage(RCI_ESTADO_VIVO_KEY, fusion, { sinDiario: true });
              emitRciVivoSaved();
            })
            .catch(() => {
              rciSembrado.current.delete(planId);
            });
        }
      }
      /* Conteo vivo del piso: extremos (inicio/fin) + intermedios (accMed) que matcheen
       * «rociador»; «en flujo» excluye los marcados NF (no participan en el cálculo). */
      const ramales =
        (
          engineRef.current as {
            ramales?: Array<{
              net?: string;
              accesorioInicio?: string;
              accesorioFin?: string;
              accMed?: Record<string, string>;
            }>;
          } | null
        )?.ramales ?? [];
      let dibujados = 0;
      let enFlujo = 0;
      const cuenta = (v: string | undefined): void => {
        if (!v || !/rociador/i.test(v)) return;
        dibujados += 1;
        if (rociadorFluye(v)) enFlujo += 1;
      };
      for (const r of ramales) {
        if (r.net !== 'rci') continue;
        cuenta(r.accesorioInicio);
        cuenta(r.accesorioFin);
        for (const v of Object.values(r.accMed || {})) cuenta(v);
      }
      /* Gabinete dibujado en este plano (solo para avisar en la franja: ninguna info de
       * gabinetes sale del dibujo al estado, ped. usuario 2026-12-10). */
      const bajantes =
        (
          engineRef.current as {
            bajantes?: Array<{ net?: string; tipo?: string }>;
          } | null
        )?.bajantes ?? [];
      const gabDibujado = bajantes.some((b) => b.net === 'rci' && b.tipo === 'gabinete');
      setRocCuenta({ dibujados, enFlujo, gabDibujado });
    },
    [engineRef, planIdActivo, planos],
  );

  useEffect(() => {
    const onVivo = (): void => refrescarRci();
    const onTrazos = (e: Event): void => {
      const d = trazosSavedDe(e);
      /* Sin detalle (emisor antiguo) se invalida amplio; con detalle, solo si es ESTE piso. */
      if (d && String(d.planoId) !== planIdActivo()) return;
      refrescarRci();
    };
    refrescarRci(currentId != null ? String(currentId) : undefined);
    window.addEventListener(EV_RCI_VIVO_SAVED, onVivo);
    window.addEventListener(EV_PLAN_LOADED, onVivo);
    window.addEventListener(EV_STORAGE, onVivo);
    window.addEventListener(EV_TRAZOS_SAVED, onTrazos);
    return () => {
      window.removeEventListener(EV_RCI_VIVO_SAVED, onVivo);
      window.removeEventListener(EV_PLAN_LOADED, onVivo);
      window.removeEventListener(EV_STORAGE, onVivo);
      window.removeEventListener(EV_TRAZOS_SAVED, onTrazos);
    };
  }, [refrescarRci, planIdActivo, currentId]);

  return { rciLectura, rocCuenta, refrescarRci };
}
