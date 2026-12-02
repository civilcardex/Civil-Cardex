// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import { NormativeInfo, etiquetaEstado, textoAyuda } from '../NormativeInfo.tsx';
import { evaluarRegla } from '../../../lib/normative/evaluate.ts';
import { REGLAS_NORMATIVAS } from '../../../lib/normative/rules.ts';

const regla = (id: string) => REGLAS_NORMATIVAS.find((r) => r.id === id)!;

it('la tooltip muestra la cita real y el estado, sin verde para referencias', () => {
  const noCumple = evaluarRegla(regla('PE-AF-VMAX'), { valor: 2.2, dn: '0.5' });
  expect(etiquetaEstado(noCumple)).toBe('No cumple');
  expect(textoAyuda(noCumple)).toContain('2.2 m/s ≥ 1.9 m/s');
  expect(textoAyuda(noCumple)).toContain('IS.010');

  const ref = evaluarRegla(regla('INT-NFPA13'), { valor: 1 });
  expect(etiquetaEstado(ref)).toBe('Referencial');
  expect(textoAyuda(ref)).toContain('Validación reglamentaria local pendiente');
});

it('puntero y foco muestran la ayuda; Escape cierra el panel y devuelve el foco', async () => {
  const c = evaluarRegla(regla('PE-AF-PRED'), { valor: 2 });
  const r = await renderEnJsdom(<NormativeInfo check={c} />);
  try {
    const btn = r.container.querySelector<HTMLButtonElement>(
      'button[aria-label^="Ayuda normativa"]',
    )!;
    btn.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    await r.flush();
    expect(r.container.querySelector('[role="tooltip"]')?.textContent).toContain('OS.050');

    btn.click();
    await r.flush();
    const enlace = Array.from(r.container.querySelectorAll('a')).find(
      (a) => a.textContent === 'Abrir fuente oficial',
    )!;
    expect(enlace.getAttribute('href')).toContain('gob.pe');
    expect(document.activeElement).toBe(enlace);

    enlace.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await r.flush();
    expect(r.container.querySelector('a')).toBeNull();
    expect(document.activeElement).toBe(btn);
  } finally {
    await r.unmount();
  }
});
