import { NETS, initNetCounts } from './PlanoState.ts';
import type { IPlanoEngineCore } from './PlanoState.ts';
import { invalidarIndiceGeometria } from './renderers/frameIndex.ts';
import { claveBajante, dedupPorClave } from '../../utils/bajanteLocal.ts';
import { propagarSanDiametroAguasAbajo } from './drawingFlow.ts';
import { direccionBajaPermitida } from './directionRules.ts';
import { dedupPorId, mergeBajanteDedup, prepararDatosPlano } from './normalizePlanData.ts';

export { dedupPorId, mergeBajanteDedup } from './normalizePlanData.ts';

/** Formato de guardado de un piso para localStorage y BD (Base de Datos): scaleM (escala metros por pixel), red activa y colecciones; v fija esquema (hoy 6 si serializeWork no trae workVersion).
 * Ej: {v:6, scaleM:0.5, activeNet:'af', ramales:[...]}. */

export interface PlanoWorkData {
  v: number;
  ts?: number;
  scaleM: number;
  definedScaleM: number;
  activeNet: string;
  /** Cámara guardada (zoom/offX/offY) sin consumidor: applyWorkData no la restaura (entrada siempre bbox-fit) y serializeWork ya no la escribe; queda por filas viejas en BD (Base de Datos).
   * Ej: doc viejo con zoom:2 → al cargar se ignora y se reencuadra el contenido. */
  zoom?: number;
  offX?: number;
  offY?: number;
  /** Tamaño de la lámina en píxeles de plano con el que se calibró la cámara, para detectar al reabrir que ya no encaja y reencuadrar.
   * Ej: guardado pageW=2000 y lámina actual de 1000 → cámara vieja no sirve tal cual. */
  pageW?: number;
  pageH?: number;
  lineWidth?: number;
  nets: { id: string; col: string }[];
  ramales: unknown[];
  dims: unknown[];
  textAnnots: unknown[];
  bajantes: unknown[];
  areas: unknown[];
  nptLevels: unknown[];
  guideLines?: unknown[];
  // Los "fantasmas" entre pisos (marcadores del bajante que viene del piso de arriba) pueden
  // escribirse en un piso distinto al que está abierto. Si al cargar este piso no se vuelven a
  // leer, el siguiente autoguardado (que sobreescribe TODO el storage del piso) los borraría sin
  // querer — por eso se incluyen aquí, tanto al leer como al escribir.
  crossFloorGhosts?: unknown[];
}

/** Cambia la escala del documento (scaleM, la escala metros por pixel) y reescala TODO el dibujo
 *  para que los elementos queden en el mismo punto FÍSICO del edificio: si cambias de 1:100 a
 *  1:50, una columna que estaba a 3 m sigue a 3 m. Opcionalmente ancla el giro a un punto. */
export function rebasarEscalaTrazos(
  data: PlanoWorkData,
  toScale: number,
  ancla?: { x_px: number; y_px: number } | null,
): void {
  const fromScale = data.scaleM || 0.5;
  if (!toScale || Math.abs(fromScale - toScale) < 1e-9) return;
  const f = fromScale / toScale;
  const ax = ancla?.x_px ?? 0;
  const ay = ancla?.y_px ?? 0;
  // 6 decimales de plane-px ≈ submicrón: estabiliza float sin pérdida práctica.
  const n = (v: number): number => +(v * f).toFixed(6); // relativo (deltas/offsets)
  const nx = (v: number): number => +(ax + (v - ax) * f).toFixed(6); // absoluto x
  const ny = (v: number): number => +(ay + (v - ay) * f).toFixed(6); // absoluto y
  const pt2 = (p: number[]): number[] => [nx(p[0]), ny(p[1])];
  const escPtLista = (obj: unknown, campo: string): void => {
    const o = obj as Record<string, unknown>;
    const pts = o[campo];
    if (Array.isArray(pts)) o[campo] = (pts as number[][]).map(pt2);
  };
  for (const r of (data.ramales || []) as Record<string, unknown>[]) {
    escPtLista(r, 'pts');
    if (typeof r.labelX === 'number') r.labelX = nx(r.labelX);
    if (typeof r.labelY === 'number') r.labelY = ny(r.labelY);
  }
  for (const b of (data.bajantes || []) as Record<string, unknown>[]) {
    if (typeof b.x === 'number') b.x = nx(b.x);
    if (typeof b.y === 'number') b.y = ny(b.y);
    if (typeof b.labelX === 'number') b.labelX = nx(b.labelX);
    if (typeof b.labelY === 'number') b.labelY = ny(b.labelY);
    const desp = b.desplazamientos as Record<string, { dx?: number; dy?: number }> | undefined;
    if (desp) {
      for (const d of Object.values(desp)) {
        if (typeof d.dx === 'number') d.dx = n(d.dx);
        if (typeof d.dy === 'number') d.dy = n(d.dy);
      }
    }
    // Etiquetas arrastradas del fantasma/anillo por nivel (px de plano — sin esto quedaban
    // descolgadas de su marcador tras un re-base).
    const gd = b.ghostData as Record<string, { labelX?: number; labelY?: number }> | undefined;
    if (gd) {
      for (const g of Object.values(gd)) {
        if (g && typeof g.labelX === 'number') g.labelX = nx(g.labelX);
        if (g && typeof g.labelY === 'number') g.labelY = ny(g.labelY);
      }
    }
  }
  for (const a of (data.areas || []) as Record<string, unknown>[]) {
    escPtLista(a, 'pts');
    if (typeof a.labelX === 'number') a.labelX = nx(a.labelX);
    if (typeof a.labelY === 'number') a.labelY = ny(a.labelY);
  }
  for (const d of (data.dims || []) as Record<string, unknown>[]) {
    if (typeof d.x1 === 'number') d.x1 = nx(d.x1);
    if (typeof d.y1 === 'number') d.y1 = ny(d.y1);
    if (typeof d.x2 === 'number') d.x2 = nx(d.x2);
    if (typeof d.y2 === 'number') d.y2 = ny(d.y2);
    // Etiqueta arrastrada de la cota (px de plano — sin esto quedaba descolgada del segmento).
    if (typeof d.lblX === 'number') d.lblX = nx(d.lblX);
    if (typeof d.lblY === 'number') d.lblY = ny(d.lblY);
    // d.L (metros reales) intacto: px escala ×f y la escala ÷f — la distancia real no cambia.
  }
  for (const t of (data.textAnnots || []) as Record<string, unknown>[]) {
    if (typeof t.x === 'number') t.x = nx(t.x);
    if (typeof t.y === 'number') t.y = ny(t.y);
    // Offset relativo al punto de la anotación: escala puro, sin ancla.
    if (typeof t.lblOffX === 'number') t.lblOffX = n(t.lblOffX);
    if (typeof t.lblOffY === 'number') t.lblOffY = n(t.lblOffY);
  }
  for (const g of (data.guideLines || []) as Record<string, unknown>[]) {
    escPtLista(g, 'pts');
  }
  // Marcadores de asociación entre pisos: px de plano propios — sin esto quedaban corridos
  // tras un re-base (la geometría se movía y ellos no).
  for (const g of (data.crossFloorGhosts || []) as Record<string, unknown>[]) {
    if (typeof g.x === 'number') g.x = nx(g.x);
    if (typeof g.y === 'number') g.y = ny(g.y);
  }
  data.scaleM = toScale;
}

/** Serializa el motor a PlanoWorkData para autosave/BD (Base de Datos): quita cachés de render y deduplica bajantes por id|pisoBase, porque el id solo es único dentro de un piso.
 * Ej: motor con _labelBox en un ramal y dos bajantes id 'B1' en pisoBase distinto → sale sin _labelBox y conserva ambos bajantes. */
export function serializeWork(engine: {
  scaleM: number;
  definedScaleM: number;
  workVersion?: number;
  activeNet: string;
  pageW?: number;
  pageH?: number;
  lineWidthScale: number;
  ramales: unknown[];
  dims: unknown[];
  textAnnots: unknown[];
  bajantes: unknown[];
  areas: unknown[];
  nptLevels: unknown[];
  crossFloorGhosts: unknown[];
  guideLines: unknown[];
}): PlanoWorkData {
  // Strip de cachés de render (`_labelBox`, `_circ`): se recalculan por render y dominaban el
  // JSON (la cuota de localStorage congelaba la caché del piso — orig. usuario piso 2). Copia
  // superficial solo del elemento con cachés; el resto sigue por referencia.
  const stripRenderCache = (arr: unknown[] | undefined): unknown[] =>
    (arr ?? []).map((el) => {
      if (!el || typeof el !== 'object') return el;
      // _canalBox: caché de broadphase del canal — su JSDoc promete caché de render; sin
      // tirarlo viajaba stale al JSON/BD (ronda 9 F10).
      if (
        !('_labelBox' in el) &&
        !('_circ' in el) &&
        !('_canalBox' in el) &&
        !('_etiquetaBoxIni' in el) &&
        !('_etiquetaBoxFin' in el)
      )
        return el;
      const cp = { ...(el as Record<string, unknown>) };
      delete cp._labelBox;
      delete cp._circ;
      delete cp._canalBox;
      delete cp._etiquetaBoxIni;
      delete cp._etiquetaBoxFin;
      return cp;
    });
  return {
    v: engine.workVersion ?? 6,
    scaleM: engine.scaleM,
    definedScaleM: engine.definedScaleM,
    activeNet: engine.activeNet,
    pageW: engine.pageW,
    pageH: engine.pageH,
    lineWidth: engine.lineWidthScale,
    nets: NETS.map((n) => ({ id: n.id, col: n.col })),
    ramales: dedupPorId(stripRenderCache(engine.ramales)),
    dims: dedupPorId(stripRenderCache(engine.dims)),
    textAnnots: dedupPorId(stripRenderCache(engine.textAnnots)),
    // Los bajantes se deduplican por id|pisoBase, NO solo por id: el id SOLO es único dentro
    // de un piso (el motor guarda el bajante real del piso abierto y la proyección de otro
    // piso con el MISMO id). Con dedup por id ganaba la última copia — la proyección — y el
    // autosave escribía su geometría, y `saveTrazosToDB` subía ese error a Supabase.
    bajantes: dedupPorClave(
      stripRenderCache(engine.bajantes) as { id?: string; pisoBase?: string }[],
      claveBajante,
      mergeBajanteDedup,
    ),
    areas: dedupPorId(stripRenderCache(engine.areas)),
    nptLevels: engine.nptLevels,
    crossFloorGhosts: engine.crossFloorGhosts,
    guideLines: dedupPorId(stripRenderCache(engine.guideLines)),
  };
}

/** Carga un PlanoWorkData en el motor al abrir piso: reemplaza colecciones, scaleM (escala metros por pixel), red activa y niveles npt (nivel de piso topografico), y deja fantasmas entrepisos ya enriquecidos.
 * Ej: applyWorkData(engine,{v:6,scaleM:0.5,activeNet:'af',ramales:[...]}) → motor con esas colecciones, selId=null y render() llamado. */
export function applyWorkData(
  engine: {
    scaleM: number;
    definedScaleM: number;
    activeNet: string;
    lineWidthScale?: number;
    ramales: unknown[];
    dims: unknown[];
    textAnnots: unknown[];
    bajantes: unknown[];
    areas: unknown[];
    nptLevels: unknown[];
    crossFloorGhosts: unknown[];
    guideLines: unknown[];
    selId: string | null;
    activeRamal: unknown;
    activeArea: unknown;
    _netCounts: Record<string, { ramal: number; tributario: number }>;
    _dirty: boolean;
    render: () => void;
    [key: string]: unknown;
  },
  d: PlanoWorkData,
) {
  engine.scaleM = d.scaleM || 0.5;
  engine.definedScaleM = d.definedScaleM || 0;
  engine.workVersion = d.v ?? 6;
  engine.activeNet = d.activeNet || 'af';
  // Cámara NO se restaura: la doctrina de entrada es "siempre bbox-fit" (reEncuadrarContenido
  // corre justo después de cada loadWork) — restaurar el zoom/offX/offY guardados era un
  // vestigio que mostraba la cámara VIEJA un frame antes del salto a la nueva (el reacomodo,
  // orig. usuario). El guardado de cámara sigue en el doc (save) por si se quiere volver a
  // restaurarla; aquí no manda.
  engine.lineWidthScale = d.lineWidth && d.lineWidth > 0 ? d.lineWidth : 1;
  // Preparación previa al montaje (normalizePlanData.ts): deduplicación primero — sobre los
  // bajantes CRUDOS, antes de normalizar tipo (H-13) — y sanado legado de canal.
  const prep = prepararDatosPlano(d);
  engine.ramales = prep.ramales;
  engine.dims = prep.dims;
  engine.textAnnots = prep.textAnnots;
  engine.bajantes = prep.bajantes;
  engine.areas = prep.areas;
  engine.nptLevels = prep.nptLevels;
  // PUNTO 9: barrido de carga — ningún bajante del ÚLTIMO nivel inferior persiste con
  // direccion 'baja' (coerce a 'continua' + una sola alerta).
  {
    /* Montante RCI: dirección SIEMPRE 'sube' — se corrige al cargar cualquier valor guardado,
     * incluida la dirección por nivel de cada fantasma entre pisos (ghostData). */
    for (const b of engine.bajantes as Array<{
      direccion?: string;
      tipo?: string;
      net?: string;
      ghostData?: Record<string, { direccion?: string }>;
    }>) {
      if (b.tipo === 'montante' && b.net === 'rci') {
        b.direccion = 'sube';
        if (b.ghostData) {
          for (const nivel of Object.values(b.ghostData)) {
            if (nivel) nivel.direccion = 'sube';
          }
        }
      }
    }
    let invalidos = 0;
    for (const b of engine.bajantes as Array<{
      direccion?: string;
      nptBase?: number;
      tipo?: string;
    }>) {
      if (b.direccion !== 'baja' || b.tipo === 'montante') continue;
      if (!direccionBajaPermitida(engine, b)) {
        b.direccion = 'continua';
        invalidos++;
      }
    }
    const alerta = (engine as { triggerAlert?: (t: string, m: string) => void }).triggerAlert;
    if (invalidos && alerta)
      alerta(
        'Dirección inválida corregida',
        `${invalidos} bajante(s) del último nivel del proyecto tenían dirección "baja" (no hay piso debajo) y fueron corregidos a "continua".`,
      );
  }
  // Fantasmas entre pisos se cargan tal cual: son el AVISO del enlace de asociación. Los
  // residuales de bajantes copiados se limpian al copiar (copyDrawingFromPlan), no aquí.
  engine.crossFloorGhosts = prep.crossFloorGhosts;
  engine.guideLines = prep.guideLines;
  // Retro-propagación de diámetros al cargar (orig. usuario): dibujos guardados ANTES de que
  // existiera la propagación quedaron con receptores vacíos/menores aunque sus llegadores ya
  // tenían diámetro (RS1 4" + RS2 2" → RS3 vacío). Cada trazo con diámetro propaga su mayor;
  // la compuerta "todos asignados" y el nunca-bajar hacen que la pasada converja al estado
  // que habría quedado si la propagación hubiera estado activa al asignar.
  {
    const sanLl = (
      engine.ramales as Array<{
        id: string;
        net?: string;
        diametro?: string;
        pts?: number[][];
      }>
    ).filter((r) => (r.net === 'san' || r.net === 'll') && r.diametro);
    for (const r of sanLl) {
      propagarSanDiametroAguasAbajo(
        engine.ramales as unknown as Parameters<typeof propagarSanDiametroAguasAbajo>[0],
        r.id,
        engine.bajantes as unknown as Array<{ recibeDeIds?: string[]; alimentaIds?: string[] }>,
      );
    }
  }
  engine.selId = null;
  engine.activeRamal = null;
  engine.activeArea = null;
  initNetCounts(engine);
  for (const r of engine.ramales as Array<{
    net?: string;
    tipo?: string;
    id?: string;
    label?: string;
  }>) {
    const net = NETS.find((n) => n.id === r.net);
    if (net && r.tipo !== 'tributario') {
      const re = new RegExp('^' + net.lbl + '(\\d+)$');
      // Un Ldesvio tiene id `LD_...` pero label de ramal real (p. ej. "RS2") — el consecutivo
      // debe seguir contándolo, o un ramal manual nuevo chocaría con su label.
      const m = r.id?.match(re) || r.label?.match(re);
      if (m) {
        const n = parseInt(m[1], 10);
        const counts = engine._netCounts[r.net!] as unknown as Record<string, number> | undefined;
        if (n > (counts?.[r.tipo!] || 0)) {
          if (!engine._netCounts[r.net!]) engine._netCounts[r.net!] = { ramal: 0, tributario: 0 };
          (engine._netCounts[r.net!] as unknown as Record<string, number>)[r.tipo!] = n;
        }
      }
    }
    if (net && r.tipo === 'tributario') {
      const m = (r.label || r.id || '').match(/^T(\d+)/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > engine._netCounts[net.id].tributario) engine._netCounts[net.id].tributario = n;
      }
    }
  }
  engine._dirty = false;
  // La carga REEMPLAZÓ todo (otro piso, otro proyecto): el índice 2D del frame anterior
  // serviría los puntos de conexión de la geometría ya muerta. La revisión sube aquí y NO
  // por markDirty — una carga no es una edición (no autoguarda ni guarda snapshot).
  invalidarIndiceGeometria(engine as unknown as IPlanoEngineCore);
  engine.render();
}
