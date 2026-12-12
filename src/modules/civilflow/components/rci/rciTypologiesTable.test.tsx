// @vitest-environment jsdom
/** Resumen de tipologías (ped. usuario 2026-12-03): la ayuda abre desde el RÓTULO de las 6
 *  columnas de criterios (API nativa Popover: ratón, teclado y toque) y chip «Fuera del alcance»
 *  cuando un piso de la tipología tiene una zona de almacenamiento con arrume > 3,66 m. */
import { expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { TablaTipologias } from './RCITypologiesTable.tsx';
import { clasificar } from '../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../lib/rci/example.ts';
import type { ZonaAlmacenamientoRci } from '../../lib/rci/types.ts';

/** Zona de arrume bajo con la altura dada en m (el umbral del chip: > 3,66 m). */
const zonaConArrume = (arrume: string): ZonaAlmacenamientoRci => ({
  id: 'z1',
  piso: 'piso-1',
  nombre: 'Repuestos',
  tipo: 'Arrume bajo',
  mercancia: 'Clase I',
  disposicion: 'Apilado en bloque sobre piso',
  embalaje: 'En cartón',
  estiba: 'Madera',
  arrume,
  repisa: 'Por determinar',
});

/** Ejemplo de verificación con el primer piso marcado «almacen = Sí» (riesgo G2). */
function estadoConZona() {
  const st = ejemploVerificacion();
  Object.assign(st.pisos.rows[0], { planId: 'piso-1', riesgo: 'Riesgo ordinario G2' });
  st.pisos.rows[0].almacen = 'Sí';
  return st;
}

it('ayuda del rótulo en Riesgo, S × L, Densidad, Área de diseño, Rociadores y Q teórico', async () => {
  const st = ejemploVerificacion();
  const r = await renderEnJsdom(
    <TablaTipologias
      grupos={clasificar(st).groups}
      rows={st.pisos.rows}
      typ={{}}
      onRep={vi.fn()}
    />,
  );
  try {
    /* Cada rótulo de criterio es el disparador (button.tip-label dentro de su th, ped.
       2026-12-04: sin icono «?»). */
    const botones = Array.from(r.container.querySelectorAll('th button.tip-label'));
    expect(botones).toHaveLength(6);
    const globos = Array.from(r.container.querySelectorAll('[role="tooltip"]'));
    expect(globos).toHaveLength(6);
    /* Cada botón abre SU globo y cada globo es un popover nativo (capa superior: el scroll de
       la tabla no lo recorta). */
    expect(globos.map((g) => g.getAttribute('popover'))).toEqual(Array(6).fill('auto'));
    for (const b of botones) {
      const id = b.getAttribute('popovertarget');
      expect(id, 'botón apunta a su globo').toBeTruthy();
      expect(r.container.querySelector(`[id="${id}"][role="tooltip"]`)).not.toBeNull();
    }
    const textos = globos.map((g) => g.textContent || '').join(' | ');
    expect(textos).toContain('redondea hacia arriba');
    expect(textos).toContain('densidad × área de diseño');
    expect(textos).toContain('Separación entre rociadores (S)');
    // La cobertura que se documenta es la EFECTIVA (máx(S o L, 2·Dmuro)), no S × L crudo.
    expect(textos).toContain('cobertura EFECTIVA');
  } finally {
    r.unmount();
  }
});

it('celda S × L muestra el par efectivo cuando Dmuro lo amplía', async () => {
  const st = ejemploVerificacion();
  // S 3,2 y L 3,0 con Dmuro 1,7 → cobertura efectiva 3,40 × 3,40 (la que usan Nreq y Q1).
  for (const row of st.pisos.rows) Object.assign(row, { S: 3.2, L: 3, Dmuro: 1.7 });
  const r = await renderEnJsdom(
    <TablaTipologias
      grupos={clasificar(st).groups}
      rows={st.pisos.rows}
      typ={{}}
      onRep={vi.fn()}
    />,
  );
  try {
    expect(r.container.textContent).toContain('3.20 × 3.00 (ef. 3.40 × 3.40)');
  } finally {
    r.unmount();
  }
});

it('chip «Fuera del alcance» solo con una zona de arrume > 3,66 m en la tipología', async () => {
  const st = estadoConZona();
  const tips = clasificar(st).groups;
  const fuera = await renderEnJsdom(
    <TablaTipologias
      grupos={tips}
      rows={st.pisos.rows}
      typ={{}}
      onRep={vi.fn()}
      zonas={[zonaConArrume('3.661')]}
    />,
  );
  try {
    expect(fuera.container.textContent).toContain('Fuera del alcance');
  } finally {
    fuera.unmount();
  }
  /* 3,66 exactos (inclusive) vuelve al alcance: el chip es el de siempre. */
  const dentro = await renderEnJsdom(
    <TablaTipologias
      grupos={tips}
      rows={st.pisos.rows}
      typ={{}}
      onRep={vi.fn()}
      zonas={[zonaConArrume('3.66')]}
    />,
  );
  try {
    expect(dentro.container.textContent).not.toContain('Fuera del alcance');
  } finally {
    dentro.unmount();
  }
});
