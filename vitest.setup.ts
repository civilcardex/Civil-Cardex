import { MemStorage } from './src/test/browserFixture.ts';
const g = globalThis as Record<string, unknown>;
if (!g.localStorage) g.localStorage = new MemStorage();
if (!g.sessionStorage) g.sessionStorage = new MemStorage();
