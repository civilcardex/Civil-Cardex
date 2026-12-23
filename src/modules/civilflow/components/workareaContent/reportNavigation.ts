/** Navegación «Ir al dato» del Informe: lleva una incidencia a su red en la pestaña Redes y, para
 *  RCI (Red Contra Incendio), entrega la sub-pestaña y el campo exactos por el handoff. */
import { REDES } from '../../constants/uiConfig';
import { RUTA_DE } from '../../utils/rci/RCIRowsModelExtras.ts';

/** Navega al dato de una incidencia: abre Redes con la red activa correcta y, si es «CONTRA
 *  INCENDIO», publica el pedido en sessionStorage + evento `rci-ir-a`. Ej: red 'Sanitaria' →
 *  setRedActiva('san') y setTab('redes'); RCI con `go` usa la ruta exacta de RUTA_DE. */
export function irAlDato(
  state: { setRedActiva: (red: string) => void; setTab: (tab: string) => void },
  red: string,
  go?: string[],
): void {
  if (red === 'CONTRA INCENDIO') {
    const ruta = go ? RUTA_DE(go) : { tab: 'verificaciones' as const, sub: 'todas' };
    const pedido = { tab: ruta.tab, sub: ruta.sub, campo: ruta.campo };
    try {
      sessionStorage.setItem('rci_ir_a', JSON.stringify(pedido));
    } catch {
      /* sin sessionStorage: el evento aún puede navegar si RCI está montado */
    }
    window.dispatchEvent(new CustomEvent('rci-ir-a', { detail: pedido }));
    state.setRedActiva('rci');
    state.setTab('redes');
    return;
  }
  const net = REDES.find((r) => r.lbl.toUpperCase() === red.toUpperCase())?.id;
  if (net) {
    state.setRedActiva(net);
    state.setTab('redes');
  }
}
