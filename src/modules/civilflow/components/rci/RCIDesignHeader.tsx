/** Barras superiores del shell de RCIDesign (extraídas tal cual): la fila de pestañas con los
 *  chips de verificaciones a la derecha y la segunda fila con el selector de piso activo y
 *  los avisos del merge centrados. Sin estado propio — todo llega por props de RCIDesign.
 *  Ej: <RciDesignTopBar tab={tab} onSelectTab={...} noCumplen={n} conteo={...} onVerVerificaciones={...} />. */
import { AvisosRci, TabBarRci, COLOR_ESTADO, type TabRci } from './RCIUI.tsx';
import type { PisoRciFuente } from '../../utils/rci/extract.ts';

/** Fila superior: las PÁGINAS centradas (mismo patrón que las otras redes); los CHIPS de
 *  verificaciones al MISMO NIVEL a la derecha. La guía la maneja el shell vía onSelectTab. */
export function RciDesignTopBar({
  tab,
  onSelectTab,
  noCumplen,
  conteo,
  onVerVerificaciones,
}: {
  tab: TabRci;
  /** Al elegir una pestaña (la de «guia» abre el modal en el shell, sin cambiar la activa). */
  onSelectTab: (t: TabRci) => void;
  noCumplen: number;
  /** Conteo por estado para los chips resumen (solo se pintan los > 0). */
  conteo: { st: string; n: number }[];
  onVerVerificaciones: () => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <TabBarRci tab={tab} setTab={onSelectTab} noCumplen={noCumplen} />
      </div>
      <button
        type="button"
        onClick={onVerVerificaciones}
        title="Estado de las verificaciones — clic para verlas"
        style={{
          flexShrink: 0,
          display: 'flex',
          gap: 5,
          alignItems: 'center',
          border: 0,
          background: 'none',
          cursor: 'pointer',
          padding: '0 4px',
        }}
      >
        {conteo
          .filter((c) => c.n > 0)
          .map((c) => (
            <span
              key={c.st}
              style={{
                fontSize: 10,
                fontWeight: 700,
                fontFamily: 'var(--mono)',
                padding: '1px 7px',
                borderRadius: 9,
                color: COLOR_ESTADO[c.st],
                border: `1px solid ${COLOR_ESTADO[c.st]}`,
              }}
            >
              {c.n} {c.st === 'CUMPLE' ? 'cumplen' : c.st.toLowerCase()}
            </span>
          ))}
      </button>
    </div>
  );
}

/** Segunda fila (sección piso activo): selector de piso (solo en páginas posteriores a
 *  Hidráulica) y los avisos del merge centrados entre los extremos. */
export function RciActiveFloorRow({
  verPiso,
  fuentes,
  planIdActivo,
  onElegirPiso,
  avisos,
}: {
  /** La página actual calcula por piso (desde Hidráulica en adelante). */
  verPiso: boolean;
  fuentes: PisoRciFuente[];
  planIdActivo: string | null;
  onElegirPiso: (pid: string) => void;
  /** Avisos de extracción + huérfanos del merge (ya unidos por el shell). */
  avisos: string[];
}) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap',
        alignItems: 'center',
        padding: '0 0',
      }}
    >
      {verPiso ? (
        <>
          <span style={{ fontSize: 11, color: 'var(--txt3)', fontFamily: 'var(--mono)' }}>
            PISO ACTIVO
          </span>
          {/* Desplegable (ped. usuario): con muchos pisos los chips no caben en la fila. Solo
              en las páginas que calculan por piso (posteriores a Rociadores). */}
          {fuentes.length > 0 ? (
            <select
              value={planIdActivo || ''}
              onChange={(e) => onElegirPiso(e.target.value)}
              aria-label="Piso activo"
              style={{
                border: '1px solid var(--line)',
                borderRadius: 'var(--r)',
                padding: '3px 8px',
                fontSize: 12,
                fontFamily: 'var(--body)',
                color: 'var(--txt)',
                background: 'var(--bg3)',
                cursor: 'pointer',
              }}
            >
              {fuentes
                .toSorted((x, y) => y.npt - x.npt)
                .map((f) => (
                  <option key={f.planId} value={f.planId}>
                    {f.label}
                  </option>
                ))}
            </select>
          ) : (
            <span style={{ fontSize: 11, color: 'var(--txt3)' }}>
              Sin planos confirmados: confirme planos para registrar los pisos.
            </span>
          )}
        </>
      ) : null}
      {/* Avisos del merge CENTRADOS entre los chips de pisos y los de verificaciones
          (ped. usuario): contenedor flex-1 centrado — los extremos quedan anclados. */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          justifyContent: 'center',
          minWidth: 0,
          overflow: 'hidden',
        }}
      >
        <AvisosRci avisos={avisos} />
      </div>
    </div>
  );
}
