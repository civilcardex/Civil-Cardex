// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { useRciStripSync } from './useRciStripSync.ts';
import { RCI_ESTADO_VIVO_KEY } from '../../constants/storage-keys.ts';
import { saveToStorage } from '../../services/storageService.ts';
import { EV_RCI_VIVO_SAVED } from '../../utils/fixtureEvents.ts';
import { ejemploVerificacion } from '../../lib/rci/example.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';

// M-06 (auditoría 2026-12-11): el hook aísla la sincronización de la franja RCI, así que
// se prueba DIRECTAMENTE: datos ausentes al montar y datos tardíos por evento, sin montar
// el visor completo. La franja, la selección y el foco siguen en ViewerStage.

const PLAN_ID = 12345;
const PLAN = String(PLAN_ID);

// Referencias ESTABLES (en el visor vienen de props/contexto): un literal por render
// re-dispararía el efecto de sincronización y el test entraría en bucle.
const PLANOS: PlanItem[] = [];
const ENGINE_REF = {
  current: {
    _loadedPlanId: PLAN_ID,
    ramales: [
      { net: 'rci', accesorioInicio: 'rociador', accesorioFin: 'rociadorNF#3', accMed: {} },
      { net: 'rci', accMed: { accMed1: 'rociador#2' } },
      { net: 'af', accesorioInicio: 'rociador' },
    ],
    bajantes: [{ net: 'rci', tipo: 'gabinete' }],
  },
} as unknown as React.RefObject<PlanoEngine | null>;
const ID_REF = { current: PLAN_ID } as React.RefObject<number | null>;

function Sonda() {
  const { rciLectura, rocCuenta } = useRciStripSync({
    engineRef: ENGINE_REF,
    currentId: PLAN_ID,
    currentIdRef: ID_REF,
    planos: PLANOS,
  });
  return (
    <div>
      <span data-testid="s">
        {rciLectura ? `${rciLectura.fila.S ?? ''}|${rciLectura.fila.L ?? ''}` : 'sin-datos'}
      </span>
      <span data-testid="cuenta">
        {rocCuenta.dibujados}/{rocCuenta.enFlujo}/{String(rocCuenta.gabDibujado)}
      </span>
    </div>
  );
}

describe('useRciStripSync', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('sin espejo al montar: lectura ausente, pero el conteo del engine vivo sale ya', async () => {
    const r = await renderEnJsdom(<Sonda />);
    try {
      expect(r.container.querySelector('[data-testid="s"]')?.textContent).toBe('sin-datos');
      // 3 rociadores dibujados en rci (inicio, fin NF y accMed), 2 en flujo (NF excluido) y GAB.
      expect(r.container.querySelector('[data-testid="cuenta"]')?.textContent).toBe('3/2/true');
    } finally {
      await r.unmount();
    }
  });

  it('datos tardíos: al guardarse el espejo (EV_RCI_VIVO_SAVED) la lectura aparece', async () => {
    const r = await renderEnJsdom(<Sonda />);
    try {
      expect(r.container.querySelector('[data-testid="s"]')?.textContent).toBe('sin-datos');
      const est = ejemploVerificacion();
      est.pisos.rows[0] = { ...est.pisos.rows[0], planId: PLAN, S: 4.2, L: 3.5 };
      saveToStorage(RCI_ESTADO_VIVO_KEY, est, { sinDiario: true });
      await act(async () => {
        window.dispatchEvent(new Event(EV_RCI_VIVO_SAVED));
      });
      await r.flush();
      expect(r.container.querySelector('[data-testid="s"]')?.textContent).toBe('4.2|3.5');
    } finally {
      await r.unmount();
    }
  });
});
