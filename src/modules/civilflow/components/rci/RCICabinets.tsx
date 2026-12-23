/** Sección 5 del diseño RCI (Red Contra Incendio): gabinetes y siamesa NFPA 14 — la demanda de
 *  montantes y la ruta del montante hasta el cuarto de bombas. Ej: Clase III pide 500 gpm @ 100 psi
 *  en la salida más remota y cierra con 127.36 psi en la brida de la bomba. */
import { SubTabsRci, useNavRci, type RciCtx, type SubItemRci } from './RCIUI.tsx';
import { BTN_INL as BTN } from '../shared/buttonStyles';
import { SUBS_POR_TAB } from '../../utils/rci/RCIRowsModelExtras.ts';
import { ResumenRci } from './RCISummary.tsx';
import { useCabinetEdit } from './useCabinetEdit.ts';
import { construirMetricasCabinet } from './cabinetSummary.ts';
import { haySalidaManguera } from './cabinetSalidaRules.ts';
import { CabinetRouteTable } from './CabinetRouteTable.tsx';
import { CabinetSiamesaSection } from './CabinetSiamesaSection.tsx';
import { CabinetCompleteSalidasButton } from './CabinetCompleteSalidasButton.tsx';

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
  const edit = useCabinetEdit(ctx, irA);
  const { puedeEditar, propuestaSalida, sinDecidir, completarSalidas, filas } = edit;

  const botonCompletar = (
    <CabinetCompleteSalidasButton
      puedeEditar={puedeEditar}
      propuestaSalida={propuestaSalida}
      sinDecidir={sinDecidir}
      onCompletar={completarSalidas}
    />
  );

  /* Sin salidas marcadas en Pisos del edificio — aviso en vez de filas fabricadas. Ninguna
     info de gabinetes sale del dibujo (ped. usuario 2026-12-10): la ruta nace de la columna
     Salidas; el dibujo solo se avisa en la franja S/L si falta el GAB. */
  const haySalida = haySalidaManguera(estado);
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

  const items = construirMetricasCabinet(R);

  return (
    <>
      <ResumenRci items={items} />
      <SubTabsRci subs={SUBS_GAB} sub={activa} setSub={(id) => irA('gabinetes', id)} ancho={190}>
        {activa === 'ruta' ? (
          filas.length ? (
            <CabinetRouteTable edit={edit} estado={estado} botonCompletar={botonCompletar} />
          ) : (
            <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--txt2)' }}>
              La ruta aparece al marcar salidas de manguera en Tipologías y completar el cuarto de
              bombas (Entradas → Montantes).
            </div>
          )
        ) : null}
        {activa === 'siamesa' ? (
          <CabinetSiamesaSection sia={R.sia} preq={R.sp?.Preq ?? null} />
        ) : null}
      </SubTabsRci>
    </>
  );
}
