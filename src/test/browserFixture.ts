/**
 * Storage (almacén clave-valor estilo navegador) en memoria para tests en entorno node, sin
 * DOM (Document Object Model) real: reemplaza solo el storage ausente y cada proceso arranca vacío.
 * Ej: localStorage.setItem('k', 'v'); localStorage.getItem('k') -> 'v', sin tocar un navegador.
 */
export class MemStorage {
  private m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  clear(): void {
    this.m.clear();
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
  get length(): number {
    return this.m.size;
  }
}

/** Cada prueba comienza con un almacén propio. Por ejemplo, cambiar de piso no deja trazos para la siguiente. */
export function resetStorage() {
  (globalThis as Record<string, unknown>).localStorage = new MemStorage();
}

/** Prepara el documento y la ventana cuando faltan, por ejemplo al probar asociaciones entre pisos fuera del navegador. */
export function installBrowserEvents() {
  const g = globalThis as Record<string, unknown>;
  if (!g.document) {
    g.document = {
      addEventListener: () => {},
      removeEventListener: () => {},
      createElement: () => ({}),
    };
  }
  if (!g.window) {
    g.window = {
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    };
  }
}
