import { describe, it, expect, beforeEach } from 'vitest';

/**
 * La lectura del doc de un plano estaba copiada en 6 sitios (tabla de bajantes, canales de
 * lluvias, bajantes de lluvia, contexto de lluvias, filas de bajante-vent y filas de
 * acometida). Esta es la fuente \u00fanica.
 */
const mockStorage: Record<string, string> = {};

beforeEach(() => {
  Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
  const g = globalThis as Record<string, unknown>;
  g.localStorage = {
    getItem: (k: string) => mockStorage[k] ?? null,
    setItem: (k: string, v: string) => {
      mockStorage[k] = v;
    },
    removeItem: (k: string) => {
      delete mockStorage[k];
    },
    get length() {
      return Object.keys(mockStorage).length;
    },
    key: (i: number) => Object.keys(mockStorage)[i] ?? null,
  };
});

describe('leerDocDePlan', () => {
  it('devuelve null si el plano no est\u00e1 guardado', async () => {
    const { leerDocDePlan } = await import('../readPlanDrawing.ts');
    expect(leerDocDePlan('99')).toBeNull();
  });

  it('parsea el doc guardado (string JSON) y devuelve el objeto', async () => {
    const { leerDocDePlan } = await import('../readPlanDrawing.ts');
    mockStorage['civilflow_trazos_1'] = JSON.stringify({ ramales: [{ id: 'RS1' }] });
    const doc = leerDocDePlan<{ ramales: Array<{ id: string }> }>('1');
    expect(doc?.ramales[0].id).toBe('RS1');
  });

  it('devuelve null si el JSON est\u00e1 roto (no lanza)', async () => {
    const { leerDocDePlan } = await import('../readPlanDrawing.ts');
    mockStorage['civilflow_trazos_2'] = '{roto';
    expect(leerDocDePlan('2')).toBeNull();
  });

  it('overlay en memoria: gana el doc más nuevo aunque el espejo local sea viejo/roto', async () => {
    const { leerDocDePlan, registrarDocEnMemoria } = await import('../readPlanDrawing.ts');
    mockStorage['civilflow_trazos_7'] = JSON.stringify({ ts: 100, ramales: [{ id: 'VIEJO' }] });
    registrarDocEnMemoria('7', { ts: 200, ramales: [{ id: 'NUEVO' }] });
    expect(leerDocDePlan<{ ramales: Array<{ id: string }> }>('7')?.ramales[0].id).toBe('NUEVO');
    /* Y si el registrado es MÁS VIEJO que el espejo, manda el espejo. */
    registrarDocEnMemoria('7', { ts: 50, ramales: [{ id: 'OTRO' }] });
    expect(leerDocDePlan<{ ramales: Array<{ id: string }> }>('7')?.ramales[0].id).toBe('VIEJO');
    /* Sin espejo en absoluto, el registrado se devuelve igual. */
    registrarDocEnMemoria('8', { ts: 10, ramales: [{ id: 'SOLO-MEM' }] });
    expect(leerDocDePlan<{ ramales: Array<{ id: string }> }>('8')?.ramales[0].id).toBe('SOLO-MEM');
  });

  it('retirar el doc local sin invalidar dejaba la copia en memoria; invalidarDocDePlan la olvida', async () => {
    const { leerDocDePlan, registrarDocEnMemoria, invalidarDocDePlan } =
      await import('../readPlanDrawing.ts');
    registrarDocEnMemoria('31', { ts: 10, ramales: [{ id: 'SOLO-MEM' }] });
    expect(leerDocDePlan('31')).not.toBeNull();
    invalidarDocDePlan('31');
    expect(leerDocDePlan('31')).toBeNull();
  });

  it('editar el diámetro conserva los trazos ausentes del espejo local', async () => {
    const { prepararEdicionRamales, registrarDocEnMemoria } = await import('../readPlanDrawing.ts');
    const primero = { id: 'R1', net: 'rci', tipo: 'ramal', diametro: '2' };
    const segundo = { ...primero, id: 'R2' };
    mockStorage['civilflow_trazos_21'] = JSON.stringify({ ts: 100, ramales: [primero] });
    registrarDocEnMemoria('21', { ts: 200, ramales: [primero, segundo] });
    const resultado = prepararEdicionRamales('21', (ramal) =>
      ramal.id === 'R1' ? { ...ramal, diametro: '3' } : ramal,
    );
    expect(resultado?.ramales).toEqual([{ ...primero, diametro: '3' }, segundo]);
    expect(primero.diametro).toBe('2');
  });
});
