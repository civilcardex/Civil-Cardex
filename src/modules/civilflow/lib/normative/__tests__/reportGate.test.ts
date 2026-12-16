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

  it('criterios y referencias se informan sin bloquear: no son requisitos pendientes', () => {
    const checks = checksDelProyecto('CL', ['ll', 'rci']);
    const gate = gateNormativo(checks);
    expect(gate.criterios).toContain('CL-LL-INTENSIDAD');
    expect(gate.pendientes).toHaveLength(0);
    expect(gate.incumplimientos).toHaveLength(0);
    expect(gate.ok).toBe(true);
    // Se informa que el resultado descansa en supuestos documentados, no se calla.
    expect(gate.label).toBe('✓ Listo · con criterios y referencias documentados');
  });

  it('con datos reales de los tres requisitos de agua fría peruana abre la memoria', () => {
    const checks = checksDelProyecto('PE', ['af'], {
      'PE-AF-VMAX': [{ valor: 1.8, dn: 0.5, tramo: 'RAF1' }],
      'PE-AF-PRED': [{ valor: 20 }],
      'PE-AF-PAPARATO': [{ valor: 5, tramo: 'RAF1' }],
    });
    const gate = gateNormativo(checks);
    expect(gate.ok).toBe(true);
    expect(gate.label).toBe('✓ Listo para descargar');
    expect(checks.every((c) => c.estado === 'CUMPLE')).toBe(true);
  });

  it('un tramo que supera la velocidad deja identificada la fila', () => {
    const checks = checksDelProyecto('PE', ['af'], {
      'PE-AF-VMAX': [{ valor: 2.2, dn: 0.5, tramo: 'RAF1' }],
      'PE-AF-PRED': [{ valor: 20 }],
      'PE-AF-PAPARATO': [{ valor: 5, tramo: 'RAF1' }],
    });
    expect(gateNormativo(checks).ok).toBe(false);
    expect(gateNormativo(checks).incumplimientos).toContain('PE-AF-VMAX:RAF1');
  });

  it('una red sin regla local informa la falta de cobertura sin fingir cumplimiento', () => {
    const gate = gateNormativo(checksDelProyecto('EC', ['ll']));
    expect(gate.sinCobertura).toContain('EC-LL-SIN-COBERTURA');
    expect(gate.label).toContain('sin cobertura');
  });

  it('una lista vacía no demuestra requisitos resueltos', () => {
    expect(gateNormativo([]).ok).toBe(false);
  });

  it('la revisión manual se resuelve con referencia o con no aplicación documentada', () => {
    const pendiente = checksDelProyecto('EC', ['rci'], {
      'EC-RCI-VISTO': [{ aplica: true }],
    });
    expect(pendiente.find((c) => c.reglaId === 'EC-RCI-VISTO')?.estado).toBe('REVISION');
    const documentado = checksDelProyecto('EC', ['rci'], {
      'EC-RCI-VISTO': [{ aplica: false, referencia: 'Proyecto fuera de Quito' }],
    });
    expect(documentado.find((c) => c.reglaId === 'EC-RCI-VISTO')?.estado).toBe('NO APLICA');
  });
});
