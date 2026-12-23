import { afterEach, describe, expect, it, vi } from 'vitest';
import { irAlDato } from '../reportNavigation.ts';

describe('irAlDato', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('mapea la etiqueta visible de la red a su id y abre Redes', () => {
    const setRedActiva = vi.fn();
    const setTab = vi.fn();
    irAlDato({ setRedActiva, setTab }, 'Agua fría');
    expect(setRedActiva).toHaveBeenCalledWith('af');
    expect(setTab).toHaveBeenCalledWith('redes');
  });

  it('una red desconocida no navega', () => {
    const setRedActiva = vi.fn();
    const setTab = vi.fn();
    irAlDato({ setRedActiva, setTab }, 'Inexistente');
    expect(setRedActiva).not.toHaveBeenCalled();
    expect(setTab).not.toHaveBeenCalled();
  });

  it('RCI guarda el pedido en sessionStorage, dispara rci-ir-a y abre la red rci', () => {
    const guardado = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      setItem: (k: string, v: string) => guardado.set(k, v),
    });
    const eventos: CustomEvent[] = [];
    vi.stubGlobal('window', {
      dispatchEvent: (e: Event) => {
        eventos.push(e as CustomEvent);
        return true;
      },
    });
    const setRedActiva = vi.fn();
    const setTab = vi.fn();
    irAlDato({ setRedActiva, setTab }, 'CONTRA INCENDIO', ['verificaciones', 'hidraulica']);
    const pedido = guardado.get('rci_ir_a');
    expect(pedido).toBeTruthy();
    expect(JSON.parse(pedido as string).tab).toBe('verificaciones');
    expect(eventos).toHaveLength(1);
    expect(eventos[0].type).toBe('rci-ir-a');
    expect(eventos[0].detail).toEqual(JSON.parse(pedido as string));
    expect(setRedActiva).toHaveBeenCalledWith('rci');
    expect(setTab).toHaveBeenCalledWith('redes');
  });
});
