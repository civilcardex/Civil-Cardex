/** Sección 5 del diseño RCI (Red Contra Incendio): gabinetes y siamesa NFPA 14 — la demanda de
 *  montantes y la ruta del montante hasta el cuarto de bombas. Ej: Clase III pide 500 gpm @ 100 psi
 *  en la salida más remota y cierra con 127.36 psi en la brida de la bomba. */
import { useState } from 'react';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import { usePuedeEditar } from '../../../../components/shared/WriteGuard.tsx';
import { BTN_INL as BTN } from '../shared/buttonStyles';
import {
  EditTablaBtn,
  SecRci,
  SubTabsRci,
  KvTabla,
  useEditarTabla,
  useNavRci,
  type RciCtx,
  type SubItemRci,
} from './RCIUI.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { TH, TD } from '../../styles/sharedTableStyles.ts';
import { kvSiamesa } from '../../utils/rci/RCIRowsModel.ts';
import { SUBS_POR_TAB } from '../../utils/rci/RCIRowsModelExtras.ts';
import { filasGabinete, fmt } from '../../utils/rci/RCIRowsModel2.ts';
import { ResumenRci, type MetricaRci } from './RCISummary.tsx';
import { num, salidaPropuestaPorClase } from '../../lib/rci/hydraulics.ts';
import type { RciState } from '../../lib/rci/types.ts';
import { CabinetFloorRows } from './CabinetFloorRows.tsx';
import { FILA_BASE_CUARTO } from '../../utils/rci/rowsModel/defaults.ts';
import { RciAccessoriesModal, type AccChanges } from './RCIAccessoriesModal.tsx';
import type { FilaAccModal } from './accessoryDraft.ts';
import { usePlans } from '../../context/PlansContext.tsx';
import { leerDocDePlan } from '../../utils/readPlanDrawing.ts';
import { writeBajantePropToDrawing } from '../../utils/writeDiameterToDrawing.ts';
import { emitTrazosSaved, trazosDe } from '../../utils/fixtureEvents.ts';
import { getActiveProyectoId } from '../../services/storageService.ts';

const TH10 = { ...TH, fontSize: 12 } as const;
const TDC = { ...TD, fontSize: 14, padding: '2px 4px' } as const;

const gabPiso = (ni: unknown): string => String(ni || '').replace(/^Gab\s+/, '');

/** Sub-pestañas de Gabinetes: la de SUBS_POR_TAB (destino de «Ir al dato») más la siamesa. */
const SUBS_GAB: SubItemRci[] = [
  ...SUBS_POR_TAB['gabinetes'].map((s) => ({
    id: s.id,
    titulo: s.id === 'ruta' ? 'Ruta del montante' : s.l,
  })),
  { id: 'siamesa', titulo: 'Siamesa' },
];

/** Cuerpo de la Sección 5: franja de demanda de montantes encima y las 2 subs (SUBS_GAB):
 *  'ruta' (estado de cada tramo al cuarto de bombas) y 'siamesa' (conexión de bomberos).
 *  Ej: <RciGabinetes ctx={ctx} /> con exigeSP 'No' muestra solo el salto a Entradas. */
export default function RciGabinetes({ ctx }: { ctx: RciCtx }) {
  const { estado, R } = ctx;
  const navGab = useNavRci();
  const { irA } = navGab;
  const activa = navGab.sub ?? 'ruta';
  const spOn = estado.local.exigeSP === 'Sí';
  /* Edición SOLO de la tabla Ruta (useEditarTabla propio, patrón Pisos/Cuarto): un LISTO con una
   * Leq digitada inválida no sale del modo edición y devuelve el foco a esa celda. */
  const [editRuta, toggleEditRuta] = useEditarTabla();
  const [errorDiametro, setErrorDiametro] = useState('');
  const [leqError, setLeqError] = useState<{ clave: string; msg: string } | null>(null);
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
  const sinDecidir = (estado.pisos?.rows || []).filter((r) => String(r.salida ?? '').trim() === '');
  const propuestaSalida = salidaPropuestaPorClase(
    estado.sp.clase,
    (estado.montantes?.length || 0) > 0 ||
      (estado.gabinetes?.length || 0) > 0 ||
      (estado.seccionesMontante?.length || 0) > 0,
  );
  const completarSalidas = (): void => {
    if (!puedeEditar || !propuestaSalida || !sinDecidir.length) return;
    ctx.editar((e: RciState) => ({
      ...e,
      pisos: {
        ...e.pisos,
        rows: e.pisos.rows.map((r) =>
          String(r.salida ?? '').trim() === '' ? { ...r, salida: propuestaSalida } : r,
        ),
      },
    }));
  };
  const botonCompletar =
    puedeEditar && propuestaSalida && sinDecidir.length ? (
      <button
        type="button"
        onClick={completarSalidas}
        style={BTN}
        title={`Asignará «${propuestaSalida}» solo a: ${sinDecidir.map((r) => r.nombre).join(', ')} (las salidas ya elegidas no se tocan)`}
      >
        Completar salidas por clase ({sinDecidir.length} sin decidir)
      </button>
    ) : null;

  /* Sin salidas marcadas en Pisos del edificio — aviso en vez de filas fabricadas. Ninguna
     info de gabinetes sale del dibujo (ped. usuario 2026-12-10): la ruta nace de la columna
     Salidas; el dibujo solo se avisa en la franja S/L si falta el GAB. */
  const haySalida = (estado.pisos?.rows || []).some((r) => r.salida && r.salida !== 'Ninguna');
  if (spOn && !haySalida) {
    return (
      <section className="card">
        <div
          style={{
            padding: '10px 12px',
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
            fontSize: 12,
            color: 'var(--txt2)',
          }}
        >
          <span>
            Sin salidas de manguera marcadas: defina la salida de cada piso que lleve gabinete en
            Pisos del edificio (columna Salidas) y dibuje el gabinete en el plano de ese piso con la
            herramienta Gabinete (tecla J).
          </span>
          {botonCompletar}
          <button type="button" onClick={() => irA('hidraulica', 'ramales')} style={BTN}>
            Ir a Hidráulica
          </button>
        </div>
      </section>
    );
  }

  if (!spOn) {
    return (
      /* Card simple sin header: la pestaña entera es el aviso (montantes no exigidos). */
      <section className="card">
        <div
          style={{
            padding: '10px 12px',
            display: 'flex',
            gap: 10,
            alignItems: 'center',
            flexWrap: 'wrap',
            fontSize: 12,
            color: 'var(--txt2)',
          }}
        >
          <span>
            Sin gabinetes: el código local no exige montantes (salidas de manguera). Actívelo en
            Entradas → Normativa local.
          </span>
          <button
            type="button"
            onClick={() => irA('entradas', 'normativa', 'local.exigeSP')}
            style={BTN}
          >
            Ir al dato
          </button>
        </div>
      </section>
    );
  }

  /* Resumen del renderGab del HTML (4 métricas): presión mínima con la cota de la salida dentro de
   * la primera, caudal, salidas activas y demanda en brida + duración. La cota de cada gabinete es
   * NPT − cota de la bomba + altura de salida del gabinete (mont.hS, Entradas → Montantes), que es
   * la que usa el motor para zi; no interviene la altura de la conexión de bomberos. */
  const r0 = R.sp.rows[0];
  const outs = R.sp.rows.filter((r) => r.salida);
  const g = R.gab;
  const qAsignado =
    outs.reduce((a, r) => a + (num(r.qFijo) || 0), 0) +
    R.sp.rows.reduce((a, r) => a + (r.qExtra || 0), 0);
  const items: MetricaRci[] = [
    {
      k: r0
        ? `Presión mínima · salida más remota (${gabPiso(r0.ni)}, cota ${fmt(num(r0.zi))} m)`
        : 'Presión mínima · salida más remota',
      v: `${fmt(R.sp.Preq, 1)} psi`,
      ayuda: `NFPA 14: solo en la salida hidráulicamente más remota; abajo llega más presión por diferencia de cota. Su cota es NPT − cota de la bomba + altura de la salida del gabinete (${fmt(R.edif.hS, 2)} m, Entradas → Montantes); NFPA 14: entre 0,90 y 1,50 m sobre el NPT.`,
    },
    {
      k:
        outs.length > 1
          ? `Caudal · dos salidas más remotas (${outs.map((r) => gabPiso(r.ni)).join(' + ')})`
          : 'Caudal · salida más remota',
      v: `${fmt(R.sp.Qreq, 0)} gpm`,
      ayuda: `Caudal requerido por la clase de montantes; asignado en las salidas activas: ${fmt(qAsignado, 0)} gpm.`,
    },
    {
      k: 'Salidas activas',
      v: `${outs.length}`,
      ayuda:
        'Salidas que descargan en el cálculo: las dos más remotas en Clase I y III, la más remota en Clase II.',
    },
    {
      k: 'Demanda en brida (cuarto de bombas) · duración',
      v: `${g && g.valid ? `${fmt(g.Qend, 1)} gpm @ ${fmt(g.Pend, 1)} psi` : 'Ruta incompleta'} · ${fmt(R.sp.dur, 0)} min`,
      peligro: !(g && g.valid),
      ayuda:
        'Caudal y presión al cerrar la ruta en la brida de descarga de la bomba, con la duración de referencia de los montantes.',
    },
  ];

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
  const aplicarDnManual = (
    fila: (typeof filas)[number],
    idxCuarto: number | null,
    valor: string,
  ): void => {
    if (!puedeEditar) return;
    setErrorDiametro('');
    if (fila.dnKey) {
      const clave = fila.dnKey;
      const nudo = clave.slice(clave.lastIndexOf('|') + 1);
      const piso = estado.pisos.rows.find(
        (f) => nudo === 'piso:' + f.nombre || nudo === 'plan:' + f.planId,
      );
      const candidatas = (estado.seccionesMontante || []).filter(
        (s) =>
          piso &&
          (s.piso ? s.piso === piso.nombre : s.planId === piso.planId) &&
          (!piso.montanteId || s.montanteId === piso.montanteId),
      );
      const sec = candidatas[0];
      if (!sec || candidatas.length !== 1) {
        setErrorDiametro('Asocia el montante del piso en Tipologías antes de cambiar el diámetro.');
        return;
      }
      const doc = leerDocDePlan(sec.planId) as unknown as {
        bajantes?: { id?: string; code?: string; net?: string; tipo?: string }[];
      } | null;
      const mts = (doc?.bajantes || []).filter((b) => b.net === 'rci' && b.tipo === 'montante');
      const objetivo =
        mts.find(
          (b) =>
            String(b.id) === String(sec.montanteId) || String(b.code) === String(sec.montanteId),
        ) || (mts.length === 1 ? mts[0] : null);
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
        seccionesMontante: (e.seccionesMontante || []).map((s) => {
          if (s.planId !== sec.planId || s.piso !== sec.piso || s.montanteId !== sec.montanteId)
            return s;
          if (valor === 'auto') {
            const copia = { ...s, modo: 'auto' as const, dnNominal: '' };
            delete copia.dnResuelto;
            return copia;
          }
          return { ...s, modo: 'manual' as const, dnNominal: valor, dnResuelto: valor };
        }),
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
    fila: (typeof filas)[number],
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
  const filas = filasGabinete(R.edif, g);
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
  const pisosPendientes = new Set<string>();
  {
    const secciones = estado.seccionesMontante || [];
    for (const f of filas) {
      const piso = f.desde.startsWith('Gab ')
        ? f.desde.slice(4)
        : f.desde.startsWith('Cambio ')
          ? f.desde.slice(7)
          : null;
      if (!piso) continue;
      const pisoRow = R.edif.floors.find((x) => x.nombre === piso);
      if (!pisoRow) continue;
      let cand = secciones.filter((s) =>
        s.piso ? s.piso === pisoRow.nombre : pisoRow.planId ? s.planId === pisoRow.planId : false,
      );
      if (pisoRow.montanteId)
        cand = cand.filter((s) => (s.montanteId || '') === pisoRow.montanteId);
      if (!cand.length || new Set(cand.map((s) => s.montanteId || '')).size > 1)
        pisosPendientes.add(piso);
    }
  }
  const irAlPisoPendiente = (nombre: string): void => {
    const idx = R.edif.floors.find((x) => x.nombre === nombre)?.i;
    irA('tipologias', 'pisos', idx !== undefined ? `piso:${idx}:salida` : undefined);
  };

  const filaAccCuarto = accCuartoIdx !== null ? estado.mont.cuarto?.[accCuartoIdx] : undefined;
  const gabAccCuarto =
    accCuartoIdx !== null ? filas.filter((f) => !f.rutaId)[accCuartoIdx] : undefined;

  const sia = R.sia;
  const pasosSia = sia?.res ? sia.res.rows : [];

  return (
    <>
      <ResumenRci items={items} />
      <SubTabsRci subs={SUBS_GAB} sub={activa} setSub={(id) => irA('gabinetes', id)} ancho={190}>
        {activa === 'ruta' ? (
          filas.length ? (
            /* Ancla rci-montantes: destino del «Ir al dato» de las verificaciones de montantes. */
            <SecRci
              id="montantes"
              titulo="Ruta del montante"
              /* El Ø se edita en Entradas → Montantes/cuarto; aquí solo la Leq (Longitud Equivalente, Leq). */
              nota="Se genera con las salidas de Pisos y los datos del montante en Entradas; la Leq (m) y el Ø son editables aquí"
              icono="/iconos/montantes_nfpa14.webp"
              extra={
                <>
                  {botonCompletar}
                  {puedeEditar ? <EditTablaBtn on={editRuta} onToggle={alToggleRuta} /> : null}
                </>
              }
            >
              <TableScroll label="Gabinetes del piso">
                <table
                  className="tbl"
                  style={{
                    fontSize: 12,
                    borderCollapse: 'collapse',
                  }}
                >
                  <caption className="visually-hidden">Ruta del montante</caption>
                  <thead>
                    <tr>
                      <th scope="col" colSpan={2} style={TH10}>
                        Tramo del montante
                      </th>
                      <th scope="col" colSpan={2} style={TH10}>
                        Gabinete en el nudo inicial
                      </th>
                      <th scope="col" colSpan={3} style={TH10}>
                        Tubería
                      </th>
                      <th scope="col" rowSpan={2} style={TH10}>
                        <InfoPopover texto="Accesorios del tramo y su longitud equivalente (Leq, Longitud Equivalente) efectiva debajo cuando es positiva; es la misma Leq de la columna Leq (m), sin segundo campo">
                          Accesorios
                        </InfoPopover>
                      </th>
                      <th scope="col" colSpan={2} style={TH10}>
                        Cotas (m)
                      </th>
                      <th scope="col" colSpan={11} style={TH10}>
                        Resultados
                      </th>
                    </tr>
                    <tr>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Gab = gabinete del piso; Cambio = punto donde cambia la sección del montante; Base = base del montante; CB = cuarto de bombas">
                          Desde
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Nudo final del tramo, hacia la bomba">
                          Hasta
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Salida que descarga en el cálculo: las dos más remotas (Clase I y III) o la más remota (Clase II)">
                          Salida
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Caudal que descarga la salida de manguera en ese piso (250 gpm por salida en Clase I y III; 100 gpm en Clase II); vacío si ese nudo no descarga">
                          Caudal (gpm)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Material del tramo del montante">Material</InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Ø efectivo con el que se calculó el tramo: el del montante asociado al piso del nudo inicial (sección por piso); en el cuarto, el de esa tubería. Si no hay cálculo y el Ø es concreto, muestra ese Ø; en auto sin cálculo, «auto». Se edita en Entradas → Montantes (o el cuarto), no aquí">
                          Ø
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Longitud física del tramo en metros, antes de los accesorios">
                          L (m)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Cota de inicio del tramo (m) sobre la referencia de la bomba">
                          Inicio
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Cota de fin del tramo (m) sobre la referencia de la bomba">
                          Fin
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="En la primera fila: presión mínima de NFPA 14 en la salida más remota">
                          P inicio (psi)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Caudal que descarga la salida del nudo inicial (puede incluir el aporte extra en Base)">
                          q entra (gpm)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Caudal acumulado que transporta el tramo hacia la bomba">
                          Q (gpm)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Coeficiente C de Hazen-Williams (rugosidad) del material del tramo, según el sistema húmedo/seco">
                          C
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Leq (Longitud Equivalente) efectiva del tramo en metros. Automática: sale de los accesorios vigentes. Manual: la digitada sustituye el total automático (no suma); vacío vuelve a Auto y 0 explícito se conserva como manual. En Editar solo esta celda es editable y Accesorios muestra la misma Leq sin segundo campo. Las pérdidas directas especiales en psi no se convierten a Leq y se suman aparte en Pf">
                          Leq (m)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="L total del tramo (m): longitud física L + Leq efectiva de esta fila; no es acumulada de la ruta">
                          L total (m)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Pérdida por fricción del tramo (Hazen-Williams): J × L total. El desglose va en la Leq: fricción recta J × L más fricción de accesorios J × Leq; las pérdidas directas especiales en psi se suman aparte cuando existen">
                          Pf (psi)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Presión por desnivel del tramo (psi): Pe = 0,433 × 3,28084 × (cota inicio − cota fin); negativa al subir, positiva al bajar">
                          Pe (psi)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Presión al final del tramo: P inicio + Pf + Pe">
                          P fin (psi)
                        </InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="Velocidad del agua en el tramo">V (m/s)</InfoPopover>
                      </th>
                      <th scope="col" style={TH10}>
                        <InfoPopover texto="El verde indica que el tramo cumple. El rojo señala presión alta, presión baja o velocidad alta. El ámbar indica que se requiere una válvula reguladora. «Montante pendiente» permite revisar la conexión del piso.">
                          Estado
                        </InfoPopover>
                      </th>
                    </tr>
                  </thead>
                  <CabinetFloorRows
                    filas={filas}
                    edit={editRuta}
                    puedeEditar={puedeEditar}
                    cuartoCount={estado.mont.cuarto?.length || 0}
                    pisosMontantePendiente={pisosPendientes}
                    alIrAlPiso={irAlPisoPendiente}
                    onLeqManual={aplicarLeqManual}
                    alCambiarError={setLeqError}
                    onDnManual={aplicarDnManual}
                    faltaCuarto={faltaCuarto}
                    onCrearCuarto={puedeEditar ? crearCuarto : undefined}
                    onEditarAccesorios={
                      puedeEditar && editRuta ? (idx) => setAccCuartoIdx(idx) : undefined
                    }
                  />
                </table>
              </TableScroll>
              {errorDiametro && (
                <p role="alert" className="rci-err-note">
                  {errorDiametro}
                </p>
              )}
              {leqError ? (
                <p role="alert" className="rci-err-note">
                  {leqError.msg}
                </p>
              ) : null}
              {filaAccCuarto && accCuartoIdx !== null ? (
                <RciAccessoriesModal
                  titulo={`Accesorios del cuarto de bombas · ${filaAccCuarto.ni || 'Base'} → ${filaAccCuarto.nf || 'CB'}`}
                  vivo={[
                    {
                      label: 'Leq',
                      valor: gabAccCuarto?.Leq != null ? `${fmt(gabAccCuarto.Leq)} m` : '—',
                    },
                    {
                      label: 'Pf',
                      valor: gabAccCuarto?.Pf != null ? `${fmt(gabAccCuarto.Pf)} psi` : '—',
                    },
                    {
                      label: 'Q',
                      valor: gabAccCuarto?.Q != null ? `${fmt(gabAccCuarto.Q)} gpm` : '—',
                    },
                    {
                      label: 'P fin',
                      valor: gabAccCuarto?.Pfin != null ? `${fmt(gabAccCuarto.Pfin)} psi` : '—',
                    },
                  ]}
                  fila={
                    {
                      ...filaAccCuarto,
                      dnUsado: gabAccCuarto?.dnUsado ?? '',
                    } as FilaAccModal
                  }
                  sistema={estado.clas.sistema || ''}
                  catEsp={estado.esp}
                  onGuardar={(cambios) => aplicarAccCuarto(accCuartoIdx, cambios)}
                  onCerrar={() => setAccCuartoIdx(null)}
                />
              ) : null}
            </SecRci>
          ) : (
            <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--txt2)' }}>
              La ruta aparece al marcar salidas de manguera en Tipologías y completar el cuarto de
              bombas (Entradas → Montantes).
            </div>
          )
        ) : null}
        {activa === 'siamesa' ? (
          <SecRci id="siamesa" titulo="Siamesa" icono="/iconos/siamesa.webp">
            {/* Una tabla «Siamesa» con las dos subtablas del HTML en dos columnas, cada una
             * con su encabezado de tarjeta (ped. usuario). */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                gap: 14,
                alignItems: 'start',
              }}
            >
              <div
                style={{
                  border: '1px solid var(--line)',
                  borderRadius: 8,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '8px 12px',
                    borderBottom: '1px solid var(--line)',
                  }}
                >
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 16,
                      fontWeight: 600,
                      color: 'var(--txt2)',
                    }}
                  >
                    Siamesa: conexión de bomberos
                  </h3>
                  <span style={{ fontSize: 11, color: 'var(--txt3)' }}>
                    Datos en Entradas → Siamesa
                  </span>
                </div>
                <KvTabla
                  label="Siamesa: conexión de bomberos"
                  filas={kvSiamesa(sia, R.sp?.Preq ?? null)}
                  titulos
                  unidad
                  labels={{ l: 'Parámetro', v: 'Valor', u: 'Unidad', n: 'Referencia' }}
                />
              </div>
              <div
                style={{
                  border: '1px solid var(--line)',
                  borderRadius: 8,
                  overflow: 'hidden',
                }}
              >
                {sia && pasosSia.length ? (
                  <div>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: 16,
                        fontWeight: 600,
                        color: 'var(--txt2)',
                        padding: '8px 12px',
                        borderBottom: '1px solid var(--line)',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                    >
                      Ruta de la salida más remota a la siamesa
                    </h3>
                    <TableScroll label="Ruta del montante de gabinetes">
                      <table
                        className="tbl"
                        style={{
                          fontSize: 12,
                          borderCollapse: 'collapse',
                        }}
                      >
                        <caption className="visually-hidden">Ruta a la siamesa</caption>
                        <thead>
                          <tr>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Del nudo de la salida más remota a la siamesa (carro de bomberos)">
                                Tramo
                              </InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Caudal del carro de bomberos que pasa por el tramo">
                                Q (gpm)
                              </InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Diámetro del tramo de la ruta">Ø</InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Longitud del tramo en metros">L (m)</InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Pérdida por fricción del tramo (Hazen-Williams): J × (L + Leq efectiva, con la Leq manual compartida hasta Base cuando existe), más las pérdidas directas especiales en psi si las hay">
                                Pf (psi)
                              </InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Presión por desnivel del tramo (psi): Pe = 0,433 × 3,28084 × (cota inicio − cota fin); negativa al subir, positiva al bajar">
                                Pe (psi)
                              </InfoPopover>
                            </th>
                            <th scope="col" style={TH10}>
                              <InfoPopover texto="Presión al final del tramo">
                                P fin (psi)
                              </InfoPopover>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {pasosSia.map((o, i) => {
                            const r = sia.rows[i] || {};
                            return (
                              <tr key={i}>
                                <td className="c" style={{ ...TDC, textAlign: 'left' }}>
                                  {gabPiso(r.ni)} → {gabPiso(r.nf)}
                                </td>
                                <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                                  {o.ok ? fmt(o.Q, 0) : '—'}
                                </td>
                                <td className="c" style={TDC}>
                                  {o.ok ? o.dnUsed || r.dn || '—' : r.dn || '—'}
                                </td>
                                <td className="c" style={TDC}>
                                  {fmt(num(r.L))}
                                </td>
                                <td className="c" style={TDC}>
                                  {o.ok ? fmt(o.Pf) : '—'}
                                </td>
                                <td className="c" style={TDC}>
                                  {o.ok ? fmt(o.Pe) : '—'}
                                </td>
                                <td className="c" style={{ ...TDC, fontWeight: 700 }}>
                                  {o.ok ? fmt(o.Pfin, 1) : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </TableScroll>
                    <p
                      style={{
                        margin: '6px 2px 0',
                        fontSize: 11,
                        color: 'var(--txt3)',
                        lineHeight: 1.45,
                      }}
                    >
                      P fin del último tramo = presión requerida en las entradas de la siamesa. El
                      carro de bomberos alimenta el montante sin la bomba del edificio; se supone la
                      siamesa conectada en la base del montante (si entra en otro punto, ajuste
                      longitud y accesorios en Entradas → Siamesa). La Leq (Longitud Equivalente)
                      manual de los tramos hasta Base se refleja en esta ruta; la de Base → CB es
                      propia del cuarto de bombas y no entra aquí.
                    </p>
                  </div>
                ) : (
                  <p style={{ margin: '8px 2px 0', fontSize: 11.5, color: 'var(--txt3)' }}>
                    La ruta del carro de bomberos aparece al completar la siamesa en Entradas →
                    Siamesa (material, Ø y longitud).
                  </p>
                )}
              </div>
            </div>
          </SecRci>
        ) : null}
      </SubTabsRci>
    </>
  );
}
