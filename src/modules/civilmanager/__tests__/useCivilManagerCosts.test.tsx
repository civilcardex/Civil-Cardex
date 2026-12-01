// @vitest-environment jsdom
/** Verifica que la cadena de memos extraída sigue reaccionando al catálogo: editar el precio
 *  de un insumo mueve el APU que lo consume (el caso que el proveedor usaba directo). */
import { describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { defaultState } from '../storage.ts';
import { useCivilManagerCosts } from '../useCivilManagerCosts.ts';
import type { Apu, CivilManagerState, Insumo } from '../types.ts';

// react-hooks/globals prohíbe escribir variables de módulo desde el render: el Probe
// RENDERIZA el resultado como JSON y el test lo lee del DOM tras cada act().
function Probe({ state }: { state: CivilManagerState }) {
  const costs = useCivilManagerCosts(state);
  return <div data-testid="costs">{JSON.stringify(costs)}</div>;
}

const insumo = (costo: number): Insumo =>
  ({
    id: 'i1',
    codigo: 'I1',
    nombre: 'Cemento',
    unidad: 'KG',
    origen: 'Local',
    categoria: 'C1',
    subcategoria: '',
    marca_referencia: '',
    costo_unitario: costo,
    fecha_cotizacion: '',
    apu_basico_id: '',
    proveedor_id: '',
  }) as Insumo;

const apu = (): Apu =>
  ({
    id: 'a1',
    codigo: 'APU-1',
    nombre: 'Zapata',
    categoria: 'C',
    unidad: 'M3',
    fecha_creacion: '',
    es_basico: false,
    recursos_mo: [],
    recursos_eq: [],
    recursos_ins: [{ insumo_id: 'i1', consumo: 2, desperdicios_pct: 0 }],
    recursos_transporte: [],
  }) as Apu;

describe('useCivilManagerCosts', () => {
  it('editar el costo de un insumo recalcula el APU dependiente', async () => {
    const cont = document.createElement('div');
    const root = createRoot(cont);
    const base = { ...defaultState(), insumos: [insumo(100)], apus: [apu()] };
    const costsDe = () => JSON.parse(cont.querySelector('[data-testid="costs"]')!.textContent!);
    try {
      await act(async () => {
        root.render(<Probe state={base} />);
      });
      expect(costsDe().apusCalc[0].subIns).toBe(200);
      await act(async () => {
        root.render(<Probe state={{ ...base, insumos: [insumo(150)] }} />);
      });
      expect(costsDe().apusCalc[0].subIns).toBe(300);
    } finally {
      await act(async () => root.unmount());
    }
  });
});
