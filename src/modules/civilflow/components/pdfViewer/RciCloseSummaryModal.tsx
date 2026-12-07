/**
 * Resumen de verificaciones RCI (Red Contra Incendio) al pulsar «Cerrar dibujo»: lista las
 * incidencias de muros y separaciones agrupadas por piso. MISMO ESTILO Y REDACCIÓN que las
 * alertas del visor (GlobalAlertDialog): título ámbar con ⚠️ y borde inferior, texto en
 * gris azulado y botón ámbar en mayúsculas. «Aceptar» cierra el modal dejando el
 * visor abierto para corregir (el cierre NO guarda ni navega hasta cumplir).
 * Ej: <RciCloseSummaryModal incidencias={lista} onClose={editar} />.
 */
import { ModalShell } from '../../../../components/shared/ModalShell.tsx';
import { MONO_3D } from '../shared/config3d';
import type { IncidenciaRci } from './closeValidation.ts';

/** Metros con coma decimal y la precisión NECESARIA: si a 2 decimales la medida se vería igual
 *  que el límite de referencia, se baja a 3 (y 4) para que la diferencia sea visible.
 *  Ej: 1.799 con límite 1.8 → "1,799"; 2.515 sin referencia → "2,52". */
const fmtM = (n: number, ref?: number): string => {
  for (const d of [2, 3, 4]) {
    const txt = n.toFixed(d);
    if (ref === undefined || Math.abs(Number(txt) - ref) > 1e-9) return txt.replace('.', ',');
  }
  return n.toFixed(4).replace('.', ',');
};

/** Estilos tomados del GlobalAlertDialog (título S2, cuerpo, botón S3). */
const TITULO: React.CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
  color: '#F5A623',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  borderBottom: '1px solid rgba(255,255,255,0.06)',
  paddingBottom: 10,
  margin: 0,
};
const CUERPO: React.CSSProperties = {
  fontSize: 13,
  color: '#a9b8bd',
  lineHeight: 1.6,
  fontFamily: "'Geist', sans-serif",
  margin: '4px 0 16px',
};
const BTN: React.CSSProperties = {
  padding: '8px 18px',
  background: 'linear-gradient(135deg, #F5A623 0%, #d48b11 100%)',
  border: 'none',
  borderRadius: 6,
  color: '#111317',
  cursor: 'pointer',
  fontWeight: 700,
  fontSize: 12,
  fontFamily: MONO_3D,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
  boxShadow: '0 4px 12px rgba(245, 166, 35, 0.25)',
  transition: 'all 0.15s ease',
};

/** Diálogo con la lista de incidencias RCI del cierre; onClose = «Aceptar» (el visor queda abierto). */
export function RciCloseSummaryModal(props: {
  incidencias: IncidenciaRci[];
  onClose: () => void;
}): React.ReactElement {
  const { incidencias, onClose } = props;
  // Agrupado por piso conservando el orden de revisión (activo primero, luego los confirmados).
  const porPiso = new Map<string, IncidenciaRci[]>();
  for (const i of incidencias) {
    const lista = porPiso.get(i.piso) || [];
    lista.push(i);
    porPiso.set(i.piso, lista);
  }
  return (
    <ModalShell ariaLabel="Revisión RCI del dibujo" minWidth={520} onClose={onClose}>
      <div style={{ display: 'grid', gap: 12, padding: 4 }}>
        <div id="rci-close-title" style={TITULO}>
          <span style={{ fontSize: 22, lineHeight: 1 }}>⚠️</span> Revisión RCI del dibujo
        </div>
        <div style={CUERPO}>
          <p style={{ ...CUERPO, margin: '0 0 12px' }}>
            El dibujo tiene {incidencias.length} incidencia(s) de muros y separaciones. Corrige el
            dibujo y vuelve a pulsar «Cerrar dibujo» para guardar.
          </p>
          <div style={{ maxHeight: '50vh', overflowY: 'auto' }}>
            {[...porPiso.entries()].map(([piso, lista]) => (
              <div key={piso} style={{ marginBottom: 10 }}>
                <strong style={{ color: '#e2e2e8' }}>{piso}</strong>
                <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                  {lista.map((i, k) => (
                    <li key={`${i.elemento}-${i.regla}-${k}`}>
                      <strong style={{ color: '#e2e2e8' }}>{i.elemento || 'Piso'}</strong> —{' '}
                      {i.regla}
                      {i.medida != null && i.limite != null && (
                        <>
                          : {fmtM(i.medida, i.limite)} m (límite {fmtM(i.limite)} m)
                        </>
                      )}
                      {i.detalle && <> · {i.detalle}</>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} style={BTN}>
            Aceptar
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
