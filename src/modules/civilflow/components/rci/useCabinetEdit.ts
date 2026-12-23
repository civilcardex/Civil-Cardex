/** Estado y acciones de edición de la tabla Ruta de Gabinetes RCI (Red Contra Incendio): modo
 *  EDITAR, errores, accesorios/Ø/Leq del cuarto y del piso, completar salidas por clase y crear
 *  el tramo Base→CB. Ej: con la tabla en edición, un Ø '4"' se escribe en el dibujo y en la
 *  sección del piso. */
import { useState } from 'react';
import { usePuedeEditar } from '../../../../components/shared/WriteGuard.tsx';
import { usePlans } from '../../context/PlansContext.tsx';
import { leerDocDePlan } from '../../utils/readPlanDrawing.ts';
import { writeBajantePropToDrawing } from '../../utils/writeDiameterToDrawing.ts';
import { emitTrazosSaved, trazosDe } from '../../utils/fixtureEvents.ts';
import { getActiveProyectoId } from '../../services/storageService.ts';
import { filasGabinete } from '../../utils/rci/RCIRowsModel2.ts';
import { FILA_BASE_CUARTO } from '../../utils/rci/rowsModel/defaults.ts';
import { useEditarTabla, type NavRci, type RciCtx } from './RCIUI.tsx';
import type { AccChanges } from './RCIAccessoriesModal.tsx';
import type { ErrorLeq } from './cabinetLeq.ts';
import type { FilaGab } from './cabinetTypes.ts';
import {
  montanteObjetivoDn,
  nudoDeDnKey,
  pisoDeDnNudo,
  pisosMontantePendiente,
  seccionesConDnManual,
  seccionesDnCandidatas,
  type DocBajantes,
} from './cabinetDnRules.ts';
import {
  conSalidasCompletadas,
  filasSinDecidir,
  propuestaSalidaCabinet,
} from './cabinetSalidaRules.ts';

/** Hook contenedor de la edición de Gabinetes: estado local, derivados de la ruta y acciones
 *  que mutan el estado RCI a través de ctx.editar. */
export function useCabinetEdit(ctx: RciCtx, irA: NavRci['irA']) {
  const { estado, R } = ctx;
  const [editRuta, toggleEditRuta] = useEditarTabla();
  const [errorDiametro, setErrorDiametro] = useState('');
  const [leqError, setLeqError] = useState<ErrorLeq | null>(null);
  const [accCuartoIdx, setAccCuartoIdx] = useState<number | null>(null);
  const puedeEditar = usePuedeEditar();
  const { plans } = usePlans();

  const alToggleRuta = (): void => {
    if (editRuta && leqError) {
      Array.from(document.querySelectorAll<HTMLInputElement>('input[data-leq]'))
        .find((el) => el.getAttribute('data-leq') === leqError.clave)
        ?.focus();
      return;
    }
    toggleEditRuta();
  };

  /* Acción explícita para proyectos viejos: completar las salidas SIN DECIDIR ('') con la propuesta
   * de la clase (patrón de la siembra de defaults.ts); jamás toca una salida ya elegida, ni 'Ninguna'. */
  const sinDecidir = filasSinDecidir(estado.pisos?.rows);
  const propuestaSalida = propuestaSalidaCabinet(estado);
  const completarSalidas = (): void => {
    if (!puedeEditar || !propuestaSalida || !sinDecidir.length) return;
    ctx.editar((e) => conSalidasCompletadas(e, propuestaSalida));
  };

  /* Accesorios del cuarto desde la propia tabla: el modal de ramales/tramos escribe los conteos
   * (tee, compuerta, retención, especiales, Leq otros) en la fila persistida del cuarto. */
  const aplicarAccCuarto = (idx: number, cambios: AccChanges): void => {
    if (!puedeEditar) return;
    ctx.editar((e) => ({
      ...e,
      mont: {
        ...e.mont,
        cuarto: (e.mont.cuarto || []).map((r, j) => (j === idx ? { ...r, ...cambios } : r)),
      },
    }));
  };

  /* Ø manual del tramo: por identidad de piso (dnKey) o en la fila persistida del cuarto.
   * 'auto' borra el ajuste y vuelve a la sección del montante leída del dibujo. */
  const aplicarDnManual = (fila: FilaGab, idxCuarto: number | null, valor: string): void => {
    if (!puedeEditar) return;
    setErrorDiametro('');
    if (fila.dnKey) {
      const nudo = nudoDeDnKey(fila.dnKey);
      const piso = pisoDeDnNudo(estado.pisos.rows, nudo);
      const candidatas = seccionesDnCandidatas(estado.seccionesMontante, piso);
      const sec = candidatas[0];
      if (!sec || candidatas.length !== 1) {
        setErrorDiametro('Asocia el montante del piso en Tipologías antes de cambiar el diámetro.');
        return;
      }
      const doc = leerDocDePlan(sec.planId) as DocBajantes | null;
      const objetivo = montanteObjetivoDn(doc, sec.montanteId);
      if (
        !objetivo?.id ||
        !writeBajantePropToDrawing(
          `${objetivo.id}-${sec.planId}`,
          'rci',
          'dNominal',
          valor === 'auto' ? '' : valor,
          plans as unknown as Parameters<typeof writeBajantePropToDrawing>[4],
        )
      ) {
        setErrorDiametro(
          'No se pudo actualizar el montante en el dibujo. Se conserva el diámetro anterior.',
        );
        return;
      }
      /* El visor y la extracción RCI escuchan este evento: el cambio llega al dibujo y de
       * vuelta a la tabla sin reabrir el proyecto. */
      emitTrazosSaved(trazosDe(getActiveProyectoId(), sec.planId));
      /* Reflejo inmediato en la sección (el dibujo es la fuente al reabrir). */
      ctx.editar((e) => ({
        ...e,
        seccionesMontante: seccionesConDnManual(e.seccionesMontante, sec, valor),
      }));
      return;
    }
    if (idxCuarto === null) return;
    ctx.editar((e) => ({
      ...e,
      mont: {
        ...e.mont,
        cuarto: (e.mont.cuarto || []).map((r, j) => (j === idxCuarto ? { ...r, dn: valor } : r)),
      },
    }));
  };

  /* Leq manual por tramo → ctx.editar: identidad física (rutaId) para las verticales sintéticas y
   * la fila persistida propia para el cuarto; null borra el ajuste (vuelve a la automática vigente). */
  const aplicarLeqManual = (
    fila: FilaGab,
    idxCuarto: number | null,
    valor: number | null,
  ): void => {
    if (!puedeEditar) return;
    if (fila.rutaId) {
      const rutaId = fila.rutaId;
      ctx.editar((e) => {
        const ajustes = { ...(e.ajustesLeqRuta || {}) };
        if (valor === null) delete ajustes[rutaId];
        else ajustes[rutaId] = valor;
        return { ...e, ajustesLeqRuta: ajustes };
      });
      return;
    }
    if (idxCuarto === null) return;
    ctx.editar((e) => ({
      ...e,
      mont: {
        ...e.mont,
        cuarto: (e.mont.cuarto || []).map((r, j) => {
          if (j !== idxCuarto) return r;
          const copia = { ...r };
          if (valor === null) delete copia.leqManual;
          else copia.leqManual = valor;
          return copia;
        }),
      },
    }));
  };

  /* «Montante pendiente» por fila: el motor no expone un flag y el Ø visible puede venir del global
   * (dnM) como respaldo, así que se deriva de las secciones por piso: sin sección única asociada al
   * piso del nudo inicial (Gab/Cambio), ese piso queda pendiente con enlace a su celda Salidas. */
  const filas = filasGabinete(R.edif, R.gab);
  /* La ruta debe dejar ver/crear el tramo del cuarto (Base → CB): si no hay filas guardadas se
   * ofrece la de referencia (la misma de Entradas → Montantes), nunca se fabrica sola. */
  const faltaCuarto = (R.edif.cuarto?.length || 0) === 0 && (R.edif.gabRows?.length || 0) > 0;
  const crearCuarto = (): void => {
    if (!puedeEditar) return;
    ctx.editar((e) => ({
      ...e,
      mont: { ...e.mont, cuarto: [...(e.mont.cuarto || []), { ...FILA_BASE_CUARTO }] },
    }));
  };
  const pisosPendientes = pisosMontantePendiente(
    filas,
    R.edif.floors,
    estado.seccionesMontante || [],
  );
  const irAlPisoPendiente = (nombre: string): void => {
    const idx = R.edif.floors.find((x) => x.nombre === nombre)?.i;
    irA('tipologias', 'pisos', idx !== undefined ? `piso:${idx}:salida` : undefined);
  };

  const filaAccCuarto = accCuartoIdx !== null ? estado.mont.cuarto?.[accCuartoIdx] : undefined;
  const gabAccCuarto =
    accCuartoIdx !== null ? filas.filter((f) => !f.rutaId)[accCuartoIdx] : undefined;

  return {
    editRuta,
    errorDiametro,
    leqError,
    setLeqError,
    accCuartoIdx,
    setAccCuartoIdx,
    puedeEditar,
    alToggleRuta,
    sinDecidir,
    propuestaSalida,
    completarSalidas,
    aplicarAccCuarto,
    aplicarDnManual,
    aplicarLeqManual,
    filas,
    faltaCuarto,
    crearCuarto,
    pisosPendientes,
    irAlPisoPendiente,
    filaAccCuarto,
    gabAccCuarto,
  };
}

export type CabinetEdit = ReturnType<typeof useCabinetEdit>;
