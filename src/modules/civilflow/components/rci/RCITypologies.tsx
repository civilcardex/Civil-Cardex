/** Pestaña Tipologías del diseño RCI (Red Contra Incendio) en 3 sub-pestañas verticales, cada
 *  una su bloque titulado (SecRci): "Pisos del edificio" (ancla rci-tipologias del «Ir al
 *  dato»; tabla gris = nombre y NPT (Nivel de Piso Terminado, del PLANO) / amarillo = editable,
 *  EDITAR en el header), "Tipologías" (+ bloque "Avisos" cuando hay tipologías sin red) y
 *  "Corte esquemático" (pisos apilados por NPT con montante y bomba). Los defaults ya NO se
 *  editan aquí: clas.qr, roc.K y roc.Pmin viven en Rociadores → "Datos del rociador"; S, L y
 *  DMR se digitan por piso en la tabla de esta pestaña. Ej: marcar P3 con
 *  «★ aquí» calcula la red de T1 sobre el NPT de P3. */
import { type CSSProperties } from 'react';
import { SecRci, SubTabsRci, useNavRci, type RciCtx, type SubItemRci } from './RCIUI.tsx';
import { filasTipologias, resumenTipologias } from '../../utils/rci/RCIRowsModel.ts';
import {
  asignarTipo,
  normalizarTipo,
  propagarCambioDeBase,
  reactivarZonasDeTipo,
  renombrarTipo,
  tiposDe,
} from '../../utils/rci/rciTypes.ts';
import { ElevSvg } from './RCISvgBuilding.tsx';
import { TablaPisos } from './RCIFloorsTable.tsx';
import { TablaTipologias } from './RCITypologiesTable.tsx';
import { RciCriterios, RciRectFuego } from './RCISprinklers.tsx';
import type { NumIn, PisoRow, Tips } from '../../lib/rci/types.ts';

/** Sub-pestañas de la pestaña Tipologías (ids alineados con SUBS_POR_TAB['tipologias']/RUTA_DE,
 *  que manda los «Ir al dato» de pisos a la sub 'pisos'). Ej: setSub('corte') muestra el ElevSvg. */
const SUBS: SubItemRci[] = [
  { id: 'pisos', titulo: 'Pisos del edificio' },
  { id: 'tipos', titulo: 'Resumen de tipologías' },
  { id: 'criterios', titulo: 'Criterios de diseño' },
  { id: 'rectangulo', titulo: 'Rectángulo de fuego' },
  { id: 'corte', titulo: 'Corte esquemático' },
];
/** Item de leyenda del corte (patrón .legend del HTML). */
const LEG_ITEM: CSSProperties = {
  display: 'inline-flex',
  gap: 6,
  alignItems: 'center',
  fontSize: 11,
  color: 'var(--txt2)',
};
/** Bloque "Corte esquemático": el corte del edificio por tipologías (ElevSvg ya portado) con la
 *  leyenda corta del HTML. Ej: <ElevSvg pisos rows zBomba /> apila P1..P3 por NPT y marca B. */
function CorteEdificio({ pisos, tips, zBomba }: { pisos: PisoRow[]; tips: Tips; zBomba: NumIn }) {
  return (
    <SecRci id="corte" titulo="Corte esquemático" icono="/iconos/corte_esquematico.webp">
      {/* Bloque angosto y centrado: el SVG escala solo (viewBox) — sin scroll vertical. */}
      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <ElevSvg pisos={pisos} groups={tips} zBomba={zBomba} />
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 8 }}>
          <span style={LEG_ITEM}>
            <i
              style={{
                display: 'inline-block',
                width: 9,
                height: 9,
                borderRadius: 5,
                background: '#fff',
                border: '2.5px solid var(--rci, #f87171)',
                boxSizing: 'border-box',
              }}
            />
            Salida del montante: conexión 2½" (bomberos) o gabinete con manguera 1½"
          </span>
          <span style={LEG_ITEM}>
            <i
              style={{
                display: 'inline-block',
                width: 16,
                height: 0,
                borderTop: '3px solid var(--rci, #f87171)',
              }}
            />
            Montante
          </span>
          <span style={LEG_ITEM}>★ Piso representativo (color intenso)</span>
          <span style={LEG_ITEM}>B Eje de la bomba</span>
        </div>
      </div>
    </SecRci>
  );
}

/** Pestaña Tipologías del diseño RCI. Ej: <RciTipologias ctx={ctx} /> dentro de RciDesign. */
export function RciTipologias({ ctx }: { ctx: RciCtx }) {
  const { estado, tips, R, editar } = ctx;
  /* La sub abierta vive en la nav del shell (RciDesign): irA conmuta pestaña+sub y recuerda. */
  const nav = useNavRci();
  const { irA } = nav;
  const activa = nav.sub ?? SUBS[0].id;
  const filas = filasTipologias(estado, tips);
  const resumen = resumenTipologias(tips, R.edif);

  const setPiso = (i: number, k: keyof PisoRow) => (v: string) =>
    editar((e) => {
      const siguiente = {
        ...e,
        pisos: {
          ...e.pisos,
          rows: e.pisos.rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)),
        },
      };
      const actualizado =
        k === 'almacen' && v === 'Sí' ? reactivarZonasDeTipo(siguiente, i) : siguiente;
      return propagarCambioDeBase(e, actualizado, i);
    });
  const setRep = (tipId: string, nombre: string) =>
    editar((e) => ({ ...e, pisos: { ...e.pisos, rep: { ...e.pisos.rep, [tipId]: nombre } } }));
  /* Los niveles tipo se gestionan en la tabla de pisos; el motor y el desplegable leen la
     misma lista derivada del estado (★ incluido). */
  const tipos = tiposDe(estado);
  const asignar = (i: number, v: string): void => editar((e) => asignarTipo(e, i, v));
  /** Renombrar propaga a TODOS los pisos del tipo. Nombre duplicado → error sin tocar estado. */
  const renombrar = (viejo: string, nuevo: string): string | null => {
    let error: string | null = null;
    editar((e) => {
      const next = renombrarTipo(e, viejo, nuevo);
      if (!next) {
        error = `El nivel tipo «${normalizarTipo(nuevo)}» ya existe. Elija otro nombre.`;
        return e;
      }
      return next;
    });
    return error;
  };

  return (
    <SubTabsRci subs={SUBS} sub={activa} setSub={(id) => irA('tipologias', id)}>
      {activa === 'pisos' ? (
        <TablaPisos
          ctx={ctx}
          globalEstado={estado}
          filas={filas}
          nota={`${filas.length} piso(s) · ${resumen.length} tipología(s)`}
          tipos={tipos}
          asignar={asignar}
          renombrar={renombrar}
          setPiso={setPiso}
        />
      ) : null}
      {activa === 'tipos' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <TablaTipologias
            grupos={tips.groups}
            rows={estado.pisos.rows}
            typ={R.edif.typ}
            onRep={setRep}
            zonas={estado.clas.zonasAlmacenamiento}
          />
        </div>
      ) : null}
      {activa === 'criterios' ? <RciCriterios ctx={ctx} /> : null}
      {activa === 'rectangulo' ? <RciRectFuego ctx={ctx} /> : null}
      {activa === 'corte' ? (
        <CorteEdificio pisos={estado.pisos.rows} tips={tips} zBomba={estado.pisos.zBomba} />
      ) : null}
    </SubTabsRci>
  );
}

export default RciTipologias;
