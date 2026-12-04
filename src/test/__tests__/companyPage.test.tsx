// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CompanyPage from '../../pages/CompanyPage.tsx';
import type { EquipoSuscripcion } from '../../lib/subscriptions/companyService.ts';

const { rpc, hook } = vi.hoisted(() => ({
  rpc: vi.fn(),
  hook: {
    rows: [
      {
        id: 12,
        modulo: 'flow',
        estado: 'activa',
        fecha_fin: '2099-01-01T00:00:00Z',
        puestos: 3,
        user_id: 'owner',
      },
    ],
    loading: false,
    errorFilas: false,
    reintentar: vi.fn(),
  },
}));

vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }));
vi.mock('../../lib/subscriptions/catalog.ts', () => ({
  SUSCRIPCIONES_ACTIVAS: true,
  CATALOGO: [{ id: 'flow', nombre: 'Civil Flow' }],
}));
vi.mock('../../context/AuthContext.tsx', () => ({
  useAuth: () => ({ user: { id: 'owner', email: 'owner@example.com' } }),
}));
vi.mock('../../hooks/useSubscriptions.ts', () => ({ useSuscripciones: () => hook }));

const fechaFin = '2099-01-01T00:00:00Z';
const equipo: EquipoSuscripcion = {
  cupo: 3,
  fecha_fin: fechaFin,
  fin_ampliacion: null,
  miembros: [],
};

function abrirEquipo() {
  render(
    <MemoryRouter>
      <CompanyPage />
    </MemoryRouter>,
  );
  return userEvent.setup();
}

beforeEach(() => {
  rpc.mockReset();
  hook.rows[0].puestos = 3;
  hook.errorFilas = false;
  hook.reintentar.mockReset();
});

afterEach(cleanup);

describe('gestión de puestos de la empresa', () => {
  it('distingue la lectura fallida de un equipo vacío y permite recuperar la lista', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'red' } });
    rpc.mockResolvedValueOnce({ data: equipo, error: null });
    const usuario = abrirEquipo();
    expect((await screen.findByRole('alert')).textContent).toContain('No pudimos cargar el equipo');
    expect(screen.queryByText('Aún no hay miembros asignados.')).toBeNull();
    await usuario.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Aún no hay miembros asignados.')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('explica el alcance y asigna solo lectura por defecto con el titular contado', async () => {
    rpc.mockResolvedValue({ data: equipo, error: null });
    const usuario = abrirEquipo();
    expect(
      await screen.findByText(/todos tus proyectos de Civil Flow, incluidos los nuevos/),
    ).toBeTruthy();
    expect(screen.getByText(/1 de 3 puestos en uso · 2 libres/)).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'Solo lectura' }) as HTMLInputElement).checked).toBe(
      true,
    );
    await usuario.type(
      screen.getByRole('textbox', { name: 'Correo del miembro' }),
      'ana@example.com',
    );
    await usuario.click(screen.getByRole('button', { name: 'Asignar puesto' }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('asignar_puesto', {
        p_suscripcion_id: 12,
        p_email: 'ana@example.com',
        p_puede_editar: false,
      }),
    );
    expect(await screen.findByText('Puesto asignado con rol solo lectura.')).toBeTruthy();
  });

  it('concede edición cuando se elige y avisa si el servidor no cambió el rol', async () => {
    const miembro = {
      user_id: 'member',
      email: 'ana@example.com',
      puede_editar: true,
      asignado_en: '2026-12-03T18:00:00Z',
      tiene_asiento: true,
    };
    rpc
      .mockResolvedValueOnce({ data: equipo, error: null })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: { ...equipo, miembros: [miembro] }, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'no_autorizado' } });
    const usuario = abrirEquipo();
    await usuario.type(
      await screen.findByRole('textbox', { name: 'Correo del miembro' }),
      miembro.email,
    );
    await usuario.click(screen.getByRole('radio', { name: 'Editor' }));
    await usuario.click(screen.getByRole('button', { name: 'Asignar puesto' }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('asignar_puesto', {
        p_suscripcion_id: 12,
        p_email: miembro.email,
        p_puede_editar: true,
      }),
    );
    const rol = (await screen.findByRole('checkbox', {
      name: /puede editar/i,
    })) as HTMLInputElement;
    expect(rol.checked).toBe(true);
    await usuario.click(rol);
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Solo el titular puede administrar este equipo',
    );
    expect(rol.checked).toBe(true);
  });

  it('mantiene visible el equipo en un plan de un puesto y muestra cuándo quedó fuera el excedente', async () => {
    hook.rows[0].puestos = 1;
    rpc.mockResolvedValue({
      data: {
        ...equipo,
        cupo: 1,
        excedentes_desde: '2026-12-03T18:00:00Z',
        miembros: [
          {
            user_id: 'member',
            email: 'ana@example.com',
            puede_editar: true,
            asignado_en: '2026-12-01T18:00:00Z',
            tiene_asiento: false,
          },
        ],
      },
      error: null,
    });
    abrirEquipo();
    expect(await screen.findByText('Sin acceso por cupo')).toBeTruthy();
    expect(screen.getByText(/quedó sin acceso por cupo desde el 3\/12\/2026/)).toBeTruthy();
    const ampliar = screen.getByRole('link', { name: 'Ampliar puestos' });
    expect(ampliar.getAttribute('href')).toBe('/pricing?modulo=flow&tipo=ampliacion');
  });
});
