/** Mezcla de overrides RCI (Red Contra Incendio): conserva lo amarillo digitado sobre lo gris
 *  recién extraído, emparejando filas por id estable (nunca por nombre ni por posición). Ej:
 *  si el plano reordena los pisos, lo digitado de cada piso sigue a su planId, no a su fila. */

import type {
  PisoRow,
  RciState,
  Red,
  SeccionMontantePiso,
  TuberiaRow,
} from '../../lib/rci/types.ts';
import type { AvisoRci } from './ExtractNetwork.ts';

/** Versión del formato de extracción/mezcla: súbelo cuando cambie la forma del estado gris. */
export const RCI_FORMAT_VERSION = 1;

/** Lo que el dibujo dijo del montante de derivación; null = el dibujo no lo trae (al mezclar
 *  sobrevive lo digitado). Ej: { altDeriv: 2.8 } cuando la Fase 2 escriba altDeriv en el montante. */
export interface MontDibujo {
  /** Material del montante según el dibujo (null si no lo trae). */
  mat: string | null;
  /** Diámetro nominal del montante según el dibujo (null si no lo trae). */
  dn: string | null;
  /** Altura de la derivación del montante (m; null si el dibujo no la trae). */
  altDeriv: number | null;
}

/** Lo que extraerGris produce: el estado gris completo + lo que el dibujo dijo del montante. */
export interface GrisRci {
  /** RciState con la parte gris llena y lo amarillo en vacíos (listo para mezclar o mostrar). */
  estado: RciState;
  /** Datos del montante leídos del dibujo (lo ausente queda null y sobrevive lo digitado). */
  montDibujo: MontDibujo;
  /** Avisos para la UI (piso sin montante conectado, tronco ramificado, ramal flotante…). */
  avisos: AvisoRci[];
}

/** Datos digitados que quedaron sin dueño tras re-exportar (la UI avisa, nunca borra en silencio). */
export interface HuerfanoRci {
  /** Qué era: ramal/tramo de una red, un piso, una red entera o un montante. */
  tipo: 'ramal' | 'tramo' | 'piso' | 'red' | 'montante';
  /** Clave de la red dueña (para ramal/tramo/red). */
  red?: string;
  /** Id estable que tenía (fila `id`, planId del piso o clave de la red). */
  id: string;
  /** Nombre que mostraba (para el mensaje de la UI). */
  nombre: string;
  /** La fila digitada completa, por si la UI quiere rescatarla. */
  fila?: TuberiaRow | PisoRow;
}

/** Resultado de mezclarOverrides: el estado completo (gris fresco + amarillo conservado),
 *  la lista de huérfanos y la versión del formato. */
export interface MezclaRci {
  estado: RciState;
  huerfanos: HuerfanoRci[];
  formatVersion: number;
}

/** Conserva lo digitado: el valor del prev salvo que sea vacío (entonces manda lo gris). */
function siPrev<T>(vPrev: T | undefined, vGris: T): T {
  return vPrev === undefined || vPrev === null || (vPrev as unknown as string) === ''
    ? vGris
    : vPrev;
}

/* Las marcas def/nombre del gris se CONSERVAN tal cual: si no, la tabla Nudos no puede filtrar
 * los definidos (el merge las descartaba y arrastraba claves viejas del prev —E, F, C90C— que
 * el dibujo ya no trae). */
/** Mezcla los nudos de una red: la cota digitada del prev gana en SUS claves y los nudos nuevos
 *  del gris se añaden con la cota del dibujo (la derivación trae altDeriv; los demás, vacíos).
 *  Ej: gris {B:{z:'',def:true,nombre:'ZONA Z'}} + prev B=2.9 y E viejo → {B:{z:2.9,...}} (sin E). */
function mezclarNodos(grises: Red['nodos'], previos: Red['nodos']): NonNullable<Red['nodos']> {
  const g = grises || {};
  const p = previos || {};
  const sal: NonNullable<Red['nodos']> = {};
  for (const k of Object.keys(g))
    sal[k] = {
      z: siPrev(p[k]?.z, g[k].z ?? ''),
      ...(g[k].def !== undefined ? { def: g[k].def } : {}),
      ...(g[k].nombre ? { nombre: g[k].nombre } : {}),
    };
  return sal;
}

/** Id estable de una fila (campo extra `id`); '' si no lo trae (no se puede emparejar por id). */
function idDe(fila: TuberiaRow | PisoRow): string {
  const v = (fila as { id?: unknown }).id;
  return v === undefined || v === null ? '' : String(v);
}

/** Mezcla lo amarillo del prev sobre el gris recién extraído, POR ID ESTABLE (nunca por nombre):
 *  renombrar en el plano no pierde datos y todo id sin dueño se reporta en `huerfanos`. Ej:
 *  mezclarOverrides(gris, prev).estado.redes['7'].ramales[0].fluyen === 3 conserva lo digitado. */
export function mezclarOverrides(gris: GrisRci, prev?: RciState | null): MezclaRci {
  const g = gris.estado;
  const huerfanos: HuerfanoRci[] = [];

  /* Secciones 100% amarillas: si el prev las trae, ganan completas. */
  const est: RciState = {
    revisionLocal: prev?.revisionLocal,
    meta: prev?.meta ?? g.meta,
    local: prev?.local ?? g.local,
    clas: prev?.clas ?? g.clas,
    roc: prev?.roc ?? g.roc,
    tub: prev?.tub ?? g.tub,
    mang: prev?.mang ?? g.mang,
    sp: prev?.sp ?? g.sp,
    bomba: prev?.bomba ?? g.bomba,
    tanque: prev?.tanque ?? g.tanque,
    sia: prev?.sia ?? g.sia,
    inf: prev?.inf ?? g.inf,
    esp: prev?.esp ?? g.esp,
    cmat: prev?.cmat ?? g.cmat,
    auto: prev?.auto,
    notas: prev?.notas ?? g.notas,
    montantes: g.montantes,
    redes: {},
    mont: g.mont,
    /* Ajustes manuales de Leq de la ruta: el mapa del prev sobrevive íntegro (claves por
     * identidad física; una clave sin tramo vivo queda desvinculada, nunca salta a otro). */
    ajustesLeqRuta: prev?.ajustesLeqRuta ?? g.ajustesLeqRuta,
    pisos: { ...g.pisos, rows: [] },
  };

  /* Pisos: el gris manda nombre/NPT; el resto del row digitado sobrevive por planId. */
  const prevPisoPorId = new Map<string, PisoRow>();
  for (const f of prev?.pisos?.rows || []) {
    const pid = (f as { planId?: unknown }).planId;
    if (pid !== undefined && pid !== null) prevPisoPorId.set(String(pid), f);
  }
  const planIdsGris = new Set(g.pisos.rows.map((f) => (f as { planId?: string }).planId || ''));
  const filas: PisoRow[] = g.pisos.rows.map((f) => {
    const pid = (f as { planId?: string }).planId || '';
    const p = prevPisoPorId.get(pid);
    return {
      nombre: f.nombre,
      npt: f.npt,
      planId: pid,
      uso: p?.uso ?? f.uso,
      planta: p?.planta ?? f.planta,
      pisoTipo: p?.pisoTipo ?? f.pisoTipo ?? '',
      almacen: p?.almacen ?? '',
      ...(p?.zonasInicializadas !== undefined ? { zonasInicializadas: p.zonasInicializadas } : {}),
      ...(p?.zonasOmitidas !== undefined ? { zonasOmitidas: p.zonasOmitidas } : {}),
      riesgo: p?.riesgo ?? f.riesgo,
      sistema: p?.sistema ?? f.sistema,
      htecho: p?.htecho ?? '',
      qr: p?.qr ?? f.qr,
      constr: p?.constr ?? f.constr,
      techoIncl: p?.techoIncl ?? f.techoIncl,
      ocultoComb: p?.ocultoComb ?? f.ocultoComb,
      K: p?.K ?? '',
      S: p?.S ?? '',
      L: p?.L ?? '',
      Dmuro: p?.Dmuro ?? '',
      /* Salida: el extractor la propone GRIS ('Sí' con GAB dibujado) pero el desplegable de la
       * tabla es EDITABLE de nuevo (ped. usuario) — el valor digitado sobrevive. */
      salida: p?.salida ?? f.salida,
      montanteId: p?.montanteId ?? f.montanteId,
      tip: p?.tip ?? 'auto',
      vreg: p?.vreg,
      vrp: p?.vrp,
    };
  });
  /* Migración del almacenamiento GLOBAL antiguo: con clas.almacen «Sí» heredado, solo los pisos
   * dueños de fichas quedan «Sí» — el resto «Por definir» (nunca se propaga el Sí global). Los
   * pisos con decisión explícita ('Sí'/'No') se respetan; idempotente en cada extracción. */
  if (prev?.clas?.almacen === 'Sí') {
    const conFichas = new Set(
      (prev.clas.zonasAlmacenamiento ?? []).map((z) => z.piso).filter(Boolean),
    );
    if (conFichas.size)
      for (const fila of filas)
        if (!fila.almacen && conFichas.has(fila.planId || fila.planta)) fila.almacen = 'Sí';
  }
  for (const [pid, f] of prevPisoPorId) {
    if (!planIdsGris.has(pid)) huerfanos.push({ tipo: 'piso', id: pid, nombre: f.nombre, fila: f });
  }
  est.pisos = {
    zBomba: prev?.pisos?.zBomba ?? g.pisos.zBomba,
    activa: prev?.pisos?.activa ?? g.pisos.activa,
    rep: prev?.pisos?.rep ?? {},
    tipoRep: prev?.pisos?.tipoRep,
    estado: prev?.pisos?.estado ?? {},
    gen: prev?.pisos?.gen ?? g.pisos.gen,
    rows: filas,
  };

  /* Redes: geometría gris fresca; lo digitado de cada fila sobrevive por id estable, y las
     claves que la UI edita (raiz/zRam con setRedK, cotas con setZRaiz) conservan el prev. */
  const prevRedes = prev?.redes || {};
  for (const key of Object.keys(g.redes)) {
    const grisRed = g.redes[key];
    const prevRed = prevRedes[key];
    /* La derivación del piso es el MONTE detectado (raíz fresca): la guardada solo se
     * conserva si sigue viva Y sin tramo de salida en el grafo fresco (una derivación con
     * salida no puede ser raíz — el aviso «tiene tramo de salida» la delata). Clave muerta
     * (esquema viejo remapeado, ej. la «D» anterior) o con salida → manda la detección
     * fresca del montante, de donde salen todos los cálculos (ped. usuario). */
    const raizPrev = prevRed?.raiz ?? '';
    const prevTieneSalida =
      (grisRed.tramos || []).some((t) => String(t.de || '') === raizPrev) ||
      (grisRed.ramales || []).some(
        (r) => String(r.nudoEntrada || '') === raizPrev && String(r.con || '') !== raizPrev,
      );
    const raiz =
      raizPrev &&
      !prevTieneSalida &&
      Object.prototype.hasOwnProperty.call(grisRed.nodos || {}, raizPrev)
        ? raizPrev
        : (grisRed.raiz ?? '');
    est.redes[key] = {
      raiz,
      mat: siPrev(prevRed?.mat, grisRed.mat || ''),
      zRam: siPrev(prevRed?.zRam, grisRed.zRam ?? ''),
      nodos: mezclarNodos(grisRed.nodos, prevRed?.nodos),
      ramales: mezclarFilas(
        grisRed.ramales,
        prevRed?.ramales,
        'ramal',
        key,
        huerfanos,
        new Set(grisRed.ramales.map(idDe)),
      ),
      tramos: mezclarFilas(
        grisRed.tramos,
        prevRed?.tramos,
        'tramo',
        key,
        huerfanos,
        new Set(grisRed.tramos.map(idDe)),
      ),
    };
  }
  for (const key of Object.keys(prevRedes)) {
    if (!(key in g.redes)) huerfanos.push({ tipo: 'red', red: key, id: key, nombre: key });
  }

  /* Montantes: lista gris fresca; los del prev sin dueño se reportan. */
  const idsMontGris = new Set(g.montantes.map((m) => m.id));
  for (const m of prev?.montantes || []) {
    if (!idsMontGris.has(m.id)) huerfanos.push({ tipo: 'montante', id: m.id, nombre: m.nombre });
  }

  /* Montante: material/diámetro/altDeriv del dibujo si lo trae; lo demás digitado sobrevive
     (hS, zBase, holgura y el cuarto de bombas son del diseñador). El cuarto se conserva TAL CUAL
     venga del prev, incluida una ausencia intencional ([]); sin prev, el gris. Sin purgas por
     igualdad numérica: una fila real Base→CB con L=5 no se distingue del viejo fixture. */
  const prevMont = prev?.mont;
  const cuartoPrev = prevMont?.cuarto;
  est.mont = {
    mat: gris.montDibujo.mat ?? siPrev(prevMont?.mat, g.mont.mat),
    dn: gris.montDibujo.dn ?? siPrev(prevMont?.dn, g.mont.dn),
    hS: prevMont?.hS ?? g.mont.hS,
    hD: gris.montDibujo.altDeriv ?? siPrev(prevMont?.hD, g.mont.hD),
    zBase: prevMont?.zBase ?? g.mont.zBase,
    holgura: prevMont?.holgura ?? g.mont.holgura,
    cuarto: cuartoPrev ?? g.mont.cuarto,
  };

  /* El plano manda incluso si el diámetro anterior era manual. Solo se conservan
   * secciones previas de pisos vivos sin una sección recién extraída. */
  {
    const clavePisoSec = (s: SeccionMontantePiso): string => `${s.planId}|${s.piso}`;
    const grisSecs = g.seccionesMontante || [];
    const prevSecs = prev?.seccionesMontante || [];
    const mezcladas: SeccionMontantePiso[] = [...grisSecs];
    const pisosConGris = new Set(grisSecs.map(clavePisoSec));
    const planIdsVivos = new Set(g.pisos.rows.map((f) => String(f.planId || '')));
    const nombresVivos = new Set(g.pisos.rows.map((f) => f.nombre));
    for (const s of prevSecs) {
      if (pisosConGris.has(clavePisoSec(s))) continue;
      if (planIdsVivos.has(s.planId) || nombresVivos.has(s.piso)) mezcladas.push(s);
    }
    est.seccionesMontante = mezcladas.length ? mezcladas : undefined;
  }

  return { estado: est, huerfanos, formatVersion: RCI_FORMAT_VERSION };
}

/** Mezcla una lista de filas (ramales o tramos): geometría y nombres del gris; lo digitado del
 *  prev sobrevive por id y su ORDEN manda (el reparto de flujos corre en orden de array). Ej:
 *  fila con fluyen = 3 en el prev conserva 3 aunque el gris la re-extraiga. */
function mezclarFilas(
  grises: TuberiaRow[],
  previas: TuberiaRow[] | undefined,
  tipo: 'ramal' | 'tramo',
  redKey: string,
  huerfanos: HuerfanoRci[],
  idsGris: Set<string>,
): TuberiaRow[] {
  const prevPorId = new Map<string, TuberiaRow>();
  for (const f of previas || []) {
    const id = idDe(f);
    if (id) prevPorId.set(id, f);
    else huerfanos.push({ tipo, red: redKey, id: '', nombre: String(f.nombre || ''), fila: f });
  }
  const grisPorId = new Map<string, TuberiaRow>();
  for (const grisFila of grises) grisPorId.set(idDe(grisFila), grisFila);
  const mezclada = (grisFila: TuberiaRow): TuberiaRow => {
    const p = prevPorId.get(idDe(grisFila));
    /* Accesorios digitados en el modal (accManual): sus conteos ganan sobre los del dibujo. */
    const manual = p?.accManual === true || p?.accManual === 'true';
    if (tipo === 'ramal') {
      return {
        ...grisFila,
        /* Inicio digitado en el dibujo manda (permite borrarlo); el prev solo lo hereda cuando
           el plano todavía no trae el campo. */
        ini: grisFila.ini || siPrev(p?.ini, ''),
        fluyen: siPrev(p?.fluyen, ''),
        dn: grisFila.dn && grisFila.dn !== 'auto' ? grisFila.dn : siPrev(p?.dn, ''),
        mat: grisFila.mat || siPrev(p?.mat, ''),
        S: siPrev(p?.S, ''),
        esp: manual ? (p?.esp ?? '') : grisFila.esp || '',
        leqOtros: siPrev(p?.leqOtros, ''),
        /* Leq manual digitado (0 incluido) sobrevive por id estable, igual que leqOtros. */
        ...(p?.leqManual !== undefined && p?.leqManual !== null ? { leqManual: p.leqManual } : {}),
        mar: siPrev(p?.mar, ''),
        comp: siPrev(p?.comp, ''),
        ret: siPrev(p?.ret, ''),
        troc: siPrev(p?.troc, ''),
        zr: siPrev(p?.zr, ''),
        c45: manual ? siPrev(p?.c45, grisFila.c45) : grisFila.c45,
        c90: manual ? siPrev(p?.c90, grisFila.c90) : grisFila.c90,
        clr: manual ? siPrev(p?.clr, grisFila.clr) : grisFila.clr,
        tee: manual ? siPrev(p?.tee, grisFila.tee) : grisFila.tee,
        accManual: manual ? true : grisFila.accManual,
      };
    }
    /* Tramos: mat/dn editados a mano (dnManual/matManual, los deja setTramo) tienen precedencia
     * sobre el dibujo — el estado hidráulico es la autoridad única. Sin marca, manda el dibujo
     * (gris) como antes. «auto» manual gana sobre un Ø concreto del dibujo. */
    const dnManual = p?.dnManual === true || p?.dnManual === 'true';
    const matManual = p?.matManual === true || p?.matManual === 'true';
    return {
      ...grisFila,
      mat: matManual ? siPrev(p?.mat, grisFila.mat || '') : grisFila.mat || siPrev(p?.mat, ''),
      dn: dnManual
        ? p?.dn || 'auto'
        : grisFila.dn && grisFila.dn !== 'auto'
          ? grisFila.dn
          : siPrev(p?.dn, ''),
      ...(dnManual ? { dnManual: true } : {}),
      ...(matManual ? { matManual: true } : {}),
      esp: manual ? (p?.esp ?? '') : grisFila.esp || '',
      leqOtros: siPrev(p?.leqOtros, ''),
      ...(p?.leqManual !== undefined && p?.leqManual !== null ? { leqManual: p.leqManual } : {}),
      mar: siPrev(p?.mar, ''),
      comp: siPrev(p?.comp, ''),
      ret: siPrev(p?.ret, ''),
      c45: manual ? siPrev(p?.c45, grisFila.c45) : grisFila.c45,
      c90: manual ? siPrev(p?.c90, grisFila.c90) : grisFila.c90,
      clr: manual ? siPrev(p?.clr, grisFila.clr) : grisFila.clr,
      tee: manual ? siPrev(p?.tee, grisFila.tee) : grisFila.tee,
      accManual: manual ? true : grisFila.accManual,
    };
  };
  const salidas: TuberiaRow[] = [];
  for (const [id] of prevPorId) {
    const grisFila = grisPorId.get(id);
    if (grisFila) salidas.push(mezclada(grisFila));
  }
  for (const grisFila of grises) {
    if (!prevPorId.has(idDe(grisFila))) salidas.push(mezclada(grisFila));
  }
  for (const [id, f] of prevPorId) {
    if (!idsGris.has(id))
      huerfanos.push({ tipo, red: redKey, id, nombre: String(f.nombre || ''), fila: f });
  }
  return salidas;
}
