// Harness de rendimiento de ISOMETRÍA/CAD en el NAVEGADOR: edificio sintético grande
// (5 redes x 10 pisos, ~10 000 elementos) construido con las funciones puras REALES
// del motor: buildIsometryDataMaps, buildTramoTree y project (geometry.ts). Mide
// tiempo de build de mapas, de tramoTree y de dibujo 2D canvas del iso con 10k
// elementos. NO WebGL pesado (ese es webglHarness). Sin app, sin Supabase, sin red.
// Lo consume tests/isometry.spec.ts vía window.__isometryHarness.
import { buildIsometryDataMaps } from '/src/modules/civilflow/components/workarea/isometry/isometryDataMaps.ts';
import { buildTramoTree } from '/src/modules/civilflow/components/workarea/isometry/tramoTree.ts';
import {
  project,
  ISO_SCALE,
} from '/src/modules/civilflow/components/workarea/isometry/geometry.ts';
import type {
  IsoBajante,
  IsoRamal,
} from '/src/modules/civilflow/components/workarea/isometry/geometry.ts';

export interface IsometryPaso {
  elementos: number;
  medianaMs: number;
  reps: number;
  checksum: number;
}

/** Cambio repetido de piso/plano: filtrar el piso activo + reconstruir mapas y árbol. */
export interface IsometryCambiosPiso {
  tiemposMs: number[];
  medianaMs: number;
  reps: number;
  checksum: number;
}

export interface IsometryPerfResultado {
  navegador: string;
  redes: number;
  pisos: number;
  elementos: number;
  mapas: IsometryPaso;
  arbol: IsometryPaso;
  dibujo: IsometryPaso;
  cambiosPiso: IsometryCambiosPiso;
  memoriaUsadaMiB?: number;
}

declare global {
  interface Window {
    __isometryHarness: {
      run: (opciones?: {
        redes?: number;
        pisos?: number;
        porPiso?: number;
      }) => Promise<IsometryPerfResultado>;
    };
  }
}

const REPS = 5;

const redondear = (x: number, decimales: number): number => {
  const f = 10 ** decimales;
  return Math.round(x * f) / f;
};

const mediana = (valores: number[]): number => {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};

/** Edificio sintético: `redes` x `pisos` x `porPiso` ramales + 1 bajante por celda. */
function edificioSintetico(
  redes: number,
  pisos: number,
  porPiso: number,
): {
  dataByNet: Record<string, { ramales: IsoRamal[]; bajantes: IsoBajante[] }>;
  pisos: Array<{ n: number; npt: number }>;
  profs: Array<{ id: string; prof: number }>;
} {
  const codigos = ['af', 'ac', 'san', 'vent', 'gas'].slice(0, redes);
  const pisosArr = Array.from({ length: pisos }, (_, i) => ({ n: i, npt: i * 2.7 }));
  const profs = codigos.map((id) => ({ id, prof: -0.7 }));
  const dataByNet: Record<string, { ramales: IsoRamal[]; bajantes: IsoBajante[] }> = {};
  for (const net of codigos) {
    const ramales: IsoRamal[] = [];
    const bajantes: IsoBajante[] = [];
    for (let p = 0; p < pisos; p++) {
      for (let k = 0; k < porPiso; k++) {
        ramales.push({
          id: `R-${net}-${p}-${k}`,
          net,
          tipo: 'ramal',
          pts: [
            [k * 40 + p * 10, k * 12],
            [k * 40 + p * 10 + 30, k * 12 + 8],
          ],
          planNivel: p,
          planId: `plan-${p}`,
        } as IsoRamal);
      }
      bajantes.push({
        id: `B-${net}-${p}`,
        net,
        tipo: 'bajante',
        x: p * 90,
        y: 0,
        planNivel: p,
        planId: `plan-${p}`,
      } as IsoBajante);
    }
    dataByNet[net] = { ramales, bajantes };
  }
  return { dataByNet, pisos: pisosArr, profs };
}

export async function run(opciones?: {
  redes?: number;
  pisos?: number;
  porPiso?: number;
}): Promise<IsometryPerfResultado> {
  const estado = document.getElementById('estado');
  const redes = opciones?.redes ?? 5;
  const pisos = opciones?.pisos ?? 10;
  const porPiso = opciones?.porPiso ?? 200;
  const { dataByNet, pisos: pisosArr, profs } = edificioSintetico(redes, pisos, porPiso);
  const elementos = Object.values(dataByNet).reduce(
    (s, d) => s + d.ramales.length + d.bajantes.length,
    0,
  );

  // 1) buildIsometryDataMaps (mapas nptMap/profByNet por piso/red).
  // Calentamiento descartado por paso: el primer llamado paga compilación/JIT y su costo
  // dependía del orden de tests (con la red de 25k corrida antes, la mediana caía 3x).
  buildIsometryDataMaps({
    result: { dataByNet, scaleMap: {}, origenMap: {} },
    pisos: pisosArr,
    profs,
  });
  const tiemposMapas: number[] = [];
  let checksumMapas = 0;
  for (let r = 0; r < REPS; r++) {
    const t0 = performance.now();
    const mapas = buildIsometryDataMaps({
      result: { dataByNet, scaleMap: {}, origenMap: {} },
      pisos: pisosArr,
      profs,
    });
    tiemposMapas.push(performance.now() - t0);
    checksumMapas =
      Object.values(mapas.nptMap).reduce((s, v) => s + v, 0) +
      Object.values(mapas.profByNet).length;
  }

  // 2) buildTramoTree (árbol lateral por red/nivel).
  const catalogo = Object.keys(dataByNet).map((id) => ({
    id,
    name: id.toUpperCase(),
    col: '#888',
  }));
  const activas = new Set(Object.keys(dataByNet));
  buildTramoTree(catalogo, dataByNet, activas); // calentamiento descartado (ver mapas)
  const tiemposArbol: number[] = [];
  let checksumArbol = 0;
  for (let r = 0; r < REPS; r++) {
    const t0 = performance.now();
    const arbol = buildTramoTree(catalogo, dataByNet, activas);
    tiemposArbol.push(performance.now() - t0);
    checksumArbol = arbol.reduce(
      (s, n) => s + n.niveles.reduce((t, nv) => t + nv.ramales.length + nv.bajantes.length, 0),
      0,
    );
  }

  // 3) Dibujo 2D del iso: project() de cada punto + trazo en canvas (~10k elementos).
  const canvas = document.getElementById('iso') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2D no disponible');
  const zPorNivel: Record<number, number> = {};
  for (const p of pisosArr) zPorNivel[p.n] = -p.npt * 1000;
  const dibujarIso = (): number => {
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    let trazos = 0;
    for (const net of Object.keys(dataByNet)) {
      ctx.strokeStyle = net === 'san' ? '#f04545' : net === 'af' ? '#4d8ff7' : '#22c55e';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const ramal of dataByNet[net].ramales) {
        const pts = (ramal as unknown as { pts: number[][] }).pts ?? [];
        const z = zPorNivel[ramal.planNivel] ?? 0;
        for (let i = 1; i < pts.length; i++) {
          const a = project(
            ((pts[i - 1][0] * ISO_SCALE) / 150) * 10,
            ((pts[i - 1][1] * ISO_SCALE) / 150) * 10,
            z,
            45,
            -45,
            1,
            1,
            0,
            0,
            canvas.width / 2,
            canvas.height / 2,
          );
          const b = project(
            ((pts[i][0] * ISO_SCALE) / 150) * 10,
            ((pts[i][1] * ISO_SCALE) / 150) * 10,
            z,
            45,
            -45,
            1,
            1,
            0,
            0,
            canvas.width / 2,
            canvas.height / 2,
          );
          ctx.moveTo(a.sx, a.sy);
          ctx.lineTo(b.sx, b.sy);
          trazos++;
        }
      }
      ctx.stroke();
    }
    return trazos;
  };
  // Calentamiento descartado: el primer trazo paga la compilación del canvas y el JIT
  // (la mediana de 5 con un valor frío dentro era el falso rojo de no-regresión).
  dibujarIso();
  const tiemposDibujo: number[] = [];
  let checksumDibujo = 0;
  for (let r = 0; r < REPS; r++) {
    const t0 = performance.now();
    checksumDibujo = dibujarIso();
    tiemposDibujo.push(performance.now() - t0);
  }

  // 4) Cambio repetido de piso/plano (5 cambios): el visor filtra el piso activo y
  // reconstruye mapas + árbol lateral. Se alternan los pisos en orden circular.
  const tiemposCambio: number[] = [];
  let checksumCambio = 0;
  for (let i = 0; i < 5; i++) {
    const piso = pisosArr[i % pisosArr.length].n;
    const t0 = performance.now();
    const dataPiso: Record<string, { ramales: IsoRamal[]; bajantes: IsoBajante[] }> = {};
    for (const [net, d] of Object.entries(dataByNet)) {
      dataPiso[net] = {
        ramales: d.ramales.filter((r) => r.planNivel === piso),
        bajantes: d.bajantes.filter((b) => b.planNivel === piso),
      };
    }
    buildIsometryDataMaps({
      result: { dataByNet: dataPiso, scaleMap: {}, origenMap: {} },
      pisos: pisosArr.filter((p) => p.n === piso),
      profs,
    });
    const arbolPiso = buildTramoTree(catalogo, dataPiso, activas);
    tiemposCambio.push(performance.now() - t0);
    // Invariante: el árbol del piso activo agrupa exactamente los elementos de ese piso.
    checksumCambio = arbolPiso.reduce(
      (s, n) => s + n.niveles.reduce((t, nv) => t + nv.ramales.length + nv.bajantes.length, 0),
      0,
    );
  }

  const memoria = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  const resultado: IsometryPerfResultado = {
    navegador: navigator.userAgent,
    redes,
    pisos,
    elementos,
    mapas: {
      elementos,
      medianaMs: redondear(mediana(tiemposMapas), 3),
      reps: REPS,
      checksum: checksumMapas,
    },
    arbol: {
      elementos,
      medianaMs: redondear(mediana(tiemposArbol), 3),
      reps: REPS,
      checksum: checksumArbol,
    },
    dibujo: {
      elementos,
      medianaMs: redondear(mediana(tiemposDibujo), 3),
      reps: REPS,
      checksum: checksumDibujo,
    },
    cambiosPiso: {
      tiemposMs: tiemposCambio.map((t) => redondear(t, 3)),
      medianaMs: redondear(mediana(tiemposCambio), 3),
      reps: tiemposCambio.length,
      checksum: checksumCambio,
    },
    memoriaUsadaMiB: memoria ? redondear(memoria.usedJSHeapSize / 2 ** 20, 1) : undefined,
  };
  if (estado)
    estado.textContent = `Listo: ${elementos} elementos · mapas ${resultado.mapas.medianaMs} ms · árbol ${resultado.arbol.medianaMs} ms · dibujo ${resultado.dibujo.medianaMs} ms · cambio piso ${resultado.cambiosPiso.medianaMs} ms.`;
  return resultado;
}

window.__isometryHarness = { run };
