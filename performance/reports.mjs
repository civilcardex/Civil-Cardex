// Benchmark de GENERACIÓN DE MEMORIAS sin DOM: mide las tablas de memoria que se arman
// para el informe final (Equipo de Presión + Bajantes de aguas negras y ventilación)
// sobre proyectos sintéticos de tamaño creciente. Se ejecuta aparte de benchmarks.mjs para
// no cambiar las claves de baselines/reference.json (compare.mjs exige el mismo conjunto).
// Uso: bun performance/reports.mjs [--max=N]
// Salida: JSON por stdout.
import { MemStorage } from '../src/test/browserFixture.ts';

const g = globalThis;
if (!g.localStorage) g.localStorage = new MemStorage();

const { computeEpTables } = await import('../src/modules/civilflow/utils/equipmentRows.ts');
const { computeBajanteVentTable } =
  await import('../src/modules/civilflow/utils/bajanteVentRows.ts');

const mediana = (valores) => {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};

function medir(nombre, perfil, fn, ops, reps = 5) {
  const checksum = fn(); // calentamiento + assert de determinismo
  const tiempos = [];
  for (let i = 0; i < reps; i++) {
    const t0 = performance.now();
    const r = fn();
    tiempos.push(performance.now() - t0);
    if (r !== checksum) throw new Error(`${nombre}: no determinista`);
  }
  return {
    nombre,
    perfil,
    ops,
    reps,
    medianaMs: Math.round(mediana(tiempos) * 1000) / 1000,
    minMs: Math.round(Math.min(...tiempos) * 1000) / 1000,
    maxMs: Math.round(Math.max(...tiempos) * 1000) / 1000,
    checksum,
  };
}

/** Proyecto sintético: `pisos` pisos, un bajante sanitario y uno de ventilación por piso,
 *  con `ramales` ramales sanitarios por piso y documentos en localStorage. */
function proyecto(pisos, ramalesPorPiso) {
  const plans = [];
  const tramos = [];
  for (let p = 0; p < pisos; p++) {
    const planId = `p${p}`;
    plans.push({ id: planId, nivel: p, status: 'confirmed' });
    const ramales = [];
    const docBajantes = [];
    for (let r = 0; r < ramalesPorPiso; r++) {
      const id = `RS${p}_${r}`;
      ramales.push({
        id,
        net: 'san',
        pts: [
          [r * 2, 0],
          [r * 2 + 1, 0],
        ],
        diamPulg: 2,
      });
      tramos.push({
        _key: `${id}-${planId}`,
        id,
        tipo: 'ramal',
        esBajante: false,
        piso: p,
        planId,
        fixtures: { lvm: 2 },
      });
    }
    const bId = `BAN${p}`;
    docBajantes.push({ id: bId, net: 'san', tipo: 'bajante', x: 0, y: 0, recibeDeIds: [] });
    tramos.push({
      _key: `${bId}-${planId}`,
      id: bId,
      code: bId,
      tipo: 'bajante',
      esBajante: true,
      piso: p,
      planId,
      fixtures: { lvm: 4 },
      bajR: 7 / 24,
      nmaning: 0.009,
      bajLong: 3,
      bajFDarcy: 0.025,
      bajDprop: 4,
      descargaEnId: p > 0 ? `p${p - 1}|BAN${p - 1}` : null,
    });
    localStorage.setItem(
      'civilflow_trazos_' + planId,
      JSON.stringify({ ramales, bajantes: docBajantes }),
    );
  }
  return { plans, tramos };
}

function epSintetico(pisos) {
  // Datos mínimos completos del formulario EP (mismos valores del caso de referencia I1).
  return {
    proyecto: 'Benchmark',
    elaborado: '',
    qac: '12,8',
    qasc: '',
    hfac: '11,9',
    hfacs: '',
    hfotros: '',
    pred: '10',
    pmin: '7,13',
    pmax: '50',
    zbomba: '-2,5',
    ztop: String(20 + pisos * 3),
    zcis: '',
    hfcis: '',
    nt: '2',
    nr: '1',
    etab: '0.72',
    etam: '0.9',
    fs: '1.25',
    ciclos: '20',
    alfa: '0.30',
    vsuc: '1.2',
    vimp: '2.0',
    dnsuc: '',
    dnimp: '',
    modo: 'red',
    pcomercial: '',
    dotL: '200',
    nUsuarios: '',
    diasAut: '1',
    bciL: '0',
    patm: '',
    pv: '0.24',
    npshr: '',
    margen: '2',
    dif: '5',
    qminp: '10',
    altitud: '0',
    temp: '20',
    poffmax: '',
    apsel: '9',
    apcrit: 'Ducha',
    mat: 'pvc40',
    hfauto: 'true',
    potSel: '',
    seriePot: 'nema',
    potSelKw: '',
    fsJust: '',
    fsIncluido: 'false',
    modBomba: '',
    potMaxCurva: '',
    velBomba: '',
    opMin: '',
    usos: '[{"k":0,"c":192,"d":150}]',
    cisHu: '2',
    cisHs: '0.1',
    cisBl: '0.3',
    cisQa: '',
    cisHsum: '24',
    cisDc: 'false',
    dnBsuc: '',
    dnBimp: '',
    pn2Pct: '90',
    tanqueSel: '',
    hfsuc: '',
  };
}

const args = (globalThis.process?.argv ?? []).slice(2);
const maxArg = args.find((a) => a.startsWith('--max='));
const max = maxArg ? Number(maxArg.slice('--max='.length)) : 200;

const resultados = [];
for (const pisos of [10, 50, max].filter((n, i, a) => a.indexOf(n) === i && n <= max)) {
  const { plans, tramos } = proyecto(pisos, 5);
  const udBase = [
    { id: 'sif', ud: 2 },
    { id: 'lvm', ud: 2 },
    { id: 'san', ud: 4 },
    { id: 'lvp', ud: 2 },
    { id: 'duc', ud: 2 },
    { id: 'tin', ud: 2 },
    { id: 'lvro', ud: 2 },
    { id: 'lavav', ud: 2 },
  ];
  const pisosLista = Array.from({ length: pisos }, (_, i) => ({ n: i }));
  resultados.push(
    medir(
      'report.bajanteVent',
      `${pisos}pisos`,
      () => {
        const tabla = computeBajanteVentTable(tramos, plans, udBase, pisosLista);
        return tabla ? tabla.rows.length + (tabla.rows[0]?.[4] || 0) : 0;
      },
      tramos.length,
    ),
  );
}

localStorage.setItem('civilflow_ep', JSON.stringify(epSintetico(50)));
resultados.push(
  medir(
    'report.epTables',
    '50pisos',
    () => {
      const tablas = computeEpTables('Colombia');
      return tablas.length + tablas.reduce((s, t) => s + t.rows.length, 0);
    },
    12,
  ),
);

// eslint-disable-next-line no-console
console.log(
  JSON.stringify(
    {
      fecha: new Date().toISOString(),
      entorno: { bun: globalThis.Bun?.version ?? 'desconocido' },
      resultados,
    },
    null,
    2,
  ),
);
