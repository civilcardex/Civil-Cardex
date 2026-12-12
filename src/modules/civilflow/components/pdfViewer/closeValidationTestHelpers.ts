import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoRamal } from '../../lib/PlanoEngine/PlanoState.ts';

// Factories de las suites de closeValidation (conversión/herencia, muros e integración):
// el módulo no guarda estado — cada suite crea su colector de alertas con makeAlertas()
// y resetea localStorage en su beforeEach, igual que en el archivo único original.

export function resetStorage() {
  (globalThis as unknown as { localStorage: Storage }).localStorage = (() => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => m.set(k, String(v)),
      removeItem: (k: string) => m.delete(k),
      clear: () => m.clear(),
      key: (_i: number) => null,
      get length() {
        return m.size;
      },
    };
  })();
}
export const setLS = (k: string, v: unknown) =>
  (globalThis as unknown as { localStorage: Storage }).localStorage.setItem(k, JSON.stringify(v));

/** Ramal san (Sanitaria) mínimo RS2: de [0,0] a [40,0] px, diámetro 2" y pendiente 2 %.
 *  Lo que pases en `o` pisa al default. Ej: R({ tipo: 'tributario', padre: 'RS1' }). */
export const R = (o: Partial<PlanoRamal>): PlanoRamal =>
  ({
    id: 'RS2',
    net: 'san',
    tipo: 'ramal',
    padre: null,
    pts: [
      [0, 0],
      [40, 0],
    ],
    totalL: 0,
    label: 'RS2',
    ini: '',
    fin: '',
    piso: '',
    dz: '',
    uc: 0,
    labelX: 0,
    labelY: 0,
    labelAngle: 0,
    material: '',
    diametro: '2"',
    pendiente: 2,
    bloqueado: false,
    ...o,
  }) as PlanoRamal;

/** Motor mínimo para la validación de cierre: solo los campos que esa lógica lee, tipado
 *  a la fuerza. Ej: makeEngine([RS1()]) -> motor con ese único ramal y las listas vacías. */
export function makeEngine(ramales: PlanoRamal[]): PlanoEngine {
  return {
    ramales,
    bajantes: [],
    textAnnots: [],
    areas: [],
    guideLines: [],
    selId: null,
    activeNet: 'san',
    _loadedPlanId: 1,
    _hiddenNets: new Set(),
  } as unknown as PlanoEngine;
}

export function makeAlertas() {
  const alertas: { title: string; msg: string }[] = [];
  const onAlert = (title: string, msg: string) => alertas.push({ title, msg });
  return { alertas, onAlert };
}

// Padre RS1 con carga propia: solo el elemento en prueba puede disparar la alerta.
export const RS1 = () => R({ id: 'RS1', label: 'RS1', uc: 5 });
