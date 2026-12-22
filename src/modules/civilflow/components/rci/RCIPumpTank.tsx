/** Sección 6 del diseño RCI (Red Contra Incendio): bomba principal (NFPA 20) y tanque (NFPA 22)
 *  en SOLO LECTURA; los campos editables viven en Entradas → Bomba. Ej: el ejemplo muestra D2
 *  de 500 gpm @ 127.36 psi en la brida y curva nominal a 141 psi. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { SecRci, KvTabla, SubTabsRci, useNavRci, type RciCtx, type SubItemRci } from './RCIUI.tsx';
import type { KvRci } from '../../utils/rci/RCIRowsModel.ts';
import {
  filasCuartoBomba,
  filasDemandasBrida,
  kvSeleccion,
  kvSuccion,
  kvJockey,
  kvTanque,
} from '../../utils/rci/RCIRowsModelExtras.ts';
import { PumpSvg, dibujaCurvaBomba, temaResuelto } from './RCISvgSchemas.tsx';
import type { BombaResult, Edificio, RouteResult } from '../../lib/rci/types.ts';
import { TH, TD } from '../../styles/sharedTableStyles.ts';
import { ModalOverlay } from '../../../../components/shared/ModalShell.tsx';

/** Sub-pestañas de la pestaña Bomba (los ids de SUBS_POR_TAB['bomba'] que toca RUTA_DE: los
 *  «Ir al dato» de bomba caen en 'demanda'). Ej: setSub('jockey') muestra curva + jockey + tanque. */
const SUBS: SubItemRci[] = [
  { id: 'demanda', titulo: 'Demanda, selección y succión' },
  { id: 'jockey', titulo: 'Curva, jockey y tanque' },
];

/** Botón chico "Ver esquema" / "Ir al dato" (patrón .btn.small del HTML). */
const BTN_MIN: React.CSSProperties = {
  fontSize: 11,
  padding: '2px 9px',
  cursor: 'pointer',
  border: '1px solid var(--line)',
  borderRadius: 4,
  background: 'transparent',
  color: 'var(--txt2)',
  fontFamily: 'var(--body)',
};

/** Bloque de solo lectura (SecRci): título y nota en el header, tabla kv y, si trae `esquema`,
 *  el botón «Ver esquema» que abre el modal del cuarto de bombas. Ej: <CardKv id="bomba"
 *  titulo="Demandas en la brida de descarga" filas={kvDemandas(R.bomba)} esquema="desc" … />. */
/* `icono` va a la IZQUIERDA del título; `ayuda` sale en popover bajo el título (InfoPopover). */
function CardKv({
  id,
  titulo,
  nota,
  filas,
  contenido,
  titulos,
  unidad,
  esquema,
  abrirEsquema,
  icono,
  ayuda,
}: {
  /** Ancla del bloque (SecRci antepone «rci-»); el primero de la pestaña lleva rci-bomba. */
  id: string;
  titulo: string;
  nota?: string;
  /** Filas kv; se ignora si llega `contenido`. */
  filas?: KvRci[];
  /** Tabla propia (Demandas y Cuarto de bombas replican las del HTML con sus columnas). */
  contenido?: ReactNode;
  /** Encabezado de columnas del KV (KVH del HTML: Parámetro · Valor · Unidad · Referencia). */
  titulos?: boolean;
  /** Unidad en su propia columna (u del HTML) en vez de inline tras el valor. */
  unidad?: boolean;
  esquema?: 'suc' | 'desc';
  abrirEsquema?: (m: 'suc' | 'desc') => void;
  /** Ruta pública del icono decorativo (ej. '/iconos/seleccion_bomba.webp'). */
  icono?: string;
  /** Ayuda corta del bloque: el título la muestra en globo popover. */
  ayuda?: string;
}) {
  return (
    <SecRci
      id={id}
      titulo={titulo}
      nota={nota}
      icono={icono}
      ayuda={ayuda}
      extra={
        esquema && abrirEsquema ? (
          <button type="button" onClick={() => abrirEsquema(esquema)} className="rci-scheme-link">
            Ver esquema
          </button>
        ) : undefined
      }
    >
      {contenido ?? (
        <KvTabla
          label={titulo}
          filas={filas ?? []}
          titulos={titulos}
          unidad={unidad}
          labels={
            titulos ? { l: 'Parámetro', v: 'Valor', u: 'Unidad', n: 'Referencia' } : undefined
          }
        />
      )}
    </SecRci>
  );
}

/** Celdas de las tablas replicadas del HTML (Demandas y Cuarto): densidad de la tabla RCI.
 *  Sin MAYÚSCULAS forzadas (el th global de .tbl las impone): solo la primera letra. */
const TH_KV = { ...TH, fontSize: 11, textTransform: 'none' } as const;
const TD_KV = { ...TD, fontSize: 13, padding: '3px 6px' } as const;
/** Etiqueta de fila (th de la primera columna, alineada a la izquierda como el HTML). */
const TH_ROW: CSSProperties = {
  ...TD_KV,
  textTransform: 'none',
  textAlign: 'left',
  whiteSpace: 'nowrap',
  color: 'var(--txt2)',
  fontWeight: 400,
};

/** Tabla «Demandas en la brida de descarga» (demTable del HTML): una fila por demanda con Q,
 *  P descarga, P succión y P neta en columnas. Ej: D1 411,2 gpm y D2 500,0 gpm. */
function TablaDemandas({ b }: { b: BombaResult }) {
  return (
    <table className="tbl" style={{ fontSize: 13, borderCollapse: 'collapse' }}>
      <caption className="visually-hidden">Demandas en la brida de descarga</caption>
      <thead>
        <tr>
          <th scope="col" style={TH_KV}>
            Demanda
          </th>
          <th scope="col" style={TH_KV}>
            Q (gpm)
          </th>
          <th scope="col" style={TH_KV}>
            P desc.
          </th>
          <th scope="col" style={TH_KV}>
            P succ.
          </th>
          <th scope="col" style={TH_KV}>
            P neta
          </th>
        </tr>
      </thead>
      <tbody>
        {filasDemandasBrida(b).map((f) => (
          <tr key={f.l}>
            <th scope="row" style={TH_ROW}>
              {f.l}
            </th>
            {f.aplica ? (
              <>
                <td style={TD_KV}>{f.Q}</td>
                <td style={TD_KV}>{f.Pdes}</td>
                <td style={TD_KV}>{f.Psuc}</td>
                <td style={TD_KV}>{f.P}</td>
              </>
            ) : (
              <td colSpan={4} style={{ ...TD_KV, textAlign: 'left', color: 'var(--txt3)' }}>
                No aplica
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Tabla «Cuarto de bombas: descarga» (cbTable del HTML): concepto con D1 y D2 en columnas y
 *  la presión exigida en la brida destacada. Ej: 59,3 psi (D1) y 127,4 psi (D2). */
function TablaCuarto({ edif, gab }: { edif: Edificio; gab: RouteResult | null }) {
  return (
    <table className="tbl" style={{ fontSize: 13, borderCollapse: 'collapse' }}>
      <caption className="visually-hidden">Cuarto de bombas: descarga</caption>
      <thead>
        <tr>
          <th scope="col" style={TH_KV}>
            Concepto
          </th>
          <th scope="col" style={TH_KV}>
            D1 rociadores
          </th>
          <th scope="col" style={TH_KV}>
            D2 montantes
          </th>
          <th scope="col" style={TH_KV}>
            Unidad
          </th>
        </tr>
      </thead>
      <tbody>
        {filasCuartoBomba(edif, gab).map((f) => (
          <tr key={f.l}>
            <th scope="row" style={TH_ROW}>
              {f.l}
            </th>
            <td
              style={{
                ...TD_KV,
                fontWeight: f.hl ? 700 : 400,
                color: f.hl ? 'var(--rci)' : undefined,
              }}
            >
              {f.d1}
            </td>
            <td
              style={{
                ...TD_KV,
                fontWeight: f.hl ? 700 : 400,
                color: f.hl ? 'var(--rci)' : undefined,
              }}
            >
              {f.d2}
            </td>
            <td style={{ ...TD_KV, color: 'var(--txt3)' }}>{f.u}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Curva envolvente NFPA 20 sobre canvas (líneas 100 % / 150 %, churn, límite de componentes
 *  y puntos D1/D2 con margen). Re-pinta al cambiar la bomba o los límites y al cambiar el
 *  ancho del contenedor. Ej: <CurvaBomba bomba={R.bomba} Pcomp={175} Pmaxsis={174} />. */
function CurvaBomba({
  bomba,
  Pcomp,
  Pmaxsis,
}: {
  bomba: BombaResult;
  Pcomp: number | null;
  Pmaxsis: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const pintar = (): void => {
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth || 640;
      const h = cv.clientHeight || 300;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      const g = cv.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      dibujaCurvaBomba(g, w, h, bomba, temaResuelto(), { Pcomp, Pmaxsis });
    };
    pintar();
    const ro = new ResizeObserver(pintar);
    ro.observe(cv);
    return () => ro.disconnect();
  }, [bomba, Pcomp, Pmaxsis]);
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label="Curva envolvente de la bomba y puntos de demanda D1 y D2"
      /* Alto mayor que el canvas del HTML (230): la curva y sus etiquetas respiran. */
      style={{ width: '100%', height: 280, display: 'block' }}
    />
  );
}

/** Punto de la leyenda bajo la curva: cuadrito de línea o punto de color + texto. */
const LEGEND: React.CSSProperties = {
  display: 'flex',
  gap: 16,
  flexWrap: 'wrap',
  marginTop: 6,
  fontSize: 11,
  color: 'var(--txt2)',
};
/** Nota de criterios bajo la leyenda de la curva (HTML de referencia). */
const NOTA_CURVA: React.CSSProperties = {
  margin: '6px 0 0',
  fontSize: 11,
  color: 'var(--txt3)',
  lineHeight: 1.45,
  maxWidth: 1100,
};

/** Pestaña Bomba y tanque del diseño RCI. Ej: <RciBombaTanque ctx={ctx} /> dentro de RciDesign. */
export function RciBombaTanque({ ctx }: { ctx: RciCtx }) {
  const { estado, R } = ctx;
  const { tab: navTab, sub: navSub, irA } = useNavRci();
  const [esquema, setEsquema] = useState<'suc' | 'desc' | null>(null);

  /* La sub abierta vive en la nav (fuente única): los saltos «Ir al dato» y los clics propios
     pasan por irA('bomba', sub) — sin estado local que sincronizar. */
  const activa =
    navTab === 'bomba' && navSub && SUBS.some((s) => s.id === navSub) ? navSub : SUBS[0].id;
  const setSub = (s: string) => irA('bomba', s);

  return (
    <>
      <SubTabsRci subs={SUBS} sub={activa} setSub={setSub}>
        {activa === 'demanda' ? (
          /* Dos columnas (bgrid del HTML): Demandas + Selección a la izquierda; Cuarto de
             bombas + Succión y NPSH a la derecha, cada par apilado y alineado arriba. */
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 14,
              alignItems: 'start',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Ancla rci-bomba: destino del «Ir al dato» de las verificaciones de bomba. */}
              <CardKv
                id="bomba"
                titulo="Demandas en la brida de descarga"
                contenido={<TablaDemandas b={R.bomba} />}
                esquema="desc"
                abrirEsquema={setEsquema}
                icono="/iconos/demandas_brida_descarga.webp"
                ayuda="Q y P que la red de rociadores y los montantes exigen a la bomba: D1 (rociadores + mangueras) y D2 (montantes), NFPA 20"
              />
              <CardKv
                id="seleccion"
                titulo="Selección de la bomba"
                filas={kvSeleccion(R.bomba, estado.bomba.qrManual, estado.bomba.margen)}
                titulos
                unidad
                esquema="desc"
                abrirEsquema={setEsquema}
                icono="/iconos/seleccion_bomba.webp"
                ayuda="Bomba nominal elegida: caudal y presión en el 150 % del diseño y churn, con el margen que pide NFPA 20"
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <CardKv
                id="cuarto"
                titulo="Cuarto de bombas: descarga"
                nota="P en la base del montante + pérdidas = P exigida en la brida"
                contenido={<TablaCuarto edif={R.edif} gab={R.gab} />}
                esquema="desc"
                abrirEsquema={setEsquema}
                icono="/iconos/cuarto_bombas_descarga.webp"
                ayuda="Pérdidas y presiones desde la brida de la bomba hasta el montante: accesorios, VCP y tubería del cuarto"
              />
              <CardKv
                id="succion"
                titulo="Succión y NPSH"
                filas={kvSuccion(R.bomba, estado.bomba.npshr, estado.bomba.margenNpsh)}
                titulos
                unidad
                esquema="suc"
                abrirEsquema={setEsquema}
                icono="/iconos/succion_cavitacion.webp"
                ayuda="NPSH disponible vs requerido: la succión debe dejar margen sobre el NPSH del fabricante para no cavitacionar"
              />
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'stretch' }}>
            {/* Columna izquierda (~70 %): curva envolvente y demandas. */}
            <div
              style={{ flex: '1 1 68%', minWidth: 320, display: 'flex', flexDirection: 'column' }}
            >
              <SecRci
                id="curva"
                titulo="Curva envolvente y demandas"
                icono="/iconos/curva_envolvente_demandas.webp"
              >
                <CurvaBomba bomba={R.bomba} Pcomp={R.edif.Pc ?? null} Pmaxsis={R.bomba.Pmaxsis} />
                <div style={LEGEND}>
                  <span>
                    <i
                      style={{
                        display: 'inline-block',
                        width: 16,
                        height: 0,
                        borderTop: '2px solid var(--txt)',
                        verticalAlign: 'middle',
                        marginRight: 5,
                      }}
                    />
                    Curva envolvente NFPA 20
                  </span>
                  <span>
                    <i
                      style={{
                        display: 'inline-block',
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        background: 'var(--rci)',
                        verticalAlign: 'middle',
                        marginRight: 5,
                      }}
                    />
                    D1 rociadores + mangueras
                  </span>
                  <span>
                    <i
                      style={{
                        display: 'inline-block',
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        background: 'var(--af)',
                        verticalAlign: 'middle',
                        marginRight: 5,
                      }}
                    />
                    D2 montantes
                  </span>
                </div>
                <p style={NOTA_CURVA}>
                  Presión neta = descarga − succión: en obra, el manómetro de descarga marca esta
                  presión más la de succión. La bomba cumple si cada demanda (D1, D2) queda por
                  debajo de la curva; la distancia vertical entre el punto y la curva es el margen.
                  Puntos de prueba NFPA 20: cierre (churn) ≤ 140 % de la presión nominal, 100 % del
                  caudal a la presión nominal y 150 % del caudal a ≥ 65 % de la nominal.
                </p>
              </SecRci>
            </div>
            {/* Columna derecha (~25 %): jockey arriba y tanque abajo, apilados. */}
            <div
              style={{
                flex: '1 1 24%',
                minWidth: 210,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              <CardKv
                id="jockey"
                titulo="Bomba jockey"
                filas={kvJockey(R.bomba)}
                icono="/iconos/bomba_jockey.webp"
                ayuda="Bomba pequeña que mantiene la presión del sistema y arranca antes que la principal ante pequeñas fugas"
              />
              <CardKv
                id="tanque"
                titulo="Tanque"
                filas={kvTanque(R.tanque)}
                icono="/iconos/tanque.webp"
                ayuda="Capacidad y reserva del tanque según la duración de la demanda (NFPA 22): volumen bruto, útil y de cebado"
              />
            </div>
          </div>
        )}
      </SubTabsRci>

      {esquema ? <PumpRoomDiagram modo={esquema} onClose={() => setEsquema(null)} /> : null}
    </>
  );
}

/** Esquema compartido por Entradas y resultados: resalta succión o descarga. */
export function PumpRoomDiagram({ modo, onClose }: { modo: 'suc' | 'desc'; onClose: () => void }) {
  return (
    <ModalOverlay onClose={onClose} ariaLabel="Esquema del cuarto de bombas">
      <div
        style={{
          background: 'var(--bg2)',
          border: '1px solid var(--line)',
          borderRadius: 8,
          width: 'min(1180px, calc(100dvw - 32px))', // <dialog> padre fit-content: un 100% colapsa
          maxHeight: 'calc(100dvh - 32px)',
          overflowY: 'auto',
          boxShadow: '0 12px 30px rgba(0,0,0,.5)',
          padding: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <h3 style={{ margin: 0, fontSize: 14, color: 'var(--txt)' }}>
            Esquema del cuarto de bombas
          </h3>
          <span style={{ fontSize: 11, color: 'var(--txt3)' }}>
            {modo === 'suc'
              ? 'Resaltado: succión (datos de Succión y NPSH)'
              : 'Resaltado: descarga (datos de las tablas de demanda)'}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar esquema"
            style={{ ...BTN_MIN, marginLeft: 'auto', fontSize: 13, padding: '2px 8px' }}
          >
            ✕
          </button>
        </div>
        <PumpSvg modo={modo} />
      </div>
    </ModalOverlay>
  );
}

export default RciBombaTanque;
