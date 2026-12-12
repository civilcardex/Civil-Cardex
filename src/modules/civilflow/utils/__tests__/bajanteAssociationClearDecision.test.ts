import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { applyBajanteAssociation } from '../bajanteAssociationApply';
import { clearBajanteAssociation } from '../bajanteAssociationClear.ts';
import {
  locateBajanteClearLink,
  decideBajantePointerCleanup,
  pointerStillBelongsToLink,
} from '../bajanteAssociationClearDecision.ts';
import type { IPlanoEngineCore } from '../../lib/PlanoEngine/PlanoState.ts';
import { TRAZOS_PREFIX } from '../../constants/storage-keys.ts';

// Caracterización de la desasociación (A-ASSOC-2): el documento antes de asociar / tras
// asociar / tras retirar sale de las fixtures de ldesvioAssociated (apply real BAN1@piso2
// -> BAN2@piso1). Ej: retirar dos veces no cambia otro dato; si entre la decisión y la
// escritura el destino ya se reasoció a otro piso, su puntero nuevo NO se borra.

beforeAll(() => {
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
});

const PLANS = [
  { id: '1', name: 'P1', nivel: 0, npt: 0, status: 'confirmed' },
  { id: '2', name: 'P2', nivel: 1, npt: 320, status: 'confirmed' },
] as never[];

function makeEngine(loadedPlanId: string): IPlanoEngineCore {
  const engine: Partial<IPlanoEngineCore> = {
    ramales: [],
    bajantes: [],
    dims: [],
    textAnnots: [],
    areas: [],
    crossFloorGhosts: [],
    guideLines: [],
    selId: null,
    _hiddenNets: new Set(),
    activeNet: 'san',
    tipoTramo: 'ramal',
    _loadedPlanId: loadedPlanId,
    nivelActual: { label: 'P2', n: 1, npt: 320 } as never,
    scaleM: 0.5,
    render: () => {},
    _emitSelect: () => {},
    _emitStatus: () => {},
    _markDirty: () => {},
    triggerAlert: () => {},
    updateElementById: () => {},
  };
  engine.updateElementById = ((id: string, fields: Record<string, unknown>) => {
    const el = [...(engine.bajantes || []), ...(engine.ramales || [])].find(
      (x) => (x as { id: string }).id === id,
    );
    if (el) Object.assign(el, fields);
  }) as never;
  return engine as IPlanoEngineCore;
}

function doc(planId: string): Record<string, unknown> {
  return JSON.parse(localStorage.getItem('civilflow_' + TRAZOS_PREFIX + planId) || '{}');
}

function bajante(planId: string, id: string): Record<string, unknown> {
  const d = doc(planId);
  return ((d.bajantes as Array<Record<string, unknown>>) || []).find((b) => b.id === id) || {};
}

const SRC = {
  planId: '2',
  id: 'BAN1',
  x: 0,
  y: 0,
  net: 'san',
  dNominal: '4"',
  code: 'BAN1',
  nivelN: 1,
  npt: 320,
  tipo: 'bajante',
};
const TGT = {
  planId: '1',
  id: 'BAN2',
  x: 60,
  y: 60,
  net: 'san',
  dNominal: '4"',
  code: 'BAN2',
  nivelN: 0,
  npt: 0,
  tipo: 'bajante',
};

function seed(): void {
  localStorage.setItem(
    'civilflow_' + TRAZOS_PREFIX + '2',
    JSON.stringify({
      ramales: [],
      bajantes: [{ id: 'BAN1', code: 'BAN1', net: 'san', tipo: 'bajante', x: 0, y: 0 }],
    }),
  );
  localStorage.setItem(
    'civilflow_' + TRAZOS_PREFIX + '1',
    JSON.stringify({
      ramales: [],
      bajantes: [{ id: 'BAN2', code: 'BAN2', net: 'san', tipo: 'bajante', x: 60, y: 60 }],
    }),
  );
}

/** Estado del enlace tras asociar (documento "tras asociar" de la fixture). */
function asociar(eng: IPlanoEngineCore): void {
  eng.bajantes.push({
    id: 'BAN1',
    code: 'BAN1',
    net: 'san',
    tipo: 'bajante',
    x: 0,
    y: 0,
  } as never);
  applyBajanteAssociation(eng, SRC as never, TGT as never, PLANS);
}

function estadoEnlace(): unknown {
  const pick = (pid: string, id: string) => {
    const b = bajante(pid, id);
    return {
      origenId: b.origenId ?? null,
      descargaEnId: b.descargaEnId ?? null,
      recibeDeIds: b.recibeDeIds ?? null,
      asocManual: b.asocManual ?? null,
    };
  };
  return {
    p2: pick('2', 'BAN1'),
    p1: pick('1', 'BAN2'),
    ramales1: ((doc('1').ramales as Array<Record<string, unknown>>) || []).map((r) => r.id),
    ramales2: ((doc('2').ramales as Array<Record<string, unknown>>) || []).map((r) => r.id),
  };
}

beforeEach(() => {
  localStorage.clear();
  seed();
});

describe('desasociar: caracterización A-ASSOC-2', () => {
  it('retirar dos veces es idempotente (la segunda no cambia otro dato)', () => {
    const eng = makeEngine('2');
    asociar(eng);
    expect(bajante('1', 'BAN2').origenId).toBe('2|BAN1');

    clearBajanteAssociation(eng, '2', 'BAN1', 'san', '1|BAN2', PLANS);
    const trasRetirar = estadoEnlace();
    expect(bajante('1', 'BAN2').origenId ?? null).toBeNull();
    expect(bajante('2', 'BAN1').descargaEnId ?? null).toBeNull();

    // Repetir la misma desvinculación (p. ej. doble clic / reintento): mismo documento.
    clearBajanteAssociation(eng, '2', 'BAN1', 'san', '1|BAN2', PLANS);
    expect(estadoEnlace()).toEqual(trasRetirar);
  });

  it('reasociación posterior a la decisión: el enlace nuevo NO se borra', () => {
    const eng = makeEngine('2');
    asociar(eng);

    // Entre la decisión de limpiar ESTE enlace y las escrituras, ambos extremos ya
    // apuntan a un enlace nuevo (piso 3): la identidad se comprueba justo antes.
    const d2 = doc('2');
    (d2.bajantes as Array<Record<string, unknown>>)[0].descargaEnId = '3|BAN9';
    localStorage.setItem('civilflow_' + TRAZOS_PREFIX + '2', JSON.stringify(d2));
    const d1 = doc('1');
    const b2 = (d1.bajantes as Array<Record<string, unknown>>).find((b) => b.id === 'BAN2');
    if (b2) b2.origenId = '3|BAN9';
    localStorage.setItem('civilflow_' + TRAZOS_PREFIX + '1', JSON.stringify(d1));
    (eng.bajantes[0] as unknown as Record<string, unknown>).descargaEnId = '3|BAN9';

    clearBajanteAssociation(eng, '2', 'BAN1', 'san', '1|BAN2', PLANS);

    expect(bajante('1', 'BAN2').origenId).toBe('3|BAN9');
    expect(bajante('2', 'BAN1').descargaEnId).toBe('3|BAN9');
    expect((eng.bajantes[0] as unknown as Record<string, unknown>).descargaEnId).toBe('3|BAN9');
  });

  it('tercer piso ajeno (homónimos) queda intacto al retirar el enlace 2-1', () => {
    const eng = makeEngine('2');
    asociar(eng);

    const piso3 = {
      bajantes: [
        {
          id: 'BAN2',
          code: 'BAN2',
          net: 'san',
          tipo: 'bajante',
          x: 10,
          y: 10,
          origenId: '2|BAN1',
          recibeDeIds: ['LD_BAN1'],
        },
      ],
      ramales: [
        {
          id: 'LD_BAN1',
          net: 'san',
          tipo: 'ramal',
          pts: [
            [0, 0],
            [1, 1],
          ],
        },
      ],
    };
    localStorage.setItem('civilflow_' + TRAZOS_PREFIX + '3', JSON.stringify(piso3));

    clearBajanteAssociation(eng, '2', 'BAN1', 'san', '1|BAN2', PLANS);

    expect(doc('3')).toEqual(piso3);
    expect(bajante('1', 'BAN2').origenId ?? null).toBeNull();
  });
});

describe('locateBajanteClearLink (localización pura, sin escribir)', () => {
  const base = {
    sourcePlanId: '2',
    sourceBajanteId: 'BAN1',
    targetPlanId: '1',
    targetBajanteId: 'BAN2',
    sourceNet: 'san',
  };

  it('exacto: roles ya resueltos -> solo el LD_/fantasma/anillo/claves de ESTE enlace', () => {
    const d = locateBajanteClearLink({
      ...base,
      roles: { upperPlanId: '2', upperId: 'BAN1', lowerPlanId: '1', lowerId: 'BAN2' },
    });
    expect(d.modo).toBe('exacto');
    expect(d.exactLd).toBe('LD_BAN1');
    expect(d.retirosLd).toEqual([
      { planId: '1', sourceBajanteId: 'BAN1' },
      { planId: '2', sourceBajanteId: 'BAN1' },
    ]);
    expect(d.retirosGhost).toEqual([
      { targetPlanId: '2', sourcePlanId: '1', sourceBajanteId: 'BAN2' },
    ]);
    expect(d.desasociarLd).toEqual({ planId: '1', bajanteId: 'BAN2', ldId: 'LD_BAN1' });
    expect(d.anillo).toEqual({
      planIds: ['1', '2'],
      ldIds: ['LD_BAN1'],
      bajanteIdsVivos: ['BAN2', 'BAN1'],
    });
    expect(d.clavesLdEspejo).toEqual(['san_LD_BAN1_1', 'san_LD_BAN1_2']);
    expect(d.claveLdExacta).toBe('san_LD_BAN1_1');
    expect(d.fotoKey).toBe('1|BAN2');
    expect(d.punteroOrigenEsperado).toBe('2|BAN1');
    expect(d.punteroDescargaEsperado).toBe('1|BAN2');
    expect(d.fantasmaMotorExacto).toEqual({ sourcePlanId: '1', sourceBajanteId: 'BAN2' });
  });

  it('sin roles NO deriva por npt: barrido amplio legacy en el orden de siempre', () => {
    // Pin del riesgo A-ASSOC-1: la fuente de roles es el fantasma guardado
    // (`resolveLinkRoles`), nunca el NPT de los extremos; sin roles no hay exacto.
    const d = locateBajanteClearLink({ ...base, roles: null });
    expect(d.modo).toBe('barridoAmplio');
    expect(d.exactLd).toBeNull();
    expect(d.desasociarLd).toBeNull();
    expect(d.retirosGhost).toEqual([
      { targetPlanId: '1', sourcePlanId: '2', sourceBajanteId: 'BAN1' },
      { targetPlanId: '2', sourcePlanId: '1', sourceBajanteId: 'BAN2' },
    ]);
    expect(d.retirosLd).toEqual([
      { planId: '2', sourceBajanteId: 'BAN1' },
      { planId: '1', sourceBajanteId: 'BAN2' },
      { planId: '1', sourceBajanteId: 'BAN1' },
      { planId: '2', sourceBajanteId: 'BAN2' },
    ]);
    expect(d.anillo).toEqual({
      planIds: ['1', '2'],
      ldIds: ['LD_BAN1', 'LD_BAN2'],
      bajanteIdsVivos: ['BAN2', 'BAN1'],
    });
    expect(d.claveLdExacta).toBeNull();
    expect(d.claveLdLegada).toBe('san_LD_BAN1_1');
  });

  it('homónimos y tercer piso: ningún plan ajeno entra en retiros, anillo ni claves', () => {
    const d = locateBajanteClearLink({
      ...base,
      roles: { upperPlanId: '2', upperId: 'BAN1', lowerPlanId: '1', lowerId: 'BAN2' },
    });
    const planes = [
      ...d.retirosLd.map((r) => r.planId),
      ...d.retirosGhost.map((r) => r.targetPlanId),
      ...d.anillo.planIds,
    ];
    expect(planes.every((p) => p === '1' || p === '2')).toBe(true);
    expect(d.clavesLdEspejo.every((k) => /_[12]$/.test(k))).toBe(true);
    // El LD_ es el del upper EXACTO, no la familia de ids con el mismo código en otro piso.
    expect(d.anillo.ldIds).toEqual(['LD_BAN1']);
  });
});

describe('decideBajantePointerCleanup (foto actual vs copia atrasada)', () => {
  it('foto apuntando a ESTE enlace: ambos punteros se limpian', () => {
    const d = decideBajantePointerCleanup({
      origenEsperado: '2|BAN1',
      descargaEsperada: '1|BAN2',
      fuente: { descargaEnId: '1|BAN2', origenId: null },
      destino: { descargaEnId: null, origenId: '2|BAN1' },
    });
    expect(d.limpiarOrigenDestino).toBe(true);
    expect(d.limpiarDescargaFuente).toBe(true);
  });

  it('destino reasociado tras la decisión: su puntero nuevo no se limpia', () => {
    const d = decideBajantePointerCleanup({
      origenEsperado: '2|BAN1',
      descargaEsperada: '1|BAN2',
      fuente: { descargaEnId: '3|BAN9' },
      destino: { origenId: '3|BAN9' },
    });
    expect(d.limpiarOrigenDestino).toBe(false);
    expect(d.limpiarDescargaFuente).toBe(false);
    // La recomprobación justo antes de escribir usa el mismo criterio sobre el valor nuevo.
    expect(pointerStillBelongsToLink('3|BAN9', d.origenEsperado)).toBe(false);
    expect(pointerStillBelongsToLink('2|BAN1', d.origenEsperado)).toBe(true);
    expect(pointerStillBelongsToLink(null, d.origenEsperado)).toBe(false);
    expect(pointerStillBelongsToLink(undefined, d.descargaEsperada)).toBe(false);
  });

  it('puntero legacy desnudo sin plan: compara solo por id y sí se limpia', () => {
    // Formato viejo sin `planId|id` (ej. origenId 'BAN2'): sin plan que comparar,
    // manda el id — es el enlace de este par, así que se limpia al desasociar.
    expect(pointerStillBelongsToLink('BAN2', '2|BAN2')).toBe(true);
    expect(pointerStillBelongsToLink('BAN9', '2|BAN1')).toBe(false);

    const d = decideBajantePointerCleanup({
      origenEsperado: '2|BAN1',
      descargaEsperada: '1|BAN2',
      fuente: { descargaEnId: 'BAN2' },
      destino: { origenId: 'BAN1' },
    });
    expect(d.limpiarOrigenDestino).toBe(true);
    expect(d.limpiarDescargaFuente).toBe(true);
  });

  it('puntero nuevo con plan a otro piso: no se toca aunque el id coincida', () => {
    expect(pointerStillBelongsToLink('3|BAN9', '2|BAN1')).toBe(false);
    // Con `|` manda la igualdad completa: mismo id en otro piso es OTRO enlace.
    expect(pointerStillBelongsToLink('3|BAN1', '2|BAN1')).toBe(false);
  });
});
