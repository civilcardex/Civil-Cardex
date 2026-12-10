/** Tests de fuentesRci: la acumulación de EV_TRAZOS_SAVED agrupados entre renders y la
 *  selección/poda del índice de fuentes RCI (Red Contra Incendio). Caracterizan el arreglo del
 *  hallazgo H-03: la marca escalar anterior perdía eventos del mismo grupo y con detalle null
 *  reutilizaba TODAS las entradas estables. `leerDoc` es mock — nada de storage real. */
import { describe, expect, it } from 'vitest';
import {
  consumir,
  nuevoAcumulador,
  registrarEvento,
  seleccionarFuentes,
  type EntradaFuenteRci,
  type PlanoRciEntrada,
} from '../fuentesRci.ts';
import { extraerGris } from '../extract.ts';
import type { PisoRciFuente } from '../extract.ts';
import type { TrazosSavedDetail } from '../../fixtureEvents.ts';
import type { Piso } from '../../../lib/shared/projectTypes.ts';
import type { DrawingData } from '../../drawingSyncTypes.ts';

const PROY = 'p1';

/** Plano confirmado de fábrica (estructural con PlanItem). */
function plano(id: number, overrides: Partial<PlanoRciEntrada> = {}): PlanoRciEntrada {
  return { id, name: `Plano ${id}`, nivel: 1, status: 'confirmed', ...overrides };
}

/** Piso del proyecto asociado al nivel 1 por defecto (npt (Nivel de Piso Topografico) en m). */
function piso(n: number, npt = 0): Piso {
  return { id: `piso-${n}`, n, npt, ok: true, tipo: 'Tienda', h: '3.0' };
}

/** Mock de lectura del doc de trazos: cuenta lecturas por plano y entrega un doc NUEVO por
 *  llamada (así «misma referencia de fuente» prueba la reutilización real). */
function mockLectura() {
  const leidos: number[] = [];
  const leerDoc = (planId: number): DrawingData | null => {
    leidos.push(planId);
    return { ramales: [], updatedAt: leidos.length };
  };
  return { leerDoc, leidos };
}

/** Primera selección (render inicial): llena la caché y devuelve sus fuentes. */
function primar(
  cache: Map<string, EntradaFuenteRci>,
  planes: PlanoRciEntrada[],
  pisos: Piso[],
  leerDoc: (planId: number) => DrawingData | null,
): PisoRciFuente[] {
  return seleccionarFuentes(nuevoAcumulador(), planes, pisos, cache, leerDoc, PROY);
}

describe('registrarEvento (acumulación de eventos agrupados)', () => {
  it('dos eventos (A y B) ANTES de seleccionar → AMBOS planos se re-leen', () => {
    const A = plano(1);
    const B = plano(2);
    const pisos = [piso(1)];
    const cache = new Map<string, EntradaFuenteRci>();
    const m1 = mockLectura();
    primar(cache, [A, B], pisos, m1.leerDoc);
    expect(m1.leidos).toEqual([1, 2]);

    const acc = nuevoAcumulador();
    const ev = (planoId: number): TrazosSavedDetail => ({ proyectoId: PROY, planoId });
    expect(registrarEvento(acc, ev(1), PROY)).toBe(true);
    expect(registrarEvento(acc, ev(2), PROY)).toBe(true);
    const m2 = mockLectura();
    seleccionarFuentes(acc, [A, B], pisos, cache, m2.leerDoc, PROY);
    // El bug anterior: la marca escalar pisaba A con B y A quedaba con doc rancio.
    expect(m2.leidos).toEqual([1, 2]);
    consumir(acc);

    // Tras consumir (efecto post-render), la siguiente selección vuelve a reutilizar la
    // MISMA fuente si la versión del doc no cambió (se lee para comprobarlo, no se rehace).
    const m3 = mockLectura();
    const fuentes3 = seleccionarFuentes(acc, [A, B], pisos, cache, m3.leerDoc, PROY);
    expect(m3.leidos).toEqual([1, 2]);
    expect(fuentes3[0].doc?.updatedAt).toBe(1);
  });

  it('evento SIN identidad (detalle null) → invalida TODAS (prevalece sobre la lista)', () => {
    const A = plano(1);
    const B = plano(2);
    const pisos = [piso(1)];
    const cache = new Map<string, EntradaFuenteRci>();
    primar(cache, [A, B], pisos, mockLectura().leerDoc);

    const acc = nuevoAcumulador();
    registrarEvento(acc, null, PROY);
    expect(acc.invalidarTodas).toBe(true);
    const m2 = mockLectura();
    const fuentes = seleccionarFuentes(acc, [A, B], pisos, cache, m2.leerDoc, PROY);
    // El bug anterior: detalle null ponía la marca en null y NINGUNA fuente se re-leía.
    expect(m2.leidos).toEqual([1, 2]);
    expect(fuentes).toHaveLength(2);
    consumir(acc);
  });

  it('evento de OTRO proyecto → ignorado (no marca cambiados, no re-lee)', () => {
    const A = plano(1);
    const pisos = [piso(1)];
    const cache = new Map<string, EntradaFuenteRci>();
    primar(cache, [A], pisos, mockLectura().leerDoc);

    const acc = nuevoAcumulador();
    expect(registrarEvento(acc, { proyectoId: 'otro', planoId: 1 }, PROY)).toBe(false);
    expect(acc.cambiados.size).toBe(0);
    expect(acc.invalidarTodas).toBe(false);
    const m2 = mockLectura();
    seleccionarFuentes(acc, [A], pisos, cache, m2.leerDoc, PROY);
    expect(m2.leidos).toEqual([1]); // se lee para comprobar la versión; la fuente se reutiliza
  });
});

describe('seleccionarFuentes (reutilización, re-lectura y poda)', () => {
  it('sin eventos, firma y versión estables → reutiliza la misma referencia de fuente', () => {
    const A = plano(1);
    const B = plano(2);
    const pisos = [piso(1)];
    const cache = new Map<string, EntradaFuenteRci>();
    const m1 = mockLectura();
    const primera = primar(cache, [A, B], pisos, m1.leerDoc);

    const m2 = mockLectura();
    const segunda = seleccionarFuentes(nuevoAcumulador(), [A, B], pisos, cache, m2.leerDoc, PROY);
    expect(m2.leidos).toEqual([1, 2]); // se lee el doc para conocer su versión
    expect(segunda[0]).toBe(primera[0]);
    expect(segunda[1]).toBe(primera[1]);
  });

  it('versión del doc cambia SIN evento (guardado perdido) → re-lee ese plano y no reutiliza', () => {
    /* Orig. usuario: rociadores sembrados con la pestaña desmontada no llegaban a la tabla
     * (dibujados 0) porque la caché reutilizaba el doc anterior para siempre. */
    const A = plano(1);
    const B = plano(2);
    const pisos = [piso(1)];
    const cache = new Map<string, EntradaFuenteRci>();
    const versiones = new Map<number, number>([
      [1, 100],
      [2, 100],
    ]);
    const leerDoc = (planId: number): DrawingData => ({
      ramales: [],
      updatedAt: versiones.get(planId) ?? 0,
    });
    const primera = seleccionarFuentes(nuevoAcumulador(), [A, B], pisos, cache, leerDoc, PROY);
    versiones.set(1, 200);
    const segunda = seleccionarFuentes(nuevoAcumulador(), [A, B], pisos, cache, leerDoc, PROY);
    expect(segunda[0]).not.toBe(primera[0]);
    expect(segunda[0].doc?.updatedAt).toBe(200);
    expect(segunda[1]).toBe(primera[1]);
  });

  it('firma cambia (nivel del plano cambió) sin evento → re-lee SOLO ese plano', () => {
    const A = plano(1);
    const B = plano(2);
    const pisos = [piso(1)];
    const cache = new Map<string, EntradaFuenteRci>();
    const primera = primar(cache, [A, B], pisos, mockLectura().leerDoc);

    const A2 = plano(1, { nivel: 2 });
    const m2 = mockLectura();
    const fuentes = seleccionarFuentes(nuevoAcumulador(), [A2, B], pisos, cache, m2.leerDoc, PROY);
    expect(m2.leidos).toEqual([1, 2]); // se lee todo para la versión; solo A se rehace
    expect(fuentes[0].doc).not.toBe(primera[0].doc);
    expect(fuentes[1]).toBe(primera[1]);
  });

  it('plano borrado → su entrada se poda de la caché', () => {
    const A = plano(1);
    const B = plano(2);
    const pisos = [piso(1)];
    const cache = new Map<string, EntradaFuenteRci>();
    primar(cache, [A, B], pisos, mockLectura().leerDoc);
    expect([...cache.keys()].sort()).toEqual([`${PROY}|1`, `${PROY}|2`]);

    // B se borró (o se desconfirmó): la selección solo pasa A.
    seleccionarFuentes(nuevoAcumulador(), [A], pisos, cache, mockLectura().leerDoc, PROY);
    expect([...cache.keys()]).toEqual([`${PROY}|1`]);
  });

  it('poda por clave COMPLETA: cada selección deja SOLO las claves vivas del proyecto activo', () => {
    const pisos = [piso(1)];
    const cache = new Map<string, EntradaFuenteRci>();
    const m1 = mockLectura();
    // Dos proyectos con el MISMO id de plano: la poda por id-solo del código viejo conservaba
    // la entrada del proyecto anterior (bug H-03-3); por clave completa, al cambiar de
    // proyecto las claves del anterior salen del índice (nunca quedan rancias).
    seleccionarFuentes(nuevoAcumulador(), [plano(1)], pisos, cache, m1.leerDoc, PROY);
    expect([...cache.keys()]).toEqual([`${PROY}|1`]);
    seleccionarFuentes(nuevoAcumulador(), [plano(1)], pisos, cache, m1.leerDoc, 'p2');
    expect([...cache.keys()]).toEqual(['p2|1']);
    seleccionarFuentes(nuevoAcumulador(), [plano(1)], pisos, cache, m1.leerDoc, PROY);
    expect([...cache.keys()]).toEqual([`${PROY}|1`]);
  });

  it('plano NO confirmado no genera fuente ni clave en caché', () => {
    const cache = new Map<string, EntradaFuenteRci>();
    const m = mockLectura();
    const fuentes = seleccionarFuentes(
      nuevoAcumulador(),
      [plano(1), plano(2, { status: 'draft' })],
      [piso(1)],
      cache,
      m.leerDoc,
      PROY,
    );
    expect(m.leidos).toEqual([1]);
    expect(fuentes.map((f) => f.planId)).toEqual(['1']);
    expect([...cache.keys()]).toEqual([`${PROY}|1`]);
  });
});

describe('fuentes → extraerGris (equivalencia con las armadas a mano)', () => {
  /** Fixture mínimo: un ramal rci con un rociador + su montante. */
  function docMinimo(): DrawingData {
    return {
      ramales: [
        {
          id: 'r1',
          net: 'rci',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [10, 0],
          ],
          totalL: 10,
          accMed: { accMed0: 'rociador' },
        },
        { id: 'm1', net: 'rci', tipo: 'montante', code: 'MRCI1', x: 10, y: 0 },
      ],
    };
  }

  it('las fuentes del módulo alimentan a extraerGris igual que las construidas a mano', () => {
    const doc = docMinimo();
    const pisos = [piso(1, 3.2)];
    const cache = new Map<string, EntradaFuenteRci>();
    const acc = nuevoAcumulador();
    registrarEvento(acc, { proyectoId: PROY, planoId: 5 }, PROY);
    const fuentes = seleccionarFuentes(
      acc,
      [plano(5)],
      pisos,
      cache,
      (id) => (id === 5 ? doc : null),
      PROY,
    );
    consumir(acc);

    expect(fuentes).toHaveLength(1);
    expect(fuentes[0]).toMatchObject({ planId: '5', label: 'Piso 1', npt: 3.2 });
    const manuales: PisoRciFuente[] = [{ planId: '5', label: 'Piso 1', npt: 3.2, doc }];
    const gris = extraerGris(fuentes);
    expect(gris.estado).toEqual(extraerGris(manuales).estado);
    expect(gris.estado.pisos.rows[0]).toMatchObject({ nombre: 'Piso 1', npt: 3.2, planId: '5' });
  });
});
