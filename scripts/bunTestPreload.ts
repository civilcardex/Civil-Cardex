// Preload de `bun test` (ver bunfig.toml): registra un módulo falso 'vitest' sobre
// bun:test para correr las suites puras del manifiesto scripts/bunTests.txt sin tocar
// sus imports, y replica el setup global de vitest.setup.ts (storage en memoria).
// Solo entran al manifiesto suites con paridad probada; lo demás sigue en Vitest.
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
  test,
} from 'bun:test';
import { MemStorage } from '../src/test/browserFixture.ts';

const g = globalThis as Record<string, unknown>;
if (!g.localStorage) g.localStorage = new MemStorage();
if (!g.sessionStorage) g.sessionStorage = new MemStorage();

type Factory = () => Record<string, unknown>;

// Subconjunto de `vi` suficiente para suites puras. Sin fake timers ni automock:
// si una suite migrada los necesita, debe fallar ruidoso, no pasar en falso.
const vi = {
  fn: (impl?: (...args: unknown[]) => unknown) => mock(impl),
  spyOn,
  mock: (path: string, factory?: Factory) => mock.module(path, factory as never),
  doMock: (path: string, factory?: Factory) => mock.module(path, factory as never),
  unmock: () => mock.restore(),
  doUnmock: () => mock.restore(),
  mocked: <T>(item: T): T => item,
  hoisted: <T>(factory: () => T): T => factory(),
  useFakeTimers: (): never => {
    throw new Error('vi.useFakeTimers no soportado en bun test: la suite no debe migrarse');
  },
  useRealTimers: (): void => undefined,
  advanceTimersByTime: (): never => {
    throw new Error('vi.advanceTimersByTime no soportado en bun test: la suite no debe migrarse');
  },
  runAllTicks: (): never => {
    throw new Error('vi.runAllTicks requiere Vitest');
  },
};

mock.module('vitest', () => ({
  describe,
  it,
  test,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  suite: describe,
  vi,
}));
