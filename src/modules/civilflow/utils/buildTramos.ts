import { capacidadDe } from '../lib/PlanoEngine/nodeTypes.ts';
import { readHydroDrawingSync } from './drawingSync.ts';
import { isLdesvioRamalId } from './associateBajanteAcrossFloors';
import { diamPulgFromLabel } from './diamInchesFromLabel.ts';
import { buscarBajanteConectado } from './tramoConnections.ts';
import { countKey } from './keys.ts';
import { loadPlanTrazos, savePlanTrazos } from '../services/storageService.ts';
import { pisoLbl } from '../constants';
// ponytail: loadPlanTrazos kept for lazy write-back only — read path uses plane.bajantes/ramales directly to avoid second JSON.parse per plane
import type { Tramo } from '../context/tramosReducer';
import { heredadoDeMontante } from './tramoInheritance.ts';
import type { DrawingBajante, DrawingPlane, DrawingRamal, HidroEntry } from './tramoSources.ts';
export { loadSanLlTramos } from './tramoSources.ts';

/** Convierte el dibujo de af (Agua Fria)/ac (Agua Caliente) en tramos para las
 *  tablas: ajusta ini/fin al contador o calentador tocado en cada extremo y crea
 *  el ramal sintético de entrada que falte. Ej: contador en af sin ramal desde RP genera AC-01-<contador> con ini 'RP'. */
export function buildTramos(
  family: string,
  planes: Record<string, DrawingPlane>,
  hidroData: Record<string, HidroEntry>,
  aparatos: Record<string, Record<string, number>>,
) {
  const incoming: Tramo[] = [];

  for (const [key, plane] of Object.entries(planes)) {
    if (!key.startsWith(family + '_')) continue;
    const nivel = parseInt(key.slice(family.length + 1));
    const planId = plane.planoId || '';
    // ponytail: eliminate second loadPlanTrazos+JSON.parse per plane — plane already carries filtered ramales/bajantes from drawingSync
    const drawingBajantes: DrawingBajante[] = (plane.bajantes || []) as DrawingBajante[];

    for (const r of plane.ramales || []) {
      const rId = r.id;
      if (isLdesvioRamalId(rId)) continue;
      let ini = String(r.ini || '');
      let fin = String(r.fin || '');

      if ((family === 'af' || family === 'ac') && drawingBajantes.length > 0) {
        const pts = r.pts || [];
        if (pts.length >= 2) {
          const pStart = pts[0];
          const pEnd = pts[pts.length - 1];
          const floorNum = typeof r.piso === 'number' ? r.piso : parseInt(String(r.piso || nivel));
          const lvlLabel = pisoLbl(floorNum);

          const ctxConexion = {
            bajantes: drawingBajantes,
            lvlLabel,
            ramalId: r.id,
            ramalLabel: r.label,
            pStart,
            pEnd,
          };
          const bStart = buscarBajanteConectado(pStart, ctxConexion);
          const bEnd = buscarBajanteConectado(pEnd, ctxConexion);

          let newIni = r.ini || '';
          let newFin = r.fin || '';

          if (bStart && bEnd) {
            const isStartCont = bStart.tipo === 'contador';
            const isStartMon = bStart.tipo === 'montante';
            const isEndCont = bEnd.tipo === 'contador';
            const isEndMon = bEnd.tipo === 'montante';

            if ((isStartCont && isEndMon) || (isStartMon && isEndCont)) {
              const cont = isStartCont ? bStart : bEnd;
              const mon = isStartMon ? bStart : bEnd;
              newIni = cont.code || cont.id;
              newFin = mon.code || mon.id;
            } else {
              newIni = bStart.code || bStart.id;
              newFin = bEnd.code || bEnd.id;
            }
          } else {
            if (bStart) {
              newIni = bStart.code || bStart.id;
            }
            if (bEnd) {
              newFin = bEnd.code || bEnd.id;
            }
          }

          if (r.ini !== newIni || r.fin !== newFin) {
            r.ini = newIni;
            r.fin = newFin;
            // ponytail: lazy write-back — load full trazos only when correction needed, keep read path free of JSON.parse
            const raw = loadPlanTrazos(String(planId));
            if (raw) {
              let full = raw as unknown as {
                ramales?: DrawingRamal[];
                bajantes?: DrawingBajante[];
              };
              if (typeof full === 'string') {
                try {
                  full = JSON.parse(full as unknown as string);
                } catch {
                  full = null as unknown as typeof full;
                }
              }
              if (full?.ramales) {
                for (const dr of full.ramales) {
                  if (dr.id === r.id) {
                    dr.ini = newIni;
                    dr.fin = newFin;
                    break;
                  }
                }
                savePlanTrazos(String(planId), full);
              }
            }
          }
          ini = newIni;
          fin = newFin;
        }
      }

      const isContador = (s: string) => s.startsWith('CNT') || s.startsWith('cntAF');

      const isAC1 = (() => {
        if (ini.startsWith('RP') || fin.startsWith('RP')) return true;
        if (isContador(fin) && !isContador(ini) && !ini.startsWith('M') && !ini.startsWith('B'))
          return true;
        return false;
      })();
      const isAC2 = (() => {
        if (ini.startsWith('RP') || fin.startsWith('RP')) return false;
        if (isContador(ini)) return true;
        if (isContador(fin) && (ini.startsWith('M') || ini.startsWith('B'))) return true;
        return false;
      })();

      // Leer SIEMPRE la clave propia de este ramal — FixturesPanel escribe fixtures/hidroData
      // anclados a la clave del elemento seleccionado (storageKey = `${net}_${targetId}_${planId}`).
      // Re-mapear la clave de un ramal isAC1 a la del contador aquí hacía leer silenciosamente
      // cualquier dato perdido bajo `af_${cntId}_${planId}` en vez de sus fixtures asignados
      // (UD fantasma).
      const apKey = r._aparatosKey || countKey(family, r.id, planId);
      // Un stub de calentador persistido (AC-01-{calId}, escrito por saveTrazosToDB para que los
      // fixtures del bajante CALENTn sobrevivan) lee su propia clave `ac_AC-01-<calId>_<planId>`
      // del sync, pero el espejo de FixturesPanel pone los conteos bajo `ac_<calId>_<planId>` —
      // fusionar ambos.
      let fixturesMap = aparatos[apKey] || {};
      if (family === 'ac' && r.id.startsWith('AC-01-')) {
        const calId = r.id.slice('AC-01-'.length);
        fixturesMap = {
          ...(aparatos[countKey('af', calId, planId)] || {}),
          ...(aparatos[countKey('ac', calId, planId)] || {}),
          ...fixturesMap,
        };
      }
      const extra = hidroData[apKey] || {};
      const dzLvert = Number(r.lvert ?? r.dz ?? 0);
      incoming.push({
        _key: `${rId}-${planId}`,
        id: rId,
        label: r.label || r.id,
        piso: nivel,
        planId: String(planId),
        _net: r._net || family,
        tipo: r.tipo || 'ramal',
        esBajante: false,
        fixtures: fixturesMap,
        _aparatosKey: apKey,
        accesorios: extra.accesorios || {},
        Lh: extra.Lh || 0,
        Lv: family === 'ac' && (isAC1 || isAC2) ? 0 : dzLvert,
        recibeDe: [],
        descripcion: '',
        ini: ini,
        fin: fin,
        diamDisPulg: diamPulgFromLabel(r.diametro || '') || r.diamPulg || 0,
        diametroOriginal: r.diametro || '',
        material: r.material || '',
        totalL: r.totalL || 0,
        padre: r.padre ?? null,
        _nivelLabel: pisoLbl(
          typeof r.piso === 'number' ? r.piso : parseInt(String(r.piso || nivel)),
        ),
      });
    }

    // Montantes af/ac como filas esBajante (orig. usuario): aparecen en Cálculo UC con
    // todos sus aparatos asociados.
    if (family === 'af' || family === 'ac') {
      for (const b of drawingBajantes) {
        if (b.tipo !== 'montante') continue;
        const apKey =
          (b as unknown as { _aparatosKey?: string })._aparatosKey ||
          countKey(family, b.id, planId);
        // Espejo display (réplica sanitaria): propios + ramales asociados por ini/fin
        // (mains, no tributarios — su carga ya vive plegada en el padre). La Σ vertical
        // usa `fixtures` (propios), así el espejo nunca duplica.
        const propios = aparatos[apKey] || {};
        const codigos = new Set([b.code || '', b.id]);
        // Montante ASOCIADO a otro piso: el LIBRO de herencia es la única fuente (misma
        // doctrina del espejo sanitario: libro si lo hay, si no el agregado del árbol).
        // Sumar además los ramales que lo tocan cuenta DOS veces la misma carga — el ramo
        // que lo alimenta ya la trae — y el montante de destino quedaba con el doble de UC
        // (orig. usuario: el montante debe quedar con los MISMOS aparatos que el de arriba).
        const libro = b.origenId || b.descargaEnId ? heredadoDeMontante(b) : {};
        const agg: Record<string, number> = { ...propios };
        for (const t of incoming) {
          if (Object.keys(libro).length) break;
          if (t.tipo === 'tributario' || t.esBajante) continue;
          const toca =
            (typeof t.ini === 'string' && codigos.has(t.ini)) ||
            (typeof t.fin === 'string' && codigos.has(t.fin));
          if (!toca) continue;
          for (const [k, v] of Object.entries(t.fixtures || {})) agg[k] = (agg[k] || 0) + v;
        }
        // El libro manda: son los aparatos que el piso de arriba dejó en este montante.
        if (Object.keys(libro).length) {
          for (const k of Object.keys(agg)) delete agg[k];
          Object.assign(agg, libro);
        }
        incoming.push({
          fixturesAgg: agg,
          _key: `${b.id}-${planId}`,
          id: b.id,
          label:
            (b as unknown as { label?: string }).label ||
            (b as unknown as { code?: string }).code ||
            b.id,
          piso: nivel,
          planId: String(planId),
          _net: family,
          tipo: 'montante',
          esBajante: true,
          _aparatosKey: apKey,
          fixtures: aparatos[apKey] || {},
          recibeDe: [],
          descripcion: '',
        } as unknown as Tramo);
      }
    }

    if (family === 'af') {
      const contadores = drawingBajantes.filter(
        (b) => b.tipo === 'contador' && (b.net === 'af' || !b.net),
      );
      // Índice de los finales de entrada que VIENEN de una acometida RP: el .some por cada
      // contador era O(contadores × incoming) — con el índice es O(1) por contador.
      // Se actualiza al añadir los ramales que se crean aquí (su `ini` es 'RP').
      const finesDesdeRP = new Set<string>(
        incoming
          .filter((r) => ((r.ini as string) || '').startsWith('RP') || r.ini === 'RP')
          .map((r) => r.fin as string),
      );
      for (const cnt of contadores) {
        const cntId = cnt.code || cnt.id;
        const hasAC1 = finesDesdeRP.has(cntId);
        if (!hasAC1) {
          const rId = `AC-01-${cntId}`;
          const apKey = countKey('af', cntId, planId);
          const extra = hidroData[apKey] || {};
          const pisoCnt =
            typeof cnt.piso === 'number' ? cnt.piso : parseInt(String(cnt.pisoBase || nivel));
          incoming.push({
            _key: `${rId}-${planId}`,
            id: rId,
            piso: isNaN(pisoCnt) ? nivel : pisoCnt,
            planId: String(planId),
            _net: 'af',
            tipo: 'ramal',
            esBajante: false,
            _aparatosKey: apKey,
            fixtures: aparatos[apKey] || {},
            accesorios: extra.accesorios || {},
            Lh: extra.Lh || 0,
            Lv: 0,
            recibeDe: [],
            descripcion: '',
            ini: 'RP',
            fin: cntId,
            diamDisPulg: extra.dNominal ? diamPulgFromLabel(String(extra.dNominal)) : 0,
            diametroOriginal: extra.dNominal ? String(extra.dNominal) : '',
            material: extra.material || '',
            totalL: 0,
            _nivelLabel: pisoLbl(isNaN(pisoCnt) ? nivel : pisoCnt),
          });
          // El ramal recién creado es una acometida RP: su final queda "ocupado" para el
          // siguiente contador (mismo criterio que el .some que esto reemplaza).
          finesDesdeRP.add(cntId);
        }
      }
    } else if (family === 'ac') {
      const calentadores = drawingBajantes.filter(
        (b) => b.tipo === 'calentador' && (b.net === 'ac' || !b.net),
      );
      // Mismo índice para AC: finales de entrada que vienen de un ramal con `ini` = 'AF'.
      const finesDesdeAF = new Set<string>(
        incoming.filter((r) => r.ini === 'AF').map((r) => r.fin as string),
      );
      for (const cal of calentadores) {
        const calId = cal.code || cal.id;
        const hasAC1 = finesDesdeAF.has(calId);
        if (!hasAC1) {
          const rId = `AC-01-${calId}`;
          const apKey = `ac_${calId}_${planId}`;
          // Los fixtures del calentador pueden haberse escrito bajo la clave AF cuando el usuario
          // los asignó anclado a la red AF (ver la regla netId del calentador en FixturesPanel) —
          // fusionar ambos para que nada ya guardado se pierda.
          const calAfKey = `af_${calId}_${planId}`;
          const extra = { ...(hidroData[calAfKey] || {}), ...(hidroData[apKey] || {}) };
          const pisoCal =
            typeof cal.piso === 'number' ? cal.piso : parseInt(String(cal.pisoBase || nivel));
          incoming.push({
            _key: `${rId}-${planId}`,
            id: rId,
            piso: isNaN(pisoCal) ? nivel : pisoCal,
            planId: String(planId),
            _net: 'ac',
            tipo: 'ramal',
            esBajante: false,
            _aparatosKey: apKey,
            fixtures: { ...(aparatos[calAfKey] || {}), ...(aparatos[apKey] || {}) },
            accesorios: extra.accesorios || {},
            Lh: extra.Lh || 0,
            Lv: 0,
            recibeDe: [],
            descripcion: '',
            ini: 'AF',
            fin: calId,
            diamDisPulg: extra.dNominal ? diamPulgFromLabel(String(extra.dNominal)) : 0,
            diametroOriginal: extra.dNominal ? String(extra.dNominal) : '',
            material: extra.material || '',
            totalL: 0,
            _nivelLabel: pisoLbl(isNaN(pisoCal) ? nivel : pisoCal),
            calCapacidad: capacidadDe(cal) || '',
          });
          // El ramal recién creado entra por 'AF': su final queda ocupado para el siguiente
          // calentador (mismo criterio que el .some que esto reemplaza).
          finesDesdeAF.add(calId);
        }
      }
    }
  }
  return incoming;
}

/** Lee los tramos de af (Agua Fria) y ac (Agua Caliente) con accesorios
 *  hidráulicos desde el dibujo sincronizado, delegando en buildTramos.
 *  Ej: devuelve { afIncoming, acIncoming } ya enlazados para las tablas. */
export function loadAfAcTramos() {
  const sync = readHydroDrawingSync();
  const planes = sync.planes as unknown as Record<string, DrawingPlane>;
  const hidroData = (sync.hidroData as Record<string, HidroEntry>) || {};
  const aparatos = (sync.aparatosByTramo as Record<string, Record<string, number>>) || {};

  const afIncoming = buildTramos('af', planes, hidroData, aparatos);
  const acIncoming = buildTramos('ac', planes, hidroData, aparatos);

  return { afIncoming, acIncoming };
}
