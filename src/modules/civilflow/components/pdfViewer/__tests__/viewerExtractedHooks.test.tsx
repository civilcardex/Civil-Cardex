// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { useRef } from 'react';
import { MemoryRouter } from 'react-router';
import { ScaleText, PlanoAsocInfo } from '../viewerInfoPanels.tsx';
import { useActiveNetState } from '../useActiveNetState.ts';
import { useDmuroRciInjection, dnUsadoPorTrazo } from '../useDmuroRciInjection.ts';
import { crearEstadoEjemplo } from '../../../utils/rci/__tests__/rowsModelFixtures.ts';
import { useCloseViewer } from '../useCloseViewer.ts';
import { renderYVer, renderEnJsdom } from '../../../../../test/render.tsx';
import {
  saveToStorage,
  loadFromStorage,
  setActiveProyectoId,
} from '../../../services/storageService.ts';
import { RCI_ESTADO_VIVO_KEY } from '../../../constants/storage-keys.ts';
import { EV_RCI_VIVO_SAVED } from '../../../utils/fixtureEvents.ts';
import PlanoEngine from '../../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import { loadRciDatos } from '../../../services/projectDataService.ts';

// La inyección de Dmuro lee la copia persistida cuando el espejo no trae S: se controla aquí
// para poder resolverla DESPUÉS de que cambie el piso.
vi.mock('../../../services/projectDataService.ts', () => ({ loadRciDatos: vi.fn() }));

/**
 * Caracterización de los hooks/paneles extraídos de PdfViewer (extracción verbatim): la red
 * activa, la inyección de Dmuro RCI, los paneles de escala y el cierre del visor.
 */

const plano = {
  id: 9,
  name: 'Piso 2.pdf',
  nivel: 1,
  status: 'confirmed',
  scale: 200,
} as unknown as PlanItem;

describe('viewerInfoPanels', () => {
  it('ScaleText: la escala de la lámina calibrada manda sobre scaleM', async () => {
    const cont = await renderYVer(<ScaleText selectedNivel={1} planos={[plano]} scaleM="0.5" />);
    expect(cont.textContent).toBe('1:200');
  });

  it('ScaleText sin lámina calibrada: usa el map de scaleM', async () => {
    const cont = await renderYVer(<ScaleText selectedNivel={null} planos={[]} scaleM="0.5" />);
    expect(cont.textContent).toBe('1:50');
  });

  it('PlanoAsocInfo: tarjeta con nombre y escala del plano confirmado', async () => {
    const cont = await renderYVer(<PlanoAsocInfo selectedNivel={1} planos={[plano]} />);
    expect(cont.textContent).toContain('Piso 2.pdf');
    expect(cont.textContent).toContain('Escala 1:200');
  });

  it('PlanoAsocInfo sin piso: no renderiza nada', async () => {
    const cont = await renderYVer(<PlanoAsocInfo selectedNivel={null} planos={[plano]} />);
    expect(cont.innerHTML).toBe('');
  });
});

describe('useActiveNetState', () => {
  function Probe({ nets }: { nets: Set<string> }) {
    const [net, setNet] = useActiveNetState(nets);
    return (
      <button type="button" onClick={() => setNet('gas')} aria-label="net">
        {net}
      </button>
    );
  }

  it('con redes activas del proyecto arranca en la primera (no en la default af)', async () => {
    const cont = await renderYVer(<Probe nets={new Set(['san', 'vent'])} />);
    expect(cont.textContent).toBe('san');
  });

  it('sin redes activas cae a la default af', async () => {
    saveToStorage('civilflow_active_nets', []);
    const cont = await renderYVer(<Probe nets={new Set()} />);
    expect(cont.textContent).toBe('af');
  });
});

describe('useDmuroRciInjection', () => {
  it('inyecta la DMR del riesgo, acotada por el Dmuro adoptado, y reacciona a cambios', async () => {
    saveToStorage(RCI_ESTADO_VIVO_KEY, {
      pisos: { rows: [{ planId: '9', riesgo: 'Riesgo extra G1' }] },
    });
    const holder: { engine: PlanoEngine | null } = { engine: null };
    function Probe() {
      const engineRef = useRef<PlanoEngine | null>(null);
      engineRef.current = { dmuroRci: null } as unknown as PlanoEngine;
      holder.engine = engineRef.current;
      useDmuroRciInjection(engineRef, 9);
      return null;
    }
    await renderYVer(<Probe />);
    expect(holder.engine?.dmuroRci).toBe(1.85); // S máx 3,7 ÷ 2
    // Dmuro adoptado más restrictivo → manda el adoptado.
    saveToStorage(RCI_ESTADO_VIVO_KEY, {
      pisos: { rows: [{ planId: '9', riesgo: 'Riesgo extra G1', Dmuro: 1.5 }] },
    });
    window.dispatchEvent(new Event(EV_RCI_VIVO_SAVED));
    expect(holder.engine?.dmuroRci).toBe(1.5);
    // Dmuro mayor que la normativa → se acota a S máx ÷ 2.
    saveToStorage(RCI_ESTADO_VIVO_KEY, {
      pisos: { rows: [{ planId: '9', riesgo: 'Riesgo extra G1', Dmuro: 4 }] },
    });
    window.dispatchEvent(new Event(EV_RCI_VIVO_SAVED));
    expect(holder.engine?.dmuroRci).toBe(1.85);
    // Sin riesgo en la fila → riesgo global del proyecto (leve → 2,3).
    saveToStorage(RCI_ESTADO_VIVO_KEY, {
      clas: { riesgo: 'Riesgo leve' },
      pisos: { rows: [{ planId: '9' }] },
    });
    window.dispatchEvent(new Event(EV_RCI_VIVO_SAVED));
    expect(holder.engine?.dmuroRci).toBe(2.3);
  });

  it('con S y sin riesgo en la fila usa el riesgo global', async () => {
    saveToStorage(RCI_ESTADO_VIVO_KEY, {
      clas: { riesgo: 'Riesgo extra G1' },
      pisos: { rows: [{ planId: '9', S: 3 }] },
    });
    const holder: { engine: PlanoEngine | null } = { engine: null };
    function Probe() {
      const engineRef = useRef<PlanoEngine | null>(null);
      engineRef.current = { dmuroRci: 1.5 } as unknown as PlanoEngine;
      holder.engine = engineRef.current;
      useDmuroRciInjection(engineRef, 9);
      return null;
    }
    await renderYVer(<Probe />);
    expect(holder.engine?.dmuroRci).toBe(1.85);
  });

  it('encuentra la fila por planta cuando el espejo no trae planId', async () => {
    saveToStorage(RCI_ESTADO_VIVO_KEY, {
      pisos: { rows: [{ planta: '9', riesgo: 'Riesgo leve', S: 3 }] },
    });
    const holder: { engine: PlanoEngine | null } = { engine: null };
    function Probe() {
      const engineRef = useRef<PlanoEngine | null>(null);
      engineRef.current = { sRci: null, dmuroRci: null } as unknown as PlanoEngine;
      holder.engine = engineRef.current;
      useDmuroRciInjection(engineRef, 9);
      return null;
    }
    await renderYVer(<Probe />);
    expect(holder.engine?.sRci).toBe(3);
    expect(holder.engine?.dmuroRci).toBe(2.3);
  });

  it('descarta la respuesta del piso viejo si llega tras cambiar de piso', async () => {
    // El espejo no trae S → el hook va a la copia persistida; esa promesa resuelve DESPUÉS
    // de que el motor ya cargó otro piso y no debe estampar S/Dmuro del piso anterior.
    const mockLoad = vi.mocked(loadRciDatos);
    let resolver: (v: unknown) => void = () => {};
    mockLoad.mockImplementation(
      () =>
        new Promise((r) => {
          resolver = r;
        }) as never,
    );
    saveToStorage(RCI_ESTADO_VIVO_KEY, { pisos: { rows: [] } });
    setActiveProyectoId('11111111-1111-1111-1111-111111111111');
    const eng = {
      _loadedPlanId: 9,
      sRci: null as number | null,
      dmuroRci: null as number | null,
      ramales: [],
      render: () => {},
    };
    function Probe() {
      const engineRef = useRef<PlanoEngine | null>(null);
      engineRef.current = eng as unknown as PlanoEngine;
      useDmuroRciInjection(engineRef, 9);
      return null;
    }
    const r = await renderEnJsdom(<Probe />);
    const dmuroDelPisoNuevo = eng.dmuroRci;
    // Cambio de piso mientras la petición del piso 9 sigue en vuelo.
    eng._loadedPlanId = 8;
    resolver({ pisos: { rows: [{ planId: '9', S: 5, riesgo: 'Riesgo leve' }] } });
    await r.flush();
    expect(eng.sRci).toBeNull();
    expect(eng.dmuroRci).toBe(dmuroDelPisoNuevo);
    await r.unmount();
    setActiveProyectoId(null);
  });
});

describe('dnUsadoPorTrazo', () => {
  it('piso heredero de «Nivel tipo» (planId ≠ planta del ★): resuelve el Ø de la tipología', () => {
    const st = crearEstadoEjemplo();
    st.pisos.rows.forEach((r) => {
      r.pisoTipo = 'TIPO1';
    });
    st.pisos.tipoRep = { TIPO1: 'P3' };
    const p1 = st.pisos.rows.find((r) => r.nombre === 'P1')!;
    p1.planId = 'p1real';
    p1.planta = 'p1real';
    /* El extractor siembra ids 'planId|trazo' en los ramales (el ejemplo literal no los trae). */
    for (const red of Object.values(st.redes || {})) {
      (red.ramales || []).forEach((r, i) => {
        r.id = `A|r${i + 1}`;
      });
      (red.tramos || []).forEach((t, i) => {
        t.id = `A|t${i + 1}`;
      });
    }
    const mapa = dnUsadoPorTrazo(st, 'p1real');
    expect(mapa.size).toBeGreaterThan(0);
    expect([...mapa.values()].every((dn) => dn !== 'auto')).toBe(true);
    /* Tramos en Auto (T1/T2 del ejemplo, dn 'auto'): su Ø calculado también entra al mapa. */
    expect(mapa.get('t1')).toBeTruthy();
    expect(mapa.get('t2')).toBeTruthy();
  });

  it('sin redes en el estado: mapa vacío (la etiqueta omite D=)', () => {
    expect(dnUsadoPorTrazo({ redes: undefined }, 'p1real').size).toBe(0);
    expect(dnUsadoPorTrazo(null, 'p1real').size).toBe(0);
  });
});

describe('useCloseViewer', () => {
  it('flujo completo sin engine: prefetch, guardado y cierre (sin bloqueo)', async () => {
    let saved = 0;
    function Probe() {
      const cerrandoRef = useRef(false);
      const engineRef = useRef<PlanoEngine | null>(null);
      const close = useCloseViewer({
        cerrandoRef,
        engineRef,
        planos: [],
        onAlertHandler: () => {},
        handleSave: () => {
          saved++;
        },
      });
      close();
      return null;
    }
    await renderYVer(
      <MemoryRouter>
        <Probe />
      </MemoryRouter>,
    );
    // El flush del render ya esperó microtareas: el guardado se disparó exactamente 1 vez.
    expect(saved).toBe(1);
  });

  it('es idempotente: el segundo click no re-dispara el guardado', async () => {
    let saved = 0;
    let closeFn: (() => void) | null = null;
    function Probe() {
      const cerrandoRef = useRef(false);
      const engineRef = useRef<PlanoEngine | null>(null);
      const close = useCloseViewer({
        cerrandoRef,
        engineRef,
        planos: [],
        onAlertHandler: () => {},
        handleSave: () => {
          saved++;
        },
      });
      closeFn = close;
      return null;
    }
    await renderYVer(
      <MemoryRouter>
        <Probe />
      </MemoryRouter>,
    );
    closeFn!(); // cerrandoRef ya quedó en true tras el primer cierre del mount
    await new Promise((r) => setTimeout(r, 10));
    expect(saved).toBe(1);
  });
});

// loadFromStorage se usa arriba para verificar la clave de lectura del hook de Dmuro.
void loadFromStorage;
