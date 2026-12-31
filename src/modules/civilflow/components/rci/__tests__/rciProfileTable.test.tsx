// @vitest-environment jsdom
/** Tabla «Presiones piso a piso» del Perfil RCI (Red Contra Incendio): encabezados completos
 *  sin colgroup recortado, chips verdes ocultos y VRP con etiqueta corta + detalle en popover. */
import { expect, it } from 'vitest';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import { clasificar, compute } from '../../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import { NavRciProvider, type RciCtx } from '../RCIUI.tsx';
import RciPerfil from '../RCIProfile.tsx';

function montarPerfil(estado: ReturnType<typeof ejemploVerificacion>) {
  const tips = clasificar(estado);
  const R = compute(estado, tips);
  const ctx = {
    estado,
    R,
    tips,
    edit: false,
    editar: () => {},
  } as unknown as RciCtx;
  return renderEnJsdom(
    <NavRciProvider nav={{ tab: 'perfil', sub: 'pisos', irA: () => {} }}>
      <RciPerfil ctx={ctx} />
    </NavRciProvider>,
  );
}

it('oculta chips verdes, muestra etiqueta corta de VRP roja con detalle en popover y deja columnas sin colgroup fijo', async () => {
  const est = ejemploVerificacion();
  // Fuerza VRP en P1 y velocidad alta en su primer tramo (Vmax muy baja) para generar el chip rojo.
  est.tub.Pcomp = 165;
  est.tub.Vmax = 0.1;
  est.esp = est.esp.map((e) => (e.cod === 'VRP' ? { ...e, modo: 'LD', valor: 83 } : e));
  const r = await montarPerfil(est);
  try {
    const tabla = r.container.querySelector('table')!;
    expect(tabla.querySelector('colgroup')).toBeNull();
    expect(tabla.style.tableLayout).toBe('');
    expect(r.container.querySelector('[aria-label="Presiones piso a piso"]')).not.toBeNull();

    // Ningún chip verde en la columna Acción (ej. reguladora Auto ni VRP OK ni OK plano).
    const textoTabla = tabla.querySelector('tbody')!.textContent || '';
    expect(textoTabla).not.toContain('Válvula reguladora incluida');

    // En la fila con VRP + velocidad alta: chip corto visible y detalle completo dentro del popover.
    const botonesAccion = Array.from(tabla.querySelectorAll('tbody button.tip-label')).map(
      (b) => b.textContent?.trim() || '',
    );
    expect(botonesAccion).toContain('VRP incluida - Velocidad alta');
    expect(botonesAccion.every((t) => !t.includes('ajuste ≈'))).toBe(true);
    const globos = Array.from(tabla.querySelectorAll('tbody [role="tooltip"]')).map(
      (g) => g.textContent || '',
    );
    expect(globos.some((g) => g.includes('ajuste ≈') && g.includes('pérdida'))).toBe(true);
  } finally {
    await r.unmount();
  }
});

it('sin alertas rojas ni amarillas no pinta chips verdes en Acción', async () => {
  const est = ejemploVerificacion();
  const r = await montarPerfil(est);
  try {
    const filas = Array.from(r.container.querySelectorAll('tbody tr'));
    expect(filas.length).toBe(3);
    for (const tr of filas) {
      const celdaAccion = tr.querySelectorAll('td')[12];
      expect(celdaAccion.textContent?.trim()).toBe('');
    }
  } finally {
    await r.unmount();
  }
});
