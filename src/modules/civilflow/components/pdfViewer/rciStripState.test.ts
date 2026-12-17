import { resetStorage as resetLocalStorage } from '../../../../test/browserFixture.ts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ejemploVerificacion } from '../../lib/rci/example.ts';
import { RCI_ESTADO_VIVO_KEY } from '../../constants/storage-keys.ts';
import {
  loadFromStorage,
  saveToStorage,
  setActiveProyectoId,
} from '../../services/storageService.ts';
import type { RciState } from '../../lib/rci/types.ts';
import {
  escribirSl,
  faltaGabineteDibujado,
  fusionarEspejoRci,
  leerEstadoRci,
  rangoSl,
} from './rciStripState.ts';

/* Mock del respaldo BD: la cadena projectDataService→supabase exige env al importar y aquí
 * solo interesa afirmar que el fire-and-forget salió (con qué proyecto y qué estado). */
vi.mock('../../services/projectDataService.ts', () => ({
  saveRciDatos: vi.fn(async () => true),
}));
import { saveRciDatos } from '../../services/projectDataService.ts';

const UUID = '11111111-1111-4111-8111-111111111111';

/** localStorage crudo con un Map (entorno node): misma técnica que closeValidation.test. */
function resetStorage() {
  resetLocalStorage();
  /* emitRciVivoSaved (y los listeners) pasan por window: stub mínimo de despacho. */
  (globalThis as unknown as { window: unknown }).window = {
    dispatchEvent: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
}

const filaDe = (est: RciState, nombre: string) => est.pisos.rows.find((r) => r.nombre === nombre);

/** Espejo con 2 pisos que comparten el «Nivel tipo» OFICINAS: P3 es el ★ (tipoRep, la BASE
 *  de la tipología) y P2 el heredero. La red vive bajo el planId 'PA' (esRci solo ahí). */
const semillaTipo = (): RciState => {
  const est = ejemploVerificacion();
  const rows = [est.pisos.rows[0], est.pisos.rows[1]].map((r, j) => ({
    ...r,
    planId: j === 0 ? 'PA' : 'PB',
    pisoTipo: 'OFICINAS',
  }));
  return {
    ...est,
    redes: { PA: est.redes['A'] },
    pisos: { ...est.pisos, rows, tipoRep: { OFICINAS: 'P3' } },
  };
};

/** Misma semilla pero SIN «Nivel tipo»: los pisos caen en un grupo automático por criterios. */
const semillaAuto = (): RciState => {
  const est = semillaTipo();
  return {
    ...est,
    pisos: {
      ...est.pisos,
      rows: est.pisos.rows.map((r) => ({ ...r, pisoTipo: '' })),
      tipoRep: {},
    },
  };
};

const sembrar = (est: RciState): void => {
  saveToStorage(RCI_ESTADO_VIVO_KEY, est, { sinDiario: true });
};

describe('rciStripState', () => {
  beforeEach(() => {
    resetStorage();
    setActiveProyectoId(UUID);
    vi.mocked(saveRciDatos).mockClear();
  });

  it('escribir S en el piso HEREDERO actualiza la BASE (★) y propaga al heredero', async () => {
    sembrar(semillaTipo());
    const res = await escribirSl('PB', 'S', '3,5');
    expect(res.ok).toBe(true);
    expect(res.ok && res.valor).toBe(3.5);
    expect(res.ok && res.nombreTipologia).toContain('OFICINAS');
    const est = loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null);
    expect(filaDe(est as RciState, 'P3')?.S).toBe(3.5); // BASE
    expect(filaDe(est as RciState, 'P2')?.S).toBe(3.5); // HEREDERO
    /* L intacto y espejo guardado con ts del proyecto activo (fire-and-forget a la BD). */
    expect(filaDe(est as RciState, 'P3')?.L).toBe(3.53);
    expect(saveRciDatos).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saveRciDatos).mock.calls[0]?.[0]).toBe(UUID);
  });

  it('leerEstadoRci resuelve fila, tipología base, globales y esRci', () => {
    sembrar(semillaTipo());
    const lec = leerEstadoRci('PB');
    expect(lec).not.toBeNull();
    expect(lec?.fila.nombre).toBe('P2');
    expect(lec?.tipologia?.tipo).toBe('OFICINAS');
    expect(lec?.tipologia?.base).toBe(estIdxDe(lec, 'P3'));
    expect(lec?.nombreTipologia).toContain('OFICINAS');
    /* esRci ya NO exige red extraída: tener FILA en el espejo basta (ped. 2026-12-04 —
     * una fila vieja o sin red no debe esconder la franja). Solo un planId ajeno da null. */
    expect(lec?.esRci).toBe(true);
    expect(leerEstadoRci('PA')?.esRci).toBe(true);
    expect(lec?.globalS).toBe('4.3');
    expect(lec?.globalL).toBe('3.53');
    expect(leerEstadoRci('NOEXISTE')).toBeNull();
    expect(leerEstadoRci('')).toBeNull();
  });

  it('rechaza valores fuera de rango o no numéricos sin escribir nada', async () => {
    sembrar(semillaTipo());
    const antes = loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null);
    expect((await escribirSl('PB', 'S', '6')).ok).toBe(false); // riesgo leve: S máx 4,6
    expect((await escribirSl('PB', 'L', '5')).ok).toBe(false); // riesgo leve: L máx 4,6 (sin mínimo)
    expect((await escribirSl('PB', 'S', 'abc')).ok).toBe(false);
    const despues = loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null);
    expect(despues).toEqual(antes);
    expect(saveRciDatos).not.toHaveBeenCalled();
  });

  it('sin tipología (riesgo «Sin rociadores») no escribe y devuelve motivo', async () => {
    const est = semillaTipo();
    const heredero = est.pisos.rows.find((r) => r.nombre === 'P2');
    if (heredero) heredero.riesgo = 'Sin rociadores';
    sembrar(est);
    const res = await escribirSl('PB', 'S', '3');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.motivo).toContain('tipología');
    const despues = loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null);
    expect(filaDe(despues as RciState, 'P3')?.S).toBe(4.3);
    expect(saveRciDatos).not.toHaveBeenCalled();
  });

  it('en grupo automático (sin «Nivel tipo») actualiza también las celdas de los miembros', async () => {
    sembrar(semillaAuto());
    const res = await escribirSl('PB', 'L', '2,5');
    expect(res.ok).toBe(true);
    const est = loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null);
    expect(filaDe(est as RciState, 'P3')?.L).toBe(2.5); // BASE del grupo automático
    expect(filaDe(est as RciState, 'P2')?.L).toBe(2.5); // MIEMBRO
    expect(filaDe(est as RciState, 'P2')?.S).toBe(4.3); // S sin tocar
  });

  it('H-6: si el servidor rechaza, ok:false (el input conserva el borrador) aunque el espejo local sí trae la edición', async () => {
    sembrar(semillaTipo());
    vi.mocked(saveRciDatos).mockResolvedValueOnce(false);
    const res = await escribirSl('PB', 'S', '3,5');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.motivo).toMatch(/servidor/i);
    const est = loadFromStorage<RciState | null>(RCI_ESTADO_VIVO_KEY, null);
    expect(filaDe(est as RciState, 'P3')?.S).toBe(3.5);
  });

  it('H-5: dos guardados encolados del mismo proyecto corren en SERIE (el viejo no pisa al nuevo)', async () => {
    sembrar(semillaTipo());
    const orden: string[] = [];
    const compuerta: { liberar: (() => void) | null } = { liberar: null };
    vi.mocked(saveRciDatos).mockImplementation(async (_p: unknown, est: unknown) => {
      const s = String((est as RciState).pisos.rows[0]?.S);
      orden.push(`ini:${s}`);
      if (orden.length === 1)
        await new Promise<void>((r) => {
          compuerta.liberar = r;
        });
      orden.push(`fin:${s}`);
      return true;
    });
    const p1 = escribirSl('PB', 'S', '3,5');
    const p2 = escribirSl('PB', 'S', '2,5');
    /* Un tick de macrotarea: la cola encadena varios microticks antes del 1er RPC. */
    await new Promise((r) => setTimeout(r, 0));
    expect(orden).toEqual(['ini:3.5']); // el segundo aún NO arrancó: serial
    compuerta.liberar?.();
    await Promise.all([p1, p2]);
    expect(orden).toEqual(['ini:3.5', 'fin:3.5', 'ini:2.5', 'fin:2.5']);
  });

  it('faltaGabineteDibujado: aviso solo con salida definida y sin GAB en el plano', () => {
    expect(faltaGabineteDibujado({ salida: '2½"' }, false)).toBe(true);
    expect(faltaGabineteDibujado({ salida: '2½"' }, true)).toBe(false);
    expect(faltaGabineteDibujado({ salida: 'Ninguna' }, false)).toBe(false);
    expect(faltaGabineteDibujado({ salida: '' }, false)).toBe(false);
    expect(faltaGabineteDibujado({}, false)).toBe(false);
  });

  it('rangoSl replica los límites de HZ con fallback a riesgo leve', () => {
    expect(rangoSl('S', 'Riesgo leve')).toEqual({ min: 1.8, max: 4.6 });
    expect(rangoSl('L', 'Riesgo leve')).toEqual({ max: 4.6 });
    expect(rangoSl('S', 'riesgo-inexistente').max).toBe(4.6);
  });
});

/** Índice de la fila por nombre dentro de la lectura (para comparar con tipologia.base). */
function estIdxDe(lec: ReturnType<typeof leerEstadoRci>, nombre: string): number {
  return lec ? lec.est.pisos.rows.findIndex((r) => r.nombre === nombre) : -1;
}

describe('fusionarEspejoRci', () => {
  it('conserva las filas del proyecto abierto y solo añade las que falten de BD', () => {
    const base = ejemploVerificacion();
    const fila = (planId: string, S: number) => ({
      ...base.pisos.rows[0],
      planId,
      planta: planId,
      S,
    });
    // El espejo tiene una edición local SIN guardar ('2', S 9) y basura de otro proyecto ('99').
    const actual = { ...base, pisos: { ...base.pisos, rows: [fila('2', 9), fila('99', 1)] } };
    const bd = { ...base, pisos: { ...base.pisos, rows: [fila('2', 4), fila('3', 5)] } };
    const f = fusionarEspejoRci(actual, bd, new Set(['2', '3']));
    expect(f.pisos.rows.map((r) => (r as { planId?: string }).planId)).toEqual(['2', '3']);
    expect(f.pisos.rows[0].S).toBe(9); // la edición local manda
    expect(f.pisos.rows[1].S).toBe(5); // el piso que faltaba entra de BD
  });
});
