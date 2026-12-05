// @vitest-environment jsdom
/**
 * Tests del aviso previo a sembrar rociadores: el párrafo del remedio aparece SOLO cuando la
 * flecha apunta al otro extremo, y los botones despachan confirmar/cancelar.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import { RciSeedWarningModal } from '../RciSeedWarningModal.tsx';

/** Monta el aviso con la flecha pedida y devuelve su texto y sus botones por etiqueta. */
async function montar(flechaAlInicio: boolean, onConfirm = vi.fn(), onClose = vi.fn()) {
  const r = await renderEnJsdom(
    <RciSeedWarningModal
      sTxt="3"
      flechaAlInicio={flechaAlInicio}
      onConfirm={onConfirm}
      onClose={onClose}
    />,
  );
  await r.flush();
  const texto = r.container.textContent ?? '';
  const boton = (etiqueta: string): HTMLButtonElement =>
    [...r.container.querySelectorAll('button')].find(
      (b) => (b.textContent ?? '').trim() === etiqueta,
    ) as HTMLButtonElement;
  return { texto, boton, onConfirm, onClose, unmount: r.unmount };
}

describe('RciSeedWarningModal', () => {
  it('con la flecha al inicio solo recuerda el sentido de siembra y el paso S', async () => {
    const { texto, unmount } = await montar(true);
    expect(texto).toContain('primer extremo dibujado');
    expect(texto).toContain('S = 3 m');
    expect(texto).not.toContain('OTRO extremo');
    await unmount();
  });

  it('con la flecha al otro extremo añade el remedio: cancelar → invertir → repetir', async () => {
    const { texto, unmount } = await montar(false);
    expect(texto).toContain('OTRO extremo');
    expect(texto).toContain('Invertir dirección del flujo');
    expect(texto).toContain('DESPUÉS de sembrar');
    await unmount();
  });

  it('«Dibujar rociadores» confirma y «Cancelar» cierra sin sembrar', async () => {
    const { boton, onConfirm, onClose, unmount } = await montar(true);
    boton('Dibujar rociadores').click();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    boton('Cancelar').click();
    expect(onClose).toHaveBeenCalledTimes(1);
    await unmount();
  });
});
