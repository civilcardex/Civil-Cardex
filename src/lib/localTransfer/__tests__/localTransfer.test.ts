import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AVISOS_NO_TRANSFERIBLES,
  clasificarClavesPorOrigen,
  normalizarOrigen,
} from '../inventoryKeys.ts';
import { leerIdbCm, proyectosDesdeLectura } from '../lecturaNavegador.ts';

/** IDB falso en memoria: registra si se pidió TODO (getAll) o solo claves propias (get). */
const idbFake = vi.hoisted(() => {
  type Handler = (() => void) | null;
  const estado: {
    registros: Map<string, unknown>;
    sinGetAllKeys: boolean;
    getAllLlamado: boolean;
    getLlamadas: string[];
    db: unknown;
    storeFake: () => ReturnType<typeof storeFakeImpl>;
  } = {
    registros: new Map<string, unknown>(),
    sinGetAllKeys: false,
    getAllLlamado: false,
    getLlamadas: [],
    db: null,
    storeFake: () => storeFakeImpl(),
  };
  function storeFakeImpl() {
    const base = {
      getAll: () => {
        estado.getAllLlamado = true;
        return { result: [...estado.registros.values()] };
      },
      get: (k: string) => {
        estado.getLlamadas.push(k);
        return { result: estado.registros.get(k) };
      },
    };
    return estado.sinGetAllKeys
      ? base
      : { ...base, getAllKeys: () => ({ result: [...estado.registros.keys()] }) };
  }
  const req: { result: unknown; onsuccess: Handler; onerror: Handler } = {
    result: null,
    onsuccess: null,
    onerror: null,
  };
  const tx: {
    oncomplete: Handler;
    onerror: Handler;
    onabort: Handler;
    objectStore: () => { openCursor: () => typeof req };
  } = {
    oncomplete: null,
    onerror: null,
    onabort: null,
    objectStore: () => ({
      openCursor: () => {
        let i = 0;
        const keys = [...estado.registros.keys()];
        const step = () => {
          if (i >= keys.length) {
            req.result = null;
            req.onsuccess?.();
            tx.oncomplete?.();
            return;
          }
          req.result = { key: keys[i++], continue: () => queueMicrotask(step) };
          req.onsuccess?.();
        };
        queueMicrotask(step);
        return req;
      },
    }),
  };
  estado.db = { transaction: () => tx };
  return estado;
});

vi.mock('../../idb.ts', () => ({
  openIdb: async () => idbFake.db,
  idbTx: async (
    _db: unknown,
    _store: string,
    _mode: string,
    run: (s: never) => { result: unknown },
  ) => run(idbFake.storeFake() as never).result,
}));
import { esSnapshotValido, exportar, importarValido, type VistaLocal } from '../transferFormat.ts';

/** Cobertura de Fase 2D: inventario puro por origen y ida/vuelta de la
 *  exportación local verificable (sin navegador ni almacenamiento real). */

const ORIGEN = 'https://www.civilcardex.com';
const UUID_A = '316b6fcc-57de-4e7c-a1d2-edf0a53e5fb5';
const UUID_B = '9f1c2a3b-0000-4abc-8def-0123456789ab';

const VISTA: VistaLocal = {
  origen: ORIGEN,
  userId: 'u1',
  entradas: [
    { area: 'localStorage', clave: 'civilflow_trazos_7', valor: '{"borrador":1}' },
    { area: 'localStorage', clave: 'cm_proyecto_activo_id', valor: UUID_B },
    { area: 'localStorage', clave: 'cardex_cookie_consent', valor: 'accepted' },
    { area: 'localStorage', clave: 'sb-proyecto-auth-token', valor: 'secreto' },
    { area: 'localStorage', clave: 'civilflow_pago_pendiente_u1', valor: '{"referencia":"REF"}' },
    { area: 'localStorage', clave: 'civilflow_pedido_pendiente', valor: '{"modulos":["flow"]}' },
    { area: 'sessionStorage', clave: 'openTab', valor: 'planos' },
  ],
  proyectos: [
    { modulo: 'flow', proyectoId: UUID_A },
    { modulo: 'manage', proyectoId: UUID_B },
    { modulo: 'flow', proyectoId: UUID_A },
  ],
  idb: [
    {
      clave: JSON.stringify(['u1', UUID_B]),
      valor: JSON.stringify({
        k: JSON.stringify(['u1', UUID_B]),
        d: { insumos: [] },
        pending: true,
      }),
    },
    // De otra cuenta: nunca sale en la exportación.
    { clave: JSON.stringify(['u2', UUID_B]), valor: JSON.stringify({ k: 'x', d: {} }) },
  ],
};

describe('inventario por origen', () => {
  it('normaliza el origen (minúsculas, sin barra final)', () => {
    expect(normalizarOrigen('https://WWW.civilcardex.com/')).toBe(ORIGEN);
    expect(normalizarOrigen('civilcardex.com')).toBeNull();
  });

  it('lista claves reales con el origen dado y clasificaciones conocidas', () => {
    const filas = clasificarClavesPorOrigen(ORIGEN);
    expect(filas.length).toBeGreaterThan(15);
    expect(filas.every((f) => f.origen === ORIGEN)).toBe(true);
    expect(filas.some((f) => f.clave === 'civilflow_active_proyecto_id')).toBe(true);
    expect(filas.some((f) => f.clave === 'sb-*-auth-token' && f.clasificacion === 'excluido')).toBe(
      true,
    );
    expect(
      filas.some((f) => f.clave === 'civilflow_pago_pendiente' && f.clasificacion === 'pendiente'),
    ).toBe(true);
    expect(
      filas.some(
        (f) => f.clave === 'civilflow_pedido_pendiente' && f.clasificacion === 'pendiente',
      ),
    ).toBe(true);
    expect(
      filas.some(
        (f) => f.clave === 'civilflow_plano_borrador_rescate_*' && f.clasificacion === 'pendiente',
      ),
    ).toBe(true);
    expect(filas.some((f) => f.clave === 'CivilManagerDB/state' && f.area === 'indexedDB')).toBe(
      true,
    );
    expect(
      filas.some((f) => f.clave === 'civilflow_net_*' && f.clasificacion === 'solo-local'),
    ).toBe(true);
  });

  it('origen inválido devuelve lista vacía (nunca adivina almacenamiento)', () => {
    expect(clasificarClavesPorOrigen('')).toEqual([]);
    expect(clasificarClavesPorOrigen('no-es-un-origen')).toEqual([]);
  });
});

describe('exportar', () => {
  it('incluye solo civilflow_*/cm_* del área local; excluye credenciales, pendientes y sessionStorage', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    expect(exp.version).toBe(1);
    expect(Object.keys(exp.claves).sort()).toEqual(['civilflow_trazos_7', 'cm_proyecto_activo_id']);
    expect(exp.proyectos).toEqual([
      { modulo: 'flow', proyectoId: UUID_A },
      { modulo: 'manage', proyectoId: UUID_B },
    ]);
    // Borradores de IDB: solo los de la cuenta, nunca los ajenos.
    expect(exp.idb).toHaveLength(1);
    expect(exp.idb?.[0].clave).toBe(JSON.stringify(['u1', UUID_B]));
  });
});

describe('importarValido (ida y vuelta)', () => {
  it('aplica sobre un destino vacío de la misma cuenta', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const res = importarValido(exp, { userId: 'u1', claves: {} });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.clavesFinales['civilflow_trazos_7']).toBe('{"borrador":1}');
    expect(res.proyectos).toHaveLength(2);
  });

  it('restaurar dos veces no duplica (idempotente)', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const primera = importarValido(exp, { userId: 'u1', claves: {} });
    if (!primera.ok) throw new Error('primera importación falló');
    const segunda = importarValido(exp, {
      userId: 'u1',
      claves: primera.clavesFinales,
      idb: primera.idbFinales,
    });
    expect(segunda.ok).toBe(true);
    if (!segunda.ok) return;
    expect(segunda.clavesFinales).toEqual(primera.clavesFinales);
    expect(segunda.proyectos).toEqual(primera.proyectos);
    expect(segunda.conflictos).toEqual([]);
    expect(segunda.idbAplicables).toEqual([]);
  });

  it('un valor distinto en el destino es conflicto: no se sobrescribe', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const destino = {
      userId: 'u1',
      claves: { civilflow_trazos_7: '{"borrador":2}' },
      idb: [{ clave: JSON.stringify(['u1', UUID_B]), valor: '{"k":"otro"}' }],
    };
    const res = importarValido(exp, destino);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.clavesFinales['civilflow_trazos_7']).toBe('{"borrador":2}');
    expect(res.conflictos).toHaveLength(2);
    expect(res.idbAplicables).toEqual([]);
  });

  it('clavesAplicadas excluye las conflictivas: solo las realmente aplicables tras la fusión', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const res = importarValido(exp, {
      userId: 'u1',
      claves: {
        civilflow_trazos_7: '{"borrador":2}',
        cm_proyecto_activo_id: exp.claves['cm_proyecto_activo_id'],
      },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.conflictos).toEqual(['civilflow_trazos_7']);
    expect(res.clavesAplicadas).toEqual(['cm_proyecto_activo_id']);
    expect(res.clavesFinales['civilflow_trazos_7']).toBe('{"borrador":2}');
  });

  it('destino con datos de otra cuenta: conflicto tipado, sin sobrescribir', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const destino = { userId: 'u2', claves: { civilflow_proy: '{"nombre":"B"}' } };
    const res = importarValido(exp, destino);
    expect(res.ok).toBe(false);
    if (__chk(res)) return;
    expect(destino.claves).toEqual({ civilflow_proy: '{"nombre":"B"}' });
  });

  it('destino vacío de otra cuenta: identidad distinta, sin importar', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const res = importarValido(exp, { userId: 'u2', claves: {} });
    expect(res).toMatchObject({ ok: false, error: { codigo: 'identidad-distinta' } });
  });

  it('versión inválida se rechaza', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const res = importarValido({ ...exp, version: 2 }, { userId: 'u1', claves: {} });
    expect(res).toMatchObject({ ok: false, error: { codigo: 'version-invalida' } });
  });

  it('proyecto sin UUID válido se rechaza', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const mal = { ...exp, proyectos: [{ modulo: 'flow', proyectoId: 'manual-3' }] };
    const res = importarValido(mal, { userId: 'u1', claves: {} });
    expect(res).toMatchObject({ ok: false, error: { codigo: 'proyecto-invalido' } });
  });

  it('credencial colada en las claves se rechaza', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const mal = { ...exp, claves: { 'sb-x-auth-token': 'secreto' } };
    const res = importarValido(mal, { userId: 'u1', claves: {} });
    expect(res).toMatchObject({ ok: false, error: { codigo: 'contenido-invalido' } });
  });
});

import type { ResultadoImportacion } from '../transferFormat.ts';

function __chk(res: ResultadoImportacion): boolean {
  // helper de narrowing para el test de conflicto
  if (res.ok) return false;
  expect(res.error.codigo).toBe('conflicto-usuario');
  return true;
}

const CLAVE_IDB = JSON.stringify(['u1', UUID_B]);
const SNAP_OK = JSON.stringify({
  k: CLAVE_IDB,
  d: { insumos: [] },
  pending: true,
  version: null,
  scope: ['insumos'],
  presupuestos: { editados: ['P2'], eliminados: ['P0'] },
});

describe('StoredSnapshot IDB (k interna = clave exterior)', () => {
  it('acepta un snapshot completo válido', () => {
    expect(esSnapshotValido(CLAVE_IDB, SNAP_OK)).toBe(true);
  });

  it('rechaza k distinta de la clave exterior', () => {
    const mal = JSON.stringify({ ...JSON.parse(SNAP_OK), k: JSON.stringify(['u1', UUID_A]) });
    expect(esSnapshotValido(CLAVE_IDB, mal)).toBe(false);
  });

  it('rechaza scope o presupuestos mal formados', () => {
    expect(
      esSnapshotValido(CLAVE_IDB, JSON.stringify({ ...JSON.parse(SNAP_OK), scope: 'insumos' })),
    ).toBe(false);
    expect(
      esSnapshotValido(
        CLAVE_IDB,
        JSON.stringify({ ...JSON.parse(SNAP_OK), presupuestos: { editados: 'P2' } }),
      ),
    ).toBe(false);
    expect(esSnapshotValido(CLAVE_IDB, JSON.stringify({ ...JSON.parse(SNAP_OK), d: [] }))).toBe(
      false,
    );
  });

  it('importarValido rechaza un registro con k distinta antes de escribir', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const mal = {
      ...exp,
      idb: [{ clave: CLAVE_IDB, valor: JSON.stringify({ k: 'otra', d: {}, pending: false }) }],
    };
    const res = importarValido(mal, { userId: 'u1', claves: {} });
    expect(res).toMatchObject({ ok: false, error: { codigo: 'contenido-invalido' } });
  });

  it('exportar no incluye registros IDB inválidos', () => {
    const vista: VistaLocal = {
      ...VISTA,
      idb: [{ clave: CLAVE_IDB, valor: JSON.stringify({ k: 'otra', d: {}, pending: false }) }],
    };
    expect(exportar(vista).idb).toEqual([]);
  });
});

describe('faltan y proyectos desde lectura (Flow + Manage)', () => {
  it('faltan lista solo las claves ausentes en el destino', () => {
    const exp = exportar(VISTA, '2026-12-16T00:00:00.000Z');
    const res = importarValido(exp, {
      userId: 'u1',
      claves: { civilflow_trazos_7: exp.claves['civilflow_trazos_7'] },
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.faltan).toEqual(['cm_proyecto_activo_id']);
  });

  it('deriva proyecto Flow y Manage desde punteros activos UUID e IDB', () => {
    const proyectos = proyectosDesdeLectura(
      [
        { area: 'localStorage', clave: 'civilflow_active_proyecto_id', valor: UUID_A },
        { area: 'localStorage', clave: 'cm_proyecto_activo_id', valor: UUID_B },
        { area: 'localStorage', clave: 'civilflow_active_proyecto_id', valor: 'manual-3' },
      ],
      [],
    );
    expect(proyectos).toEqual([
      { modulo: 'flow', proyectoId: UUID_A },
      { modulo: 'manage', proyectoId: UUID_B },
    ]);
  });

  it('aviso de no-transferibles menciona PDFs solo-locales', () => {
    expect(AVISOS_NO_TRANSFERIBLES.some((a) => a.includes('civilflow_plans/pdfs'))).toBe(true);
  });
});

describe('leerIdbCm por cuenta (getAllKeys + get, sin getAll)', () => {
  const K1 = JSON.stringify(['u1', UUID_B]);
  const K2 = JSON.stringify(['u2', UUID_B]);

  beforeEach(() => {
    idbFake.registros.clear();
    idbFake.getLlamadas = [];
    idbFake.getAllLlamado = false;
    idbFake.sinGetAllKeys = false;
    idbFake.registros.set(K1, { k: K1, d: { insumos: [] }, pending: true });
    idbFake.registros.set(K2, { k: K2, d: { secreto: 'de-u2' }, pending: true });
  });

  it('solo pide y serializa registros de la cuenta actual (2 cuentas)', async () => {
    const res = await leerIdbCm('u1');
    expect(res.error).toBeNull();
    expect(res.registros.map((r) => r.clave)).toEqual([K1]);
    expect(res.registros[0]?.valor).toContain('insumos');
    expect(res.registros[0]?.valor).not.toContain('de-u2');
    expect(idbFake.getAllLlamado).toBe(false);
    expect(idbFake.getLlamadas).toEqual([K1]);
  });

  it('sin getAllKeys usa cursor y tampoco pide ni serializa la otra cuenta', async () => {
    idbFake.sinGetAllKeys = true;
    const res = await leerIdbCm('u1');
    expect(res.error).toBeNull();
    expect(res.registros.map((r) => r.clave)).toEqual([K1]);
    expect(res.registros[0]?.valor).not.toContain('de-u2');
    expect(idbFake.getAllLlamado).toBe(false);
    expect(idbFake.getLlamadas).toEqual([K1]);
  });
});
