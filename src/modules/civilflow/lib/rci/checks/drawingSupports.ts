import { claseSoporte, limiteDe } from './supportSpacing';
import { SIS_LIMITES } from './supportCriteria';

export interface PisoApoyos {
  planId: string;
  label: string;
  npt: number | null;
  mPorPx: number;
  doc: { ramales?: readonly unknown[]; bajantes?: readonly unknown[] } | null;
}

interface Tramo {
  net?: string;
  tipo?: string;
  id?: string;
  label?: string;
  pts?: number[][];
  accesorioInicio?: string;
  accesorioFin?: string;
  accMed?: Record<string, string>;
  diametro?: string;
  material?: string;
}
interface Montante {
  net?: string;
  tipo?: string;
  id?: string;
  code?: string;
  x: number;
  y: number;
  isFantasma?: boolean;
  copiadoDePlan?: string;
  copiadoDeId?: string;
  origenId?: string;
  descargaEnId?: string;
}
interface Nivel {
  piso: PisoApoyos;
  mont: Montante;
  arriostrado: boolean;
}
export interface AvisoApoyo {
  piso: string;
  elemento: string;
  regla: string;
  medida: number | null;
  limite: number | null;
  detalle: string;
}

/** Comprueba ramales sin apoyos y montantes por cota. Una riostra en planta solo
 * pertenece al montante si su vértice coincide con una única conexión. */
export function revisarApoyos(pisos: PisoApoyos[], sismo: boolean, losas: boolean): AvisoApoyo[] {
  const avisos: AvisoApoyo[] = [];
  const niveles = new Map<string, Nivel>();
  const regla = 'Riostras de cuatro vías en montante';
  for (const piso of pisos) {
    const pendientes = (elemento: string, detalle: string) =>
      avisos.push({ piso: piso.label, elemento, regla, medida: null, limite: null, detalle });
    const montantes: Nivel[] = [];
    if (sismo)
      for (const m of (piso.doc?.bajantes ?? []) as Montante[]) {
        if (m.net !== 'rci' || m.tipo !== 'montante' || m.isFantasma) continue;
        const nivel = { piso, mont: m, arriostrado: false };
        montantes.push(nivel);
        niveles.set(piso.planId + '|' + (m.id || m.code || montantes.length), nivel);
      }
    for (const r of (piso.doc?.ramales ?? []) as Tramo[]) {
      const pts = r.pts;
      if (r.net !== 'rci' || !pts || pts.length < 2) continue;
      const elemento = r.label || r.id || 'Ramal';
      let apoyo = false;
      const leer = (valor: string | undefined, i: number) => {
        const clase = claseSoporte(valor || '');
        if (!clase || !pts[i]) return;
        if (clase !== 'cuatroVias') {
          if (clase === 'gravedad' || sismo) apoyo = true;
          return;
        }
        if (!sismo) return;
        const [x, y] = pts[i];
        const candidatos = montantes.filter(({ mont }) => Math.hypot(mont.x - x, mont.y - y) <= 2);
        if (candidatos.length === 1) candidatos[0].arriostrado = true;
        else pendientes(elemento, 'Vincule la riostra de cuatro vías a un único montante.');
      };
      leer(r.accesorioInicio, 0);
      leer(r.accesorioFin, pts.length - 1);
      for (const [k, v] of Object.entries(r.accMed ?? {})) {
        const m = /^accMed([0-9]+)$/.exec(k);
        if (m) leer(v, Number(m[1]));
      }
      if (apoyo || r.tipo !== 'ramal') continue;
      let largo = 0;
      for (let i = 1; i < pts.length; i++)
        largo += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * piso.mPorPx;
      if (!(largo > 0)) continue;
      const max = limiteDe('gravedad', r.diametro, r.material);
      const exceso = max !== null && largo > max + 1e-9;
      avisos.push({
        piso: piso.label,
        elemento,
        regla: 'Ramal sin soportes',
        medida: exceso ? largo : null,
        limite: exceso ? max : null,
        detalle:
          'Sin apoyos dibujados en ' +
          largo.toFixed(2) +
          ' m. ' +
          (max === null ? 'Revise diámetro y material.' : 'Compruebe los colgantes del ramal.'),
      });
    }
  }
  const grupos = new Map<string, Nivel[]>();
  for (const [key, n] of niveles) grupos.set(key, [n]);
  const unir = (a: string, b: string) => {
    const primero = grupos.get(a),
      segundo = grupos.get(b);
    if (!primero || !segundo || primero === segundo) return;
    primero.push(...segundo);
    for (const [k, g] of grupos) if (g === segundo) grupos.set(k, primero);
  };
  for (const [key, { mont }] of niveles) {
    for (const ref of [mont.origenId, mont.descargaEnId]) if (ref) unir(key, ref);
    if (mont.copiadoDePlan && mont.copiadoDeId)
      unir(key, mont.copiadoDePlan + '|' + mont.copiadoDeId);
  }
  // Un código repetido en el mismo plano no identifica una columna vertical única.
  const codigos = new Map<string, string[]>();
  for (const [key, { mont }] of niveles) {
    const codigo = mont.code || mont.id;
    if (!codigo) continue;
    const claves = codigos.get(codigo) ?? [];
    claves.push(key);
    codigos.set(codigo, claves);
  }
  for (const claves of codigos.values()) {
    const cadenas = new Set(claves.map((k) => grupos.get(k)!));
    if (cadenas.size < 2) continue;
    const candidatos = [...cadenas].flat();
    if (new Set(candidatos.map((n) => n.piso.planId)).size !== candidatos.length) {
      for (const n of candidatos)
        avisos.push({
          piso: n.piso.label,
          elemento: n.mont.id || 'Montante',
          regla,
          medida: null,
          limite: null,
          detalle: 'Código de montante ambiguo. Verifique la conexión entre pisos.',
        });
      continue;
    }
    for (const k of claves.slice(1)) unir(claves[0], k);
  }
  const limite = SIS_LIMITES.cuatroVias;
  for (const grupo of new Set(grupos.values())) {
    const elemento = grupo[0].mont.code || grupo[0].mont.id || 'Montante';
    const pendiente = (n: Nivel, detalle: string) =>
      avisos.push({ piso: n.piso.label, elemento, regla, medida: null, limite: null, detalle });
    const validos = grupo.filter((n) => n.piso.npt !== null && Number.isFinite(n.piso.npt));
    for (const n of grupo) if (!validos.includes(n)) pendiente(n, 'Falta la cota del piso.');
    validos.sort((a, b) => Number(a.piso.npt) - Number(b.piso.npt));
    const cima = validos.at(-1);
    if (!cima) continue;
    if (validos.length === 1 && grupo.length === 1 && cima.arriostrado)
      pendiente(cima, 'Falta otro nivel para medir la separación vertical.');
    if (!cima.arriostrado)
      pendiente(cima, 'Confirme el arriostramiento superior o la excepción aplicable.');
    let previo = validos[0];
    for (const n of validos.slice(1)) {
      if (!n.arriostrado && !losas && n !== cima) continue;
      const medida = Number(n.piso.npt) - Number(previo.piso.npt);
      if (medida > limite + 1e-9 && validos.length === grupo.length)
        avisos.push({
          piso: n.piso.label,
          elemento,
          regla,
          medida,
          limite,
          detalle: 'Tramo vertical desde ' + previo.piso.label + ' sin restricción intermedia.',
        });
      previo = n;
    }
  }
  return avisos;
}
