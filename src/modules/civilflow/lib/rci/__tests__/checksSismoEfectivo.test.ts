/**
 * Verificación sísmica con defecto de país: `local.reqSismo` vacío NO es «sin definir» —
 * manda el perfil (Colombia → Sí exige norma/parámetro/zona; Bolivia → No requerido).
 * Ej: CO con reqSismo '' y sin datos sísmicos → PENDIENTE, no CUMPLE «No requerido».
 */
import { describe, expect, it, vi } from 'vitest';
import { verificarSismo } from '../checks/seismic.ts';
import type { ChecksCtx } from '../checks/helpers.ts';
import type { RciState } from '../types.ts';

function correrSismo(metaPais: string, reqSismo: string) {
  const add = vi.fn();
  const st = {
    meta: { pais: metaPais },
    local: { reqSismo, normSis: '', parSismo: '', zonaSis: '' },
  } as unknown as RciState;
  verificarSismo({ st, add } as unknown as ChecksCtx);
  return add.mock.calls[0] as [string, string, string];
}

describe('verificarSismo con defecto de país', () => {
  it('Colombia con reqSismo vacío: el defecto (Sí) exige los datos → PENDIENTE', () => {
    const [titulo, estado, detalle] = correrSismo('Colombia', '');
    expect(titulo).toBe('Arriostramiento antisísmico');
    expect(estado).toBe('PENDIENTE');
    expect(detalle).toContain('Falta');
  });

  it('Colombia con reqSismo «No» digitado: manda lo digitado → CUMPLE no requerido', () => {
    const [, estado, detalle] = correrSismo('Colombia', 'No');
    expect(estado).toBe('CUMPLE');
    expect(detalle).toBe('No requerido');
  });

  it('Bolivia con reqSismo vacío: el defecto es No → CUMPLE no requerido', () => {
    const [, estado, detalle] = correrSismo('Bolivia', '');
    expect(estado).toBe('CUMPLE');
    expect(detalle).toBe('No requerido');
  });
});
