import { bajRDe } from '../lib/PlanoEngine/nodeTypes.ts';
import { splitPtr, countKey } from './keys.ts';
import { readSanDrawingSync } from './drawingSync.ts';
import { isLdesvioRamalId } from './associateBajanteAcrossFloors';
import { pisoCorto } from '../constants';
import type { Tramo } from '../context/tramosReducer';

export interface DrawingRamal {
  id: string;
  label?: string;
  ini?: string;
  fin?: string;
  pts?: number[][];
  piso?: number | string;
  tipo?: string;
  net?: string;
  _net?: string;
  diametro?: string;
  diamPulg?: number;
  material?: string;
  totalL?: number;
  lvert?: string | number;
  dz?: string | number;
  _aparatosKey?: string;
  padre?: string | null;
  caudal?: number;
  maning?: number;
  pendiente?: number;
  accesorioInicio?: string;
  accesorioFin?: string;
  diametroInicio?: string;
  diametroFin?: string;
  descargaEnId?: string | null;
  recibeDeIds?: string[];
  esCanalId?: string | null;
}

export interface DrawingBajante {
  id: string;
  code?: string;
  tipo?: string;
  net?: string;
  _net?: string;
  x: number;
  y: number;
  piso?: number | string;
  pisoBase?: string | number;
  pisoCima?: string | number;
  desplazamientos?: Record<string, { dx?: number; dy?: number }>;
  recibeDeIds?: string[];
  ini?: string;
  fin?: string;
  capacidad?: string;
  diamPulg?: number;
  area_m2?: number;
  bajR?: number;
  bajLong?: number;
  bajFDarcy?: number;
  ventDprop?: number;
  maning?: number;
  descargaEnId?: string | null;
  /** Enlace con otro piso: puntero `<planId>|<bajanteId>` al del origen, para saber de qué piso viene la carga heredada. Ej: `origenId: 'p1|BAN1'`. */
  origenId?: string | null;
  /** Libro de herencia del montante: conteos por pieza que el piso de arriba dejó aplicados, para reutilizar esa carga sin volver a sumar ramales asociados. Ej: `ucAplicado: { p1: { ino: 2 } }`. */
  ucAplicado?: Record<string, Record<string, number>>;
  _aparatosKey?: string;
}

export interface DrawingPlane {
  planoId?: string | number;
  ramales?: DrawingRamal[];
  bajantes?: DrawingBajante[];
}

export interface HidroEntry {
  accesorios?: Record<string, number>;
  Lh?: number;
  dNominal?: string | number;
  material?: string;
}

/** Lee los tramos dibujados de san (Sanitaria) y ll (Lluvias) ya sincronizados,
 *  separándolos por red y excluyendo ventilación, canales y desvíos entre pisos,
 *  para alimentar las tablas de descarga sin mezclarlos. Ej: devuelve { sanIncoming, llIncoming } según la red de cada elemento. */
export function loadSanLlTramos() {
  const sync = readSanDrawingSync();
  const planes = sync.planes as unknown as Record<string, DrawingPlane>;
  const sanIncoming: Tramo[] = [];
  const llIncoming: Tramo[] = [];
  const tribIds = new Set<string>();
  for (const [nivel, plane] of Object.entries(planes)) {
    const planId = plane.planoId || nivel;
    for (const r of plane.ramales || []) {
      if (r.tipo === 'tributario') tribIds.add(`${r.id}-${planId}`);
    }
    // Piso desde el VALOR (la clave incluye planId y ya no es parseable como nivel).
    const piso = parseInt(String((plane as { nivel?: string }).nivel ?? nivel));
    const fmtNivel = (v: unknown): string => {
      const n = Number(v);
      if (!isNaN(n)) return pisoCorto(n);
      return String(v ?? '');
    };
    const venRamales = (plane.ramales || []).filter((r) => r._net === 'vent' || r.net === 'vent');
    const venMap = new Map<string, { diametro: string; rId: string; rPlanId: string | number }>();
    for (const vr of venRamales) {
      if (vr.descargaEnId) {
        const parts = splitPtr(vr.descargaEnId, String(planId));
        if (parts[0] === String(planId))
          venMap.set(parts[1], { diametro: vr.diametro || '', rId: vr.id, rPlanId: planId });
      }
    }

    for (const r of plane.ramales || []) {
      if (r._net === 'vent' || r.net === 'vent') continue;
      if (isLdesvioRamalId(r.id)) continue;
      // Ramal de canal (orig. usuario): NO es un ramal de diseño — nace de un canal y su
      // diámetro espeja al bajante asociado. Excluido de las tablas (como el conector
      // automático que reemplaza); su codo 90° baja sí cuenta vía accesorioInicio.
      if (r.esCanalId) continue;
      const apKey = r._aparatosKey || countKey(r._net || 'san', r.id, planId);
      const tramo: Tramo = {
        _key: `${r.id}-${planId}`,
        id: r.id,
        piso,
        planId: String(planId),
        _nivelLabel: fmtNivel(r.piso || nivel),
        _net: r._net || r.net || '',
        tipo: r.tipo || 'ramal',
        _aparatosKey: apKey,
        fixtures:
          (sync.aparatosByTramo as Record<string, Record<string, number>> | undefined)?.[apKey] ||
          {},
        recibeDe: [],
        esBajante: false,
        descripcion: '',
        ini: r.ini || '',
        fin: r.fin || '',
        diamDisPulg: r.diamPulg || 0,
        totalL: r.totalL || 0,
        nmaning: r.maning ?? 0,
        sPercent: r.pendiente ?? 0,
        bajR: 7 / 24,
        bajLong: 5,
        bajFDarcy: 0.025,
        bajDprop: 0,
        ventDprop: 0,
        ventRamalKey: null,
        label: r.label || r.id,
        diametro: r.diametro || '',
        diamPulg: r.diamPulg || 0,
        accesorioInicio: r.accesorioInicio || '',
        accesorioFin: r.accesorioFin || '',
        diametroInicio: r.diametroInicio || '',
        diametroFin: r.diametroFin || '',
        caudal: r.caudal ?? undefined,
        padre: r.padre ?? null,
        padreTributarioLabel: r.padre
          ? (plane.ramales || []).find((pr) => pr.id === r.padre)?.label || r.padre
          : null,
      };
      if (r._net === 'll') {
        llIncoming.push({ ...tramo, desde: r.ini || '', hasta: r.fin || '' });
      } else {
        sanIncoming.push(tramo);
      }
    }
    for (const b of plane.bajantes || []) {
      // Ventilación y canales no pertenecen a descarga sanitaria
      if (b._net === 'vent' || b.net === 'vent') continue;
      // Los glifos de canal (tipo:'canal') viven en su propia tabla (canalesLlAuto lee
      // drawnCanalGlyphs directo de storage) — excluirlos aquí evita que aparezcan como
      // bajantes en la tabla de chequeo de bajantes de aguas lluvias.
      if (b.tipo === 'canal') continue;
      const apKey = b._aparatosKey || countKey(b._net || 'san', b.id, planId);

      let ventData = venMap.get(b.id);
      if (!ventData) {
        const cVent = venRamales.find(
          (vr) =>
            vr.ini === b.id || vr.fin === b.id || (b.recibeDeIds && b.recibeDeIds.includes(vr.id)),
        );
        if (cVent) ventData = { diametro: cVent.diametro || '', rId: cVent.id, rPlanId: planId };
      }

      const ventRamalDiam = ventData && ventData.diametro ? parseFloat(ventData.diametro) : 0;
      const ventRamalKey = ventData ? `${ventData.rId}-${ventData.rPlanId}` : null;
      const tramo: Tramo = {
        _key: `${b.id}-${planId}`,
        id: b.id,
        piso,
        planId: String(planId),
        _nivelLabel: fmtNivel(b.piso || nivel),
        _net: b._net || b.net || '',
        tipo: 'bajante',
        _aparatosKey: apKey,
        fixtures:
          (sync.aparatosByTramo as Record<string, Record<string, number>> | undefined)?.[apKey] ||
          {},
        recibeDe: [],
        esBajante: true,
        descripcion: '',
        diamDisPulg: b.diamPulg || 0,
        nmaning: b.maning ?? 0,
        sPercent: 0,
        bajR: bajRDe(b) ?? 7 / 24,
        bajLong: b.bajLong ?? 5,
        bajFDarcy: b.bajFDarcy ?? 0.025,
        bajDprop: b.diamPulg || 0,
        ventDprop: b.ventDprop ?? 0,
        ventRamalDiamPulg: ventRamalDiam,
        ventRamalKey,
        recibeDeIds: b.recibeDeIds || [],
        descargaEnId: b.descargaEnId || null,
        area_m2: b.area_m2 || 0,
        pisoBase: (b.pisoBase || '') as unknown as number,
        pisoCima: (b.pisoCima || '') as unknown as number,
        code: b.code || b.id,
      };
      if (b._net === 'll') {
        llIncoming.push({ ...tramo, desde: b.ini || '', hasta: b.fin || '' });
      } else {
        sanIncoming.push(tramo);
      }
    }
  }
  return { sanIncoming, llIncoming };
}
