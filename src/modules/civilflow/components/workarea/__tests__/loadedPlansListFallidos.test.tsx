// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import { ListaCargados } from '../plansTab/LoadedPlansList.tsx';
import type { PlanFallido } from '../../../services/planMetaUnion.ts';
import type { PlanItem } from '../../../context/PlansContext.tsx';

/* H-05: los planos fallidos se pintan EN SU POSICIÓN dentro de "Cargados" con REINTENTAR
   (deshabilitado mientras ese id está en vuelo) y ELIMINAR; sin VER ni REDEFINIR ORIGEN
   (no hay PDF que previsualizar). El motivo cambia el texto ("descargar" vs "guardar"). */

const vivo = (id: number, name: string): PlanItem => ({
  id,
  file: new File(['%PDF'], name, { type: 'application/pdf' }),
  name,
  nivel: null,
  scale: 100,
  status: 'confirmed',
  origen: null,
  factorX: null,
  factorY: null,
  calGlobal: null,
  definedScale: null,
});

const fallido = (id: number, name: string, motivo: PlanFallido['motivo']): PlanFallido => ({
  id,
  name,
  nivel: null,
  scale: 100,
  status: 'confirmed',
  motivo,
});

async function montar(filas: { planos: PlanItem[]; fallidos: PlanFallido[]; cargando?: number[] }) {
  const onReintentar = vi.fn();
  const { container, unmount, flush } = await renderEnJsdom(
    <ListaCargados
      planos={filas.planos}
      selectedPlanId={null}
      origenesCompartidos={new Set()}
      planRestore={{ cargando: filas.cargando ?? [], fallidos: filas.fallidos }}
      ordenCanonico={[1, 2, 3]}
      onSelect={() => {}}
      onCalibrar={() => {}}
      onEliminar={() => {}}
      onReintentar={onReintentar}
    />,
  );
  await flush();
  return { container, unmount, flush, onReintentar };
}

describe('ListaCargados: filas de planos fallidos entremezcladas', () => {
  it('el fallido va en su posición canónica con REINTENTAR habilitado y sin VER', async () => {
    const t = await montar({
      planos: [vivo(1, 'a.pdf'), vivo(3, 'c.pdf')],
      fallidos: [fallido(2, 'b.pdf', 'descarga')],
    });
    try {
      const filas = Array.from(t.container.querySelectorAll('li'));
      expect(filas).toHaveLength(3);
      expect(filas.map((li) => li.textContent)).toEqual([
        expect.stringContaining('a.pdf'),
        expect.stringContaining('b.pdf'),
        expect.stringContaining('c.pdf'),
      ]);
      const botonesPorFila = filas.map((li) =>
        Array.from(li.querySelectorAll('button')).map((b) => b.textContent),
      );
      // El fallido NO tiene VER (solo REINTENTAR + ELIMINAR); los vivos sí.
      expect(botonesPorFila[1]).toEqual(expect.arrayContaining(['REINTENTAR', 'ELIMINAR']));
      expect(botonesPorFila[1]).not.toContain('VER');
      expect(botonesPorFila[0]).toContain('VER');
      const reintentar = filas[1].querySelector('button:disabled');
      expect(reintentar).toBeNull();
    } finally {
      await t.unmount();
    }
  });

  it('REINTENTAR deshabilitado mientras ese id está en vuelo, y dispara onReintentar(id)', async () => {
    const t = await montar({
      planos: [vivo(1, 'a.pdf')],
      fallidos: [fallido(2, 'b.pdf', 'descarga')],
      cargando: [2],
    });
    try {
      const fila = t.container.querySelectorAll('li')[1];
      const reintentar = fila.querySelector('button:disabled');
      expect(reintentar?.textContent).toBe('REINTENTAR');
      expect(fila.textContent).toContain('Cargando…');
    } finally {
      await t.unmount();
    }

    const t2 = await montar({
      planos: [vivo(1, 'a.pdf')],
      fallidos: [fallido(2, 'b.pdf', 'descarga')],
      cargando: [],
    });
    try {
      const fila = t2.container.querySelectorAll('li')[1];
      const reintentar = Array.from(fila.querySelectorAll('button')).find(
        (b) => b.textContent === 'REINTENTAR',
      )!;
      reintentar.click();
      await t2.flush();
      expect(t2.onReintentar).toHaveBeenCalledWith(2);
    } finally {
      await t2.unmount();
    }
  });

  it('el motivo distingue descarga de guardado en el texto visible', async () => {
    const t = await montar({
      planos: [],
      fallidos: [fallido(1, 'x.pdf', 'guardado')],
    });
    try {
      const fila = t.container.querySelector('li')!;
      expect(fila.textContent).toContain('No se pudo guardar');
      const btn = Array.from(fila.querySelectorAll('button')).find(
        (b) => b.textContent === 'REINTENTAR',
      )!;
      expect(btn.getAttribute('title')).toContain('no se pudo guardar');
    } finally {
      await t.unmount();
    }

    const t2 = await montar({
      planos: [],
      fallidos: [fallido(1, 'x.pdf', 'descarga')],
    });
    try {
      const fila = t2.container.querySelector('li')!;
      expect(fila.textContent).toContain('No se pudo descargar');
      const btn = Array.from(fila.querySelectorAll('button')).find(
        (b) => b.textContent === 'REINTENTAR',
      )!;
      expect(btn.getAttribute('title')).toContain('no se pudo descargar');
    } finally {
      await t2.unmount();
    }
  });

  it('sin planos ni fallidos conserva el estado vacío', async () => {
    const t = await montar({ planos: [], fallidos: [] });
    try {
      expect(t.container.textContent).toContain('Aún no hay planos cargados');
    } finally {
      await t.unmount();
    }
  });
});
