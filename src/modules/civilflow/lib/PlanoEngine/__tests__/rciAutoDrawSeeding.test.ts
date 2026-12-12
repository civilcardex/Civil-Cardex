import { describe, it, expect } from 'vitest';
import {
  sembrarRociadores,
  crearRamalesParalelos,
  circulosVisiblesDe,
  ramalConRociadores,
  rociadorFluye,
  ejeDominanteHorizontal,
} from '../RCIAutoDraw.ts';
import { motorDe, ramalDe } from './rciAutoDrawTestHelpers.ts';

// Siembra de rociadores, círculos guía y ramales paralelos: la entrada típica es ramalDe [0,0]→[755.9,0] (10 m con motorDe), de la que se esperan ⌊L/S⌋+1 rociadores. Ej: con S = 2,5 m salen 4, en 0, 2,5, 5 y 7,5 m.
describe('círculos guía S por ramal', () => {
  it('cada ramal decide con SU flag circulosOcultos (ya no hay estado global)', () => {
    const visible = ramalDe('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    const oculto = ramalDe('RRCI2', [
      [0, 50],
      [100, 50],
    ]);
    oculto.circulosOcultos = true;
    visible.circulosOcultos = false; // explícito: el usuario los mostró
    const eng = motorDe([visible, oculto]);
    // Mismo motor, dos ramales: uno pinta sus círculos y el otro no.
    expect(circulosVisiblesDe(eng.ramales[0])).toBe(true);
    expect(circulosVisiblesDe(eng.ramales[1])).toBe(false);
    // APAGADOS por defecto: sin ramal o sin flag no se pintan.
    expect(circulosVisiblesDe(undefined)).toBe(false);
    expect(circulosVisiblesDe(null)).toBe(false);
    expect(
      circulosVisiblesDe(
        ramalDe('RRCI9', [
          [0, 0],
          [10, 0],
        ]),
      ),
    ).toBe(false);
  });
});

describe('sembrarRociadores', () => {
  it('siembra ⌊L/S⌋+1 rociadores desde el inicio del trazo (extremo + accMed cada S)', () => {
    // 10 m con S = 2.5 m → rociador en 0, 2.5, 5, 7.5 (el de 10 caería sobre el fin) = 4.
    const r = ramalDe('RRCI1', [
      [0, 0],
      [755.9, 0],
    ]);
    const eng = motorDe([r]);
    const n = sembrarRociadores(eng, 'RRCI1', 2.5);
    expect(n).toBe(4);
    /* Nacen SIN FLUJO ('rociadorNF', ped. usuario 2026-12-03): la casilla «Fluye en el cálculo»
       aparece desmarcada; el usuario los activa uno a uno. El ROC-N sigue consecutivo. */
    expect(r.accesorioInicio).toBe('rociadorNF#1');
    expect(rociadorFluye(r.accesorioInicio)).toBe(false);
    const marcadores = Object.values(r.accMed || {}).filter((v) => /^rociadorNF#/.test(v));
    expect(marcadores).toHaveLength(3);
  });

  it('con varios segmentos continúa por el SIGUIENTE con círculos de radio S (sin cortar en la esquina)', () => {
    // Dos tramos de 10 m en L (horizontal + vertical). S = 2,5 m → 4 en cada tramo; el de
    // 10 m cae en la esquina (vértice existente, no duplicado). Total = 1 inicio + 7 cuerpo.
    const r = ramalDe('RRCI-L', [
      [0, 0],
      [755.9, 0],
      [755.9, 755.9],
    ]);
    const eng = motorDe([r]);
    const n = sembrarRociadores(eng, 'RRCI-L', 2.5);
    expect(n).toBe(8);
    expect(r.accesorioInicio).toBe('rociadorNF#1');
    const marcadores = Object.values(r.accMed || {}).filter((v) => /^rociadorNF#/.test(v));
    expect(marcadores).toHaveLength(7);
    // La esquina [755.9,0] ya era vértice: lleva rociador (#4) sin duplicar el vértice.
    expect(r.accMed?.accMed3).toBe('rociadorNF#4');
    // 3 vértices originales + 6 puntos nuevos (la esquina NO se duplica).
    expect(r.pts).toHaveLength(9);
  });

  it('con accesorioInicio propio (ej: codo) el retorno NO cuenta un rociador fantasma', () => {
    // 10 m con S = 2.5 → 3 accMed; el inicio ya tenía 'codo' (se conserva) → retorno 3.
    const r = ramalDe('RRCI4', [
      [0, 0],
      [755.9, 0],
    ]);
    r.accesorioInicio = 'codo';
    const eng = motorDe([r]);
    expect(sembrarRociadores(eng, 'RRCI4', 2.5)).toBe(3);
    expect(r.accesorioInicio).toBe('codo');
  });

  it('ramal MÁS CORTO que S: igual siembra la cabeza (no se queda sin ninguno)', () => {
    // 2 m (75.6 px) con S = 4.3 (162.5 px): cero puntos interiores, pero el extremo inicial
    // libre recibe el rociador de cabeza — antes el no-op temprano lo dejaba vacío (bug).
    const r = ramalDe('RRCI7', [
      [0, 0],
      [75.6, 0],
    ]);
    const eng = motorDe([r]);
    expect(sembrarRociadores(eng, 'RRCI7', 4.3)).toBe(1);
    expect(r.accesorioInicio).toBe('rociadorNF#1');
    expect(Object.keys(r.accMed || {})).toHaveLength(0);
  });

  it('ramal corto con cabeza ocupada: no se siembra nada (retorno 0) y el menú avisa', () => {
    const r = ramalDe('RRCI8', [
      [0, 0],
      [75.6, 0],
    ]);
    r.accesorioInicio = 'codo';
    const eng = motorDe([r]);
    expect(sembrarRociadores(eng, 'RRCI8', 4.3)).toBe(0);
    expect(Object.values(r.accMed || {})).toHaveLength(0);
  });

  it('los vértices accMed quedan a distancia S del inicio (no del final) y desplazan claves previas', () => {
    // 10 m, S = 2.5; claves accMed previas se recorren sin perderse.
    const r = ramalDe('RRCI2', [
      [0, 0],
      [755.9, 0],
    ]);
    r.accMed = { accMed0: 'teeDirecto' }; // accesorio en el vértice 0 (inicio)
    const eng = motorDe([r]);
    sembrarRociadores(eng, 'RRCI2', 2.5);
    // Con 3 inserciones en índices 1..3, la vieja accMed0 permanece en 0.
    expect(r.accMed?.accMed0).toBe('teeDirecto');
    // Primer vértice interior ≈ 2.5 m del origen (94.5 px).
    const px2m = (2.54 * 0.5) / 96;
    const p1 = r.pts[1];
    expect(p1[0] * px2m).toBeCloseTo(2.5, 1);
  });

  it('IDEMPOTENTE: 2.ª llamada con el mismo S NO duplica rociadores (retorno 0)', () => {
    // 10 m, S = 2.5: primera pasada 4; segunda encuentra TODAS las posiciones ocupadas → 0.
    const r = ramalDe('RRCI9', [
      [0, 0],
      [755.9, 0],
    ]);
    const eng = motorDe([r]);
    expect(sembrarRociadores(eng, 'RRCI9', 2.5)).toBe(4);
    const antes = JSON.stringify(r.pts);
    expect(sembrarRociadores(eng, 'RRCI9', 2.5)).toBe(0);
    expect(JSON.stringify(r.pts)).toBe(antes);
    expect(Object.values(r.accMed || {}).filter((v) => /^rociadorNF#/.test(v))).toHaveLength(3);
  });

  it('S inválido: no-op; ramal corto: solo la cabeza (no se queda sin rociadores)', () => {
    const r = ramalDe('RRCI3', [
      [0, 0],
      [20, 0],
    ]);
    const eng = motorDe([r]);
    expect(sembrarRociadores(eng, 'RRCI3', 0)).toBe(0);
    expect(sembrarRociadores(eng, 'RRCI3', 5)).toBe(1); // 20 px ≈ 0.53 m < 5 m: cabeza sí
    expect(r.accesorioInicio).toBe('rociadorNF#1');
    expect(r.accMed).toBeUndefined();
  });

  it('NUMERACIÓN ROC-N: siembra estampa rociadorNF#1… consecutivos POR PISO (cabeza primero)', () => {
    const a = ramalDe('RRCI1', [
      [0, 0],
      [755.9, 0],
    ]);
    const b = ramalDe('RRCI2', [
      [0, 200],
      [755.9, 200],
    ]);
    const eng = motorDe([a, b]);
    sembrarRociadores(eng, 'RRCI1', 2.5); // 4 rociadores → ROC-1..4
    sembrarRociadores(eng, 'RRCI2', 2.5); // 4 más → ROC-5..8
    expect(a.accesorioInicio).toBe('rociadorNF#1');
    const numsA = Object.values(a.accMed || {}).map((v) => Number(v.split('#')[1]));
    expect(numsA).toEqual([2, 3, 4]); // vértice ASC
    expect(b.accesorioInicio).toBe('rociadorNF#5');
    const numsB = Object.values(b.accMed || {}).map((v) => Number(v.split('#')[1]));
    expect(numsB).toEqual([6, 7, 8]);
  });

  it('renumeraRociadores: la numeración continúa al sembrar el paralelo (sin duplicar #)', () => {
    const base = ramalDe('RRCI1', [
      [0, 0],
      [755.9, 0],
    ]);
    const eng = motorDe([base]);
    sembrarRociadores(eng, 'RRCI1', 2.5); // base: rociador#1..4
    const { ids } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'abajo');
    expect(ids).toEqual(['RRCI2']);
    const copia = eng.ramales.find((r) => r.id === 'RRCI2')!;
    sembrarRociadores(eng, 'RRCI2', 2.5); // la copia nace sin rociadores: continúa → #5..8
    const todos = eng.ramales
      .filter((r) => r.net === 'rci')
      .flatMap((r) => [
        ...(r.accesorioInicio && /^rociadorNF#/.test(r.accesorioInicio) ? [r.accesorioInicio] : []),
        ...Object.values(r.accMed || {}),
      ])
      .map((v) => Number(String(v).split('#')[1]))
      .sort((x, y) => x - y);
    expect(todos).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(copia.accesorioInicio).toBe('rociadorNF#5');
  });
});

describe('crearRamalesParalelos', () => {
  it('crea n paralelos a distancia L, atados al pie, en la DIRECCIÓN ABSOLUTA pedida', () => {
    const base = ramalDe('RRCI1', [
      [0, 0],
      [377.95, 0],
    ]);
    const r2 = ramalDe('RRCI2', [
      [1000, 1000],
      [1200, 1000],
    ]);
    // El paralelo hereda el diámetro del original (ped. usuario 2026-12-04).
    base.diametro = '4"';
    const eng = motorDe([base, r2]);
    const { ids } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 2, 'abajo');
    // COPIA PURA (ped. usuario): SIN conector — solo las n copias; la conexión la hace el
    // extractor por proximidad (tolPar). RRCI3/RRCI4 son las copias.
    expect(ids).toEqual(['RRCI3', 'RRCI4']);
    const px2m = (2.54 * 0.5) / 96;
    const p1 = eng.ramales.find((r) => r.id === 'RRCI3')!;
    expect(p1.pts[0][0]).toBe(0);
    expect(p1.pts[0][1] * px2m).toBeCloseTo(3.2, 1); // 'abajo' = +y en pantalla
    expect(p1.diametro).toBe('4"');
    // Nace BLOQUEADO como un ramal dibujado a mano (check «Bloquear Movimiento-Longitud»
    // marcado); el usuario lo desbloquea en el menú si quiere arrastrarlo.
    expect(p1.bloqueado).toBe(true);
    const p2 = eng.ramales.find((r) => r.id === 'RRCI4')!;
    expect(p2.pts[0][1] * px2m).toBeCloseTo(6.4, 1);
    // Dirección opuesta: 'arriba' = -y (aunque el trazo se dibuje →+x o →−x).
    const { ids: idsArr } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'arriba');
    expect(idsArr).toEqual(['RRCI5']);
    const p6 = eng.ramales.find((r) => r.id === 'RRCI5')!;
    expect(p6.pts[0][1] * px2m).toBeCloseTo(-3.2, 1);
  });

  it('vertical: «derecha» sale siempre hacia +x sin importar el sentido del trazo', () => {
    // Trazo hacia ARRIBA (dy negativo) y otro hacia ABAJO — 'der' debe dar +x en ambos.
    const up = ramalDe('RRCI1', [
      [0, 0],
      [0, -377.95],
    ]);
    const down = ramalDe('RRCI2', [
      [0, 0],
      [0, 377.95],
    ]);
    const eng = motorDe([up, down]);
    crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'der');
    crearRamalesParalelos(eng, 'RRCI2', 3.2, 1, 'der');
    const px2m = (2.54 * 0.5) / 96;
    // ids por llamada: [copia] — RRCI3 y RRCI4 (sin conector, copia pura).
    const a = eng.ramales.find((r) => r.id === 'RRCI3')!;
    const b = eng.ramales.find((r) => r.id === 'RRCI4')!;
    expect(a.pts[1][0] * px2m).toBeCloseTo(3.2, 1);
    expect(b.pts[1][0] * px2m).toBeCloseTo(3.2, 1);
  });

  it('sin L válida o ramal inexistente: no-op', () => {
    const base = ramalDe('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    const eng = motorDe([base]);
    expect(crearRamalesParalelos(eng, 'RRCI1', 0, 2, 'izq').ids).toEqual([]);
    expect(crearRamalesParalelos(eng, 'NOPE', 2, 2, 'der').ids).toEqual([]);
    expect(eng.ramales).toHaveLength(1);
  });

  it('base de 2+ segmentos: la copia es SOLO el segmento más largo (2 puntos)', () => {
    const base = ramalDe('RRCI1', [
      [0, 0],
      [377.95, 0],
      [377.95, 80],
    ]);
    const eng = motorDe([base]);
    const { ids } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'abajo');
    const copia = eng.ramales.find((r) => r.id === ids[0])!;
    expect(copia.pts).toHaveLength(2);
    expect(
      Math.hypot(copia.pts[1][0] - copia.pts[0][0], copia.pts[1][1] - copia.pts[0][1]),
    ).toBeCloseTo(377.95, 0);
  });

  it('base en L: el eje lo manda el segmento más largo, no el primero', () => {
    // Primer tramo corto vertical + tramo largo horizontal. Antes el modal miraba el PRIMER
    // segmento (ofrecía Izquierda/Derecha) mientras el motor usaba el más largo: pedir «izq»
    // desplazaba en Y. Ahora ambos leen el mismo eje (horizontal → Arriba/Abajo).
    const base = ramalDe('RRCI1', [
      [0, 0],
      [0, 30],
      [400, 30],
    ]);
    expect(ejeDominanteHorizontal(base.pts)).toBe(true);
    expect(
      ejeDominanteHorizontal([
        [0, 0],
        [50, 0],
        [50, 400],
      ]),
    ).toBe(false);

    const eng = motorDe([base]);
    const { ids: idsArr } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'arriba');
    const { ids: idsAba } = crearRamalesParalelos(eng, 'RRCI1', 3.2, 1, 'abajo');
    const arriba = eng.ramales.find((r) => r.id === idsArr[0])!;
    const abajo = eng.ramales.find((r) => r.id === idsAba[0])!;
    // Solo se mueve Y: X queda igual al inicio del segmento más largo.
    expect(arriba.pts[0][0]).toBeCloseTo(0, 5);
    expect(arriba.pts[0][1]).toBeLessThan(30);
    expect(abajo.pts[0][0]).toBeCloseTo(0, 5);
    expect(abajo.pts[0][1]).toBeGreaterThan(30);
  });

  it('la copia que aterriza en otro ramal rci crea el vértice de la unión (símbolo de tee)', () => {
    // Copia horizontal en y=100 que TERMINA sobre el cuerpo del ramal vertical x=200.
    const base = ramalDe('RRCI1', [
      [0, 0],
      [200, 0],
    ]);
    const vertical = ramalDe('RRCI2', [
      [200, 0],
      [200, 200],
    ]);
    const eng = motorDe([base, vertical]);
    // 100 px = 1.323 m a escala 0.5: la copia aterriza EN MEDIO del ramal vertical.
    crearRamalesParalelos(eng, 'RRCI1', 1.323, 1, 'abajo');
    // La unión (200,100) existe como vértice de algún ramal → renderJunctions ve 3 brazos y
    // dibuja la tee. Antes la copia se creaba sin tocar la topología (ningún símbolo).
    expect(
      eng.ramales.some((r) => r.pts.some((p) => Math.hypot(p[0] - 200, p[1] - 100) < 0.5)),
    ).toBe(true);
  });
});

describe('ramalConRociadores (botón círculos S por ramal)', () => {
  it('con rociadores en extremos o accMed → true; ramal vacío → false', () => {
    const conRoc = ramalDe('RRCI1', [
      [0, 0],
      [100, 0],
    ]);
    conRoc.accMed = { accMed1: 'rociadorMontante#3' };
    expect(ramalConRociadores(conRoc)).toBe(true);
    const cabeza = ramalDe('RRCI2', [
      [0, 0],
      [100, 0],
    ]);
    cabeza.accesorioInicio = 'rociadorNF#4';
    expect(ramalConRociadores(cabeza)).toBe(true);
    expect(
      ramalConRociadores(
        ramalDe('RRCI3', [
          [0, 0],
          [100, 0],
        ]),
      ),
    ).toBe(false);
    const otro = ramalDe('RRCI4', [
      [0, 0],
      [100, 0],
    ]);
    otro.net = 'af';
    expect(ramalConRociadores(otro)).toBe(false);
  });
});
