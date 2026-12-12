/**
 * Storage (almacén clave-valor estilo navegador) en memoria para tests en entorno node, sin
 * DOM (Document Object Model) real: reemplaza solo el storage ausente y cada proceso arranca vacío.
 * Ej: localStorage.setItem('k', 'v'); localStorage.getItem('k') -> 'v', sin tocar un navegador.
 */
class MemStorage {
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

const g = globalThis as Record<string, unknown>;
if (!g.localStorage) g.localStorage = new MemStorage();
if (!g.sessionStorage) g.sessionStorage = new MemStorage();
