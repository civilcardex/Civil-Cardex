// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApuCell } from '../ApuCell.tsx';
import type { PresupuestoItem } from '../../types.ts';

const APUS = [
  { id: 'a1', codigo: 'A-1', nombre: 'Excavación' },
  { id: 'a2', codigo: 'A-2', nombre: 'Concreto' },
];

const fila = (id: string, apu_id = ''): PresupuestoItem =>
  ({ id, descripcion: `Ítem ${id}`, apu_id, alerta_sin_apu: !apu_id }) as PresupuestoItem;

interface HarnessProps {
  items: PresupuestoItem[];
  /** Simula que la fila salió de la página (paginación): al cerrar el selector, la fila entera DESMONTA. */
  filaVolatil?: boolean;
}

/** Padre mínimo que replica el consumo REAL de ItemsPanel: un solo `apuActivo` (id) en estado,
 *  callbacks que ACTUALIZAN estado (no vi.fn()) — así el DOM resultante permite asertar foco. */
function Harness({ items, filaVolatil = false }: HarnessProps) {
  const [apuActivo, setApuActivo] = useState<string | null>(null);
  const [yaCerro, setYaCerro] = useState(false);
  const [asignados, setAsignados] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((it) => [it.id, it.apu_id ?? ''])),
  );
  const activoEnPagina = items.some((it) => it.id === apuActivo) ? apuActivo : null;
  // Tras el primer cierre, la "página nueva" ya no contiene la fila: solo sobrevive la activa.
  const visibles = filaVolatil && yaCerro ? items.filter((it) => it.id === apuActivo) : items;
  return (
    <div>
      {visibles.map((it) => (
        <div key={it.id}>
          <ApuCell
            item={{ ...it, apu_id: asignados[it.id] ?? '' }}
            apus={APUS}
            activo={activoEnPagina === it.id}
            onActivar={() => setApuActivo(it.id)}
            onCerrar={() => {
              setYaCerro(true);
              setApuActivo((actual) => (actual === it.id ? null : actual));
            }}
            onCambiar={(apuId) => setAsignados((prev) => ({ ...prev, [it.id]: apuId }))}
          />
        </div>
      ))}
      <button type="button" aria-label="Control siguiente">
        Control siguiente
      </button>
    </div>
  );
}

describe('ApuCell: un selector solo en la fila activa', () => {
  it('en reposo NO monta el selector y muestra el APU asignado', () => {
    render(<Harness items={[fila('i1', 'a2')]} />);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('button', { name: 'APU de Ítem i1' }).textContent).toContain('A-2');
  });

  it('sin APU muestra el estado vacío', () => {
    render(<Harness items={[fila('i1')]} />);
    expect(screen.getByRole('button', { name: 'APU de Ítem i1' }).textContent).toContain('sin APU');
  });

  it('Enter sobre el botón monta UN combobox y lo enfoca', async () => {
    render(<Harness items={[fila('i1', 'a1')]} />);
    await userEvent.type(screen.getByRole('button', { name: 'APU de Ítem i1' }), '{Enter}');
    const select = screen.getByRole('combobox');
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(select).toBe(document.activeElement);
  });

  it('con varias filas hay UN solo combobox activo (las demás siguen en reposo)', async () => {
    render(<Harness items={[fila('i1', 'a1'), fila('i2'), fila('i3', 'a2')]} />);
    await userEvent.click(screen.getByRole('button', { name: 'APU de Ítem i2' }));
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'APU de Ítem i1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'APU de Ítem i3' })).toBeTruthy();
  });

  it('Escape desmonta el selector SIN cambiar el valor y devuelve el foco al botón de la fila', async () => {
    render(<Harness items={[fila('i1', 'a1')]} />);
    await userEvent.click(screen.getByRole('button', { name: 'APU de Ítem i1' }));
    expect(screen.getByRole('combobox')).toBe(document.activeElement);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('combobox')).toBeNull();
    const boton = screen.getByRole('button', { name: 'APU de Ítem i1' });
    expect(boton).toBe(document.activeElement);
    // El valor quedó intacto (estado del harness sin cambio): sigue mostrando A-1.
    expect(boton.textContent).toContain('A-1');
  });

  it('Escape NO enfoca nada si la fila desmontó al cerrar (salió de la página)', async () => {
    render(<Harness items={[fila('i1', 'a1')]} filaVolatil />);
    await userEvent.click(screen.getByRole('button', { name: 'APU de Ítem i1' }));
    expect(screen.getByRole('combobox')).toBe(document.activeElement);
    await userEvent.keyboard('{Escape}');
    // La fila entera desapareció: sin excepción y sin botón fantasma que recibir el foco.
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'APU de Ítem i1' })).toBeNull();
    // jsdom: al desmontarse el elemento enfocado, activeElement vuelve al body.
    expect(document.activeElement).toBe(document.body);
  });

  it('Tab desde el selector cierra y avanza al control siguiente SIN robar el foco hacia el botón', async () => {
    render(<Harness items={[fila('i1', 'a1')]} />);
    await userEvent.click(screen.getByRole('button', { name: 'APU de Ítem i1' }));
    expect(screen.getByRole('combobox')).toBe(document.activeElement);
    await userEvent.tab();
    expect(screen.queryByRole('combobox')).toBeNull();
    const botonFila = screen.getByRole('button', { name: 'APU de Ítem i1' });
    expect(document.activeElement).not.toBe(botonFila);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Control siguiente' }));
  });

  it('confirmar por selectOptions asigna el APU, cierra y NO roba el foco hacia el botón', async () => {
    render(<Harness items={[fila('i1')]} />);
    await userEvent.click(screen.getByRole('button', { name: 'APU de Ítem i1' }));
    await userEvent.selectOptions(screen.getByRole('combobox'), 'a2');
    expect(screen.queryByRole('combobox')).toBeNull();
    const boton = screen.getByRole('button', { name: 'APU de Ítem i1' });
    expect(boton.textContent).toContain('A-2');
    // jsdom: al desmontarse el select enfocado, activeElement cae al body — el foco NO fue
    // robado de vuelta al botón de la fila (eso solo pasa con Escape).
    expect(document.activeElement).not.toBe(boton);
    expect(document.activeElement).toBe(document.body);
  });
});
