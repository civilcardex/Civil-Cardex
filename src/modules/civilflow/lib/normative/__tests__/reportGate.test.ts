import { describe, expect, it } from 'vitest';
import { checksDelProyecto, gateNormativo } from '../reportGate.ts';

describe('puerta normativa del informe', () => {
  it('un país pendiente bloquea y conserva el dato original', () => {
    const checks = checksDelProyecto('México', ['af']);
    expect(checks).toHaveLength(1);
    expect(checks[0].estado).toBe('PENDIENTE');
    expect(checks[0].faltan.join(' ')).toContain('México');
    expect(gateNormativo(checks).ok).toBe(false);
    expect(gateNormativo(checks).label).toContain('pendientes');
  });

  it('solo la cita no habilita la memoria: las reglas locales sin datos quedan pendientes', () => {
    const checks = checksDelProyecto('PE', ['af', 'san']);
    expect(checks.length).toBeGreaterThan(0);
    expect(checks.every((c) => c.estado === 'PENDIENTE' || c.estado === 'REVISION')).toBe(true);
    expect(gateNormativo(checks).ok).toBe(false);
  });

  it('una red inactiva no aporta requisitos', () => {
    expect(checksDelProyecto('BO', ['gas']).some((c) => c.reglaId === 'BO-SAN-PEND')).toBe(false);
  });

  it('referencia internacional y supuestos no cierran el gate', () => {
    const checks = checksDelProyecto('CL', ['ll', 'rci']);
    const gate = gateNormativo(checks);
    expect(
      gate.referenciales.length + gate.pendientes.length + gate.criterios.length,
    ).toBeGreaterThan(0);
    expect(gate.ok).toBe(false);
    expect(gate.label).not.toBe('✓ Listo para descargar');
  });

  it('con todos los aplicables resueltos el gate se abre', () => {
    const gate = gateNormativo([]);
    expect(gate.ok).toBe(true);
    expect(gate.label).toBe('✓ Listo para descargar');
  });
});
