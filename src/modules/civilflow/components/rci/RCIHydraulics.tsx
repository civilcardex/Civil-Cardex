/* GRIS CON CANDADO 🔒 = geometría del plano (nombre, conexión, rociadores dibujados, L);
 * AMARILLO = lo que el diseñador ajusta (fluyen, Ø, material, S, cotas). Los resultados
 * (Q, P, pérdida, P final) los llena el compute. */
/** Sección 4 del diseño RCI (Red Contra Incendio): hidráulica del piso activo en sub Ramales,
 *  Tramos, Nudos y Detalle rociador a rociador, con los avisos de la red encima de los bloques. Ej: R1
 *  del ejemplo cierra con 87.87 gpm @ 19.70 psi y la derivación C pide 45.08 psi con 311.17 gpm.
 *  Dueño único de guardarDibujoRci, de la coordinación de cambios y de los dos modos de edición
 *  (ramales y tramos por separado); la presentación vive en HydraulicHeader/HydraulicFloorTables. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AvisosRci, useEditarTabla, type RciCtx, useNavRci } from './RCIUI.tsx';
import { filasRamales, filasTramos, type FilaRamalRci } from '../../utils/rci/RCIRowsModel.ts';
import { stripDerivacion } from '../../utils/rci/RCIRowsModelExtras.ts';
import { nodoSeleccionadoDeRed, nudosDeRed } from './hydraulicNodeSelection.ts';
import { VrpSvg } from './RCISvgFloorplan.tsx';
import { HidSummary } from './RCIHidSummary.tsx';
import { cOf, num } from '../../lib/rci/hydraulics.ts';
import { ESP_DEF, RCI_MATERIAL_DEFECTO } from '../../lib/rci/tables.ts';
import { computeRed } from '../../lib/rci/network.ts';
import type { Red, TipCalc } from '../../lib/rci/types.ts';
import {
  saveToStorage,
  saveTrazosToDB,
  getActiveProyectoId,
} from '../../services/storageService.ts';
import { TRAZOS_PREFIX } from '../../constants/storage-keys.ts';
import { emitTrazosSaved, trazosDe } from '../../utils/fixtureEvents.ts';
import {
  leerDocDePlan,
  prepararEdicionRamales,
  registrarDocEnMemoria,
} from '../../utils/readPlanDrawing.ts';
import type { DrawingData } from '../../utils/drawingSyncTypes.ts';
import { ModalOverlay } from '../../../../components/shared/ModalShell.tsx';
import { BTN_INL } from '../shared/buttonStyles';
import { HydraulicSubTabs, SUBS_HID } from './HydraulicHeader.tsx';
import { HydraulicFloorTables } from './HydraulicFloorTables.tsx';
import { fijosPorId, idTrazoDeFilaTramo } from './fixedHydraulicRows.ts';

/** Guarda el dibujo editado de la red y avisa al resto: memoria, storage, BD y el evento que
 *  recalcula la RCI (Red Contra Incendio). Ej: tras cambiar el diámetro de un ramal, el panel
 *  vuelve a leer el trazo fresco. */
function guardarDibujoRci(planId: string, doc: DrawingData): void {
  registrarDocEnMemoria(planId, doc);
  saveToStorage(TRAZOS_PREFIX + planId, doc, { sinDiario: true });
  void saveTrazosToDB(planId, doc);
  emitTrazosSaved(trazosDe(getActiveProyectoId(), planId));
}

/** Pestaña Hidráulica del diseño rci (Red Contra Incendio): pinta las sub-pestañas Ramales,
 *  Tramos, Nudos y Detalle rociador a rociador con la red del piso activo — los candados de edición
 *  salen de la red gris (la copia solo dibujo). Ej: "Ramales" lista D1 con su diámetro.
 *  Coordina TODOS los cambios (dibujo ↔ datos calculados) en este único lugar. */
export function RciHidraulica({
  ctx,
  planId,
  tip,
  red,
  grisRed,
}: {
  ctx: RciCtx;
  /** Clave de la red del piso activo (= planId del plano). */
  planId: string | null;
  /** Tipología que cubre el piso activo (su rd tiene el resultado de la red). */
  tip: TipCalc | null;
  /** Red del piso activo ya mezclada (la que se pinta y edita). */
  red: Red | undefined;
  /** Red GRIS (solo dibujo) de la misma clave: de ahí salen los candados. */
  grisRed: Red | undefined;
}) {
  const { estado, R, editar } = ctx;
  /* Modo edición por tabla: Ramales y Tramos se editan cada uno con su propio flag (al salir
   * de la sub-pestaña el estado local se desmonta y resetea, aceptado por diseño). */
  const [editRam, toggleEditRam] = useEditarTabla();
  const [editTram, toggleEditTram] = useEditarTabla();
  const rdTip = tip?.rd ?? null;
  /** Criterios EFECTIVOS de la tipología seleccionada (no la configuración de Entradas). */
  const ro = tip?.roc ?? R.roc;
  /* Techo de la tipología (para el desglose planta+bajada cuando la fila no lo trae). */
  const techo = tip ? tip.roc.HtFt / 3.28084 : 5.3;
  const altDeriv = num(estado.mont.hD) || 2.5;
  const redKey = planId || '';
  const raiz = nodoSeleccionadoDeRed(red);
  const sistemaRamales = tip?.g.sistema || estado.clas.sistema;
  /* Respaldo de cálculo: si la tipología no trajo rd (pendiente) pero SÍ hay red del piso,
   * se calcula aquí mismo desde el dibujo para que Nudos/Detalle/Tramos muestren la info
   * del dibujo aunque la derivación no haya cerrado (computeRed devuelve resultado con
   * avisos y huecos, no null). */
  const rdRespaldo = useMemo(() => {
    if (rdTip || !red) return null;
    return computeRed(red, raiz, ro, {
      cmat: estado.cmat,
      K: ro.K,
      Pmin: ro.Pmin,
      sistema: sistemaRamales || 'Húmedo',
      Vmax: num(estado.tub.Vmax) || 6,
      Pcomp: num(estado.tub.Pcomp) || 175,
      PreqSP: estado.sp.clase === 'Clase II' ? 65 : 100,
      claseSP: estado.sp.clase,
      branches: {},
      esp: estado.esp || ESP_DEF(),
      hD: altDeriv,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- estado se lee vía red/ro
  }, [rdTip, red, raiz, ro, sistemaRamales, altDeriv]);
  const rd = rdTip ?? rdRespaldo;

  /* Filas y candados memoizados: la tabla de ramales tiene filas memoizadas, así que hay que
   *  estabilizar también sus entradas (si no, cada render del padre las recrea y el memo
   *  nunca alcanza). La altura de tipología (techo) sigue entrando a filasTramos por aquí. */
  const rams = useMemo(() => filasRamales(red, rd), [red, rd]);
  const trams = useMemo(() => filasTramos(red, rd, techo, altDeriv), [red, rd, techo, altDeriv]);
  const fijosT = useMemo(() => fijosPorId(grisRed?.tramos), [grisRed]);
  const nudosLista = nudosDeRed(red, raiz);
  /* El montante del piso SIEMPRE aparece en el desplegable (raíz fresca del gris), aunque
   * la selección manual esté en otro nudo: es la derivación por defecto del piso. */
  const raizMontante = grisRed?.raiz ? String(grisRed.raiz) : '';
  if (raizMontante && !nudosLista.includes(raizMontante)) nudosLista.push(raizMontante);
  /* Material y sistema EFECTIVOS — los mismos que usa el cálculo: el material sin elegir manda
     el que muestra el selector (RCI_MATERIAL_DEFECTO) y el sistema es el de la columna
     «Sistema» del piso en Pisos del edificio (sin dato, criterio húmedo). */
  const matRamales = red?.mat || RCI_MATERIAL_DEFECTO;
  const C = cOf(matRamales, sistemaRamales);
  const sinSistema = !String(sistemaRamales || '').trim();
  const strip = stripDerivacion(rd);
  const zRamTxt =
    red && red.zRam !== undefined && red.zRam !== null && red.zRam !== '' ? String(red.zRam) : '';
  const nodoRaiz = red?.nodos?.[raiz];
  const zRaizTxt =
    nodoRaiz && nodoRaiz.z !== undefined && nodoRaiz.z !== null && nodoRaiz.z !== ''
      ? String(nodoRaiz.z)
      : '';

  const setRamal = useCallback(
    (fila: FilaRamalRci, k: string) => (v: string) => {
      if (k === 'dn' && redKey && fila.id.startsWith(redKey + '|')) {
        const idFila = fila.id.slice(redKey.length + 1);
        const trazos = leerDocDePlan<DrawingData>(redKey)?.ramales;
        const trazo =
          trazos?.find((r) => r.id === idFila) ??
          trazos?.find((r) => r.id === idFila.replace(/#(?:s\d+r|\d+)$/, ''));
        if (!trazo) return;
        const doc = prepararEdicionRamales(redKey, (r) =>
          r.id === trazo.id && r.diametro !== v ? { ...r, diametro: v } : r,
        );
        if (doc) guardarDibujoRci(redKey, doc);
      }
      editar((e) => {
        const r = e.redes[redKey];
        if (!r) return e;
        const i = fila.id ? r.ramales.findIndex((x) => x.id === fila.id) : fila.indiceOrigen;
        if (i < 0 || !r.ramales[i] || (!fila.id && r.ramales[i].id)) return e;
        const ramales = r.ramales.map((x, j) => (j === i ? { ...x, [k]: v } : x));
        return { ...e, redes: { ...e.redes, [redKey]: { ...r, ramales } } };
      });
    },
    [editar, redKey],
  );
  /* Ø/material de un tramo: además del estado, se escribe en el trazo del dibujo que lo
   *  originó — igual que Ramales (setRamal). Sin esto el merge prefería el Ø concreto del
   *  dibujo sobre el «Auto» digitado y el cambio no persistía al recargar (ped. usuario
   *  2026-12-17). El id de fila lleva sufijos de sección (#s0t/#sendt/#2): idTrazoDeFilaTramo
   *  recorta al trazo; PURAS: las secciones comparten el elemento del dibujo. */
  const sincronizarTramoDibujo = (i: number, campo: 'diametro' | 'material', v: string): void => {
    if (!redKey) return;
    const idTrazo = idTrazoDeFilaTramo(String(trams[i]?.id || ''), redKey);
    if (!idTrazo) return;
    const trazos = leerDocDePlan<DrawingData>(redKey)?.ramales ?? [];
    const trazo = trazos.find((r) => r.id === idTrazo);
    if (!trazo) return;
    const doc = prepararEdicionRamales(redKey, (r) =>
      r.id === trazo.id && r[campo] !== v ? { ...r, [campo]: v } : r,
    );
    if (doc) guardarDibujoRci(redKey, doc);
  };
  const setTramo = (i: number, k: 'dn' | 'mat') => (v: string) => {
    sincronizarTramoDibujo(i, k === 'dn' ? 'diametro' : 'material', v);
    editar((e) => {
      const r = e.redes[redKey];
      if (!r) return e;
      /* Marca manual: la mezcla (mezclarFilas) da precedencia a este valor sobre el dibujo —
       * sin ella el Ø/material del dibujo lo revertía al recargar (H-01). El espejo al dibujo
       * solo cubre el lienzo; la autoridad es el estado hidráulico. */
      const marca = k === 'dn' ? { dnManual: true } : { matManual: true };
      return {
        ...e,
        redes: {
          ...e.redes,
          [redKey]: {
            ...r,
            tramos: r.tramos.map((x, j) => (j === i ? { ...x, [k]: v, ...marca } : x)),
          },
        },
      };
    });
  };
  /* Accesorios digitados del modal (conteos + accManual): una sola escritura por fila. */
  const setTramoAcc = (i: number, cambios: Record<string, string>) =>
    editar((e) => {
      const r = e.redes[redKey];
      if (!r) return e;
      return {
        ...e,
        redes: {
          ...e.redes,
          [redKey]: {
            ...r,
            tramos: r.tramos.map((x, j) => (j === i ? { ...x, ...cambios } : x)),
          },
        },
      };
    });
  /* Claves de la RED entera: material/cota de los ramales y raíz de la derivación. */
  const setRedK = (k: 'mat' | 'zRam' | 'raiz') => (v: string) => {
    if (k === 'mat' && redKey) {
      const doc = prepararEdicionRamales(redKey, (r) =>
        r.net === 'rci' && r.tipo === 'ramal' && r.material !== v ? { ...r, material: v } : r,
      );
      if (doc) guardarDibujoRci(redKey, doc);
    }
    editar((e) => {
      const r = e.redes[redKey];
      if (!r) return e;
      return {
        ...e,
        redes: {
          ...e.redes,
          [redKey]: {
            ...r,
            [k]: v,
            ...(k === 'mat' ? { ramales: r.ramales.map((x) => ({ ...x, mat: v })) } : {}),
          },
        },
      };
    });
  };
  /* Cota de un nudo (una por nudo; crea la entrada si aún no existe). La derivación usa la
   * misma vía: nodos[raiz].z. */
  const setZNudo = (nodo: string) => (v: string) =>
    editar((e) => {
      const r = e.redes[redKey];
      if (!r) return e;
      const nodos = { ...(r.nodos || {}) };
      nodos[nodo] = { ...(nodos[nodo] || { z: '' }), z: v };
      return { ...e, redes: { ...e.redes, [redKey]: { ...r, nodos } } };
    });

  const [vrpAbierta, setVrpAbierta] = useState(false);
  /* Escape cierra el modal (listener a nivel documento, patrón HelpPanel). */
  useEffect(() => {
    if (!vrpAbierta) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setVrpAbierta(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [vrpAbierta]);

  /* Sub-pestañas SIEMPRE visibles (ped. usuario): Nudos/Detalle muestran su vacío cuando la
   * red no llega completa a la derivación. */
  /* La sub abierta vive en la nav del shell; cae a 'ramales' si no existe. */
  const navHid = useNavRci();
  const subActiva =
    navHid.sub && SUBS_HID.some((s) => s.id === navHid.sub) ? navHid.sub : 'ramales';

  /* Footer de totales: dibujados y con flujo contra lo que exige el área de diseño. */
  /* Doctrina «fluyen todos los dibujados»: pasarse del mínimo CUMPLE, no es REVISAR (el
   * motor y el resumen ya usan >=). Ej: 16 dibujados con flujo y 7 requeridos -> CUMPLE. */
  const okN = rd ? rd.flTot >= ro.Nreq : false;

  return (
    <>
      {/* Avisos de la red encima de los bloques (ramal flotante, nudo sin cerrar…). */}
      {rd && (rd.errs.length || rd.avisos.length) ? (
        <AvisosRci avisos={[...rd.errs, ...rd.avisos]} />
      ) : null}
      {/* Strip resumen del HTML (#hidSummary): los KPIs del cálculo del piso. */}
      <HidSummary R={R} tip={tip} estado={estado} />
      <HydraulicSubTabs sub={subActiva} onSub={(id) => navHid.irA('hidraulica', id)}>
        <HydraulicFloorTables
          ctx={ctx}
          subActiva={subActiva}
          planId={planId}
          editRam={editRam}
          toggleEditRam={toggleEditRam}
          editTram={editTram}
          toggleEditTram={toggleEditTram}
          matRamales={matRamales}
          C={C}
          sinSistema={sinSistema}
          sistemaRamales={sistemaRamales}
          zRamTxt={zRamTxt}
          rams={rams}
          rd={rd}
          setRamal={setRamal}
          okN={okN}
          roc={ro}
          strip={strip}
          trams={trams}
          fijosT={fijosT}
          red={red}
          setTramo={setTramo}
          setZNudo={setZNudo}
          setRedK={setRedK}
          setTramoAcc={setTramoAcc}
          raiz={raiz}
          raizMontante={raizMontante}
          nudosLista={nudosLista}
          altDeriv={altDeriv}
          zRaizTxt={zRaizTxt}
          onVerVrp={() => setVrpAbierta(true)}
        />
      </HydraulicSubTabs>
      {vrpAbierta ? (
        <ModalOverlay>
          {' '}
          <div
            aria-label="Instalación típica de la derivación"
            style={{
              background: 'var(--bg2)',
              border: '1px solid var(--line)',
              borderRadius: 8,
              width: 'min(880px, calc(100vw - 40px))', // <dialog> padre fit-content: un 100% colapsa
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '12px 16px',
              boxShadow: '0 12px 30px rgba(0,0,0,.5)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--txt)' }}>
                Instalación típica de la derivación
              </h3>
              <button
                type="button"
                onClick={() => setVrpAbierta(false)}
                aria-label="Cerrar instalación típica"
                style={{ ...BTN_INL, marginLeft: 'auto' }}
              >
                Cerrar ✕
              </button>
            </div>
            <VrpSvg />
          </div>
        </ModalOverlay>
      ) : null}
    </>
  );
}
