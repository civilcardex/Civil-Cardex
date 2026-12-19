// Secciones SUELTAS de un piso RCI (Red Contra Incendio): entre intersecciones DEFINIDAS por
// el usuario (nombre propio en la punta que apoya), cada pieza sale como fila T/R sin tocar
// la red ya conectada. Ej: vertical con fin='TEE-2' sobre horizontal suelto → corte en TEE-2.
import type { TuberiaRow } from '../../../lib/rci/types.ts';
import type { RawElement } from '../../drawingSyncTypes.ts';
import {
  TOL_PUNTO,
  esDerivFinal,
  masCercanoEnPolilinea,
  tolContactoDe,
  totalPxDe,
} from './puras.ts';
import type { Punto, TrazoDib } from './types.ts';
import { asignarClavesSueltas, clusterizarHits, letraDeCluster } from './looseClusters.ts';
import { filasDeSeccionesSueltas } from './looseRows.ts';
import { numerosRociadorEn } from './sprinklerNumbers.ts';

/** Entradas vivas de la pasada de sueltos: red conectada, registros de claves y numeradores. */
export interface ArgsSeccionesSueltas {
  trazos: readonly TrazoDib[];
  enTronco: ReadonlySet<number>;
  enConector: ReadonlySet<number>;
  conexiones: ReadonlyMap<number, unknown>;
  nombrePropioDe: (el: RawElement, esIni: boolean) => string;
  nudos: ReadonlyArray<{ letra: string; nombre?: string; pos: number }>;
  puntoTroncoEn: (pos: number) => Punto | null;
  clavePorNombre: ReadonlyMap<string, { clave: string; punto: Punto }>;
  registrosContacto: ReadonlyArray<{ nombre: string; clave: string; punto: Punto }>;
  clavesUsadas: Set<string>;
  nextAutoClave: () => string;
  letraDeriv: string;
  totalTronco: number;
  letrasDePos: ReadonlyMap<string, string>;
  conDe: ReadonlyMap<number, string>;
  tramosRows: TuberiaRow[];
  ramalesRows: TuberiaRow[];
  aristaDeFilaEntera: ReadonlyMap<TuberiaRow, { de: string; a: string }>;
  registrarAristaTramo: (row: TuberiaRow) => void;
  registrarAristaRamal: (row: TuberiaRow) => { de: string; a: string };
  textoExtremo: (el: RawElement, esIni: boolean) => string;
  asignadosPorTrazo: ReadonlyMap<number, ReadonlyMap<number, number>>;
  nombreTDe: (rotuloTrazo: string) => string;
  nombreR: () => string;
  /** Códigos especiales del catálogo del proyecto (H-02). */
  codigosEsp?: ReadonlySet<string>;
}

/**
 * Agrupa las piezas desconectadas y emite sus secciones, mutando en sitio las filas vivas.
 * @param args - Trazos, tronco, registros de claves y filas/aristas ya conectadas.
 * @returns Registro clave→nombre de los nudos definidos entre sueltos (solo lectura posterior).
 * Ej: procesarSeccionesSueltas(args) → nudosSueltos vacío si ningún suelto tiene tee definida.
 */
export function procesarSeccionesSueltas(args: ArgsSeccionesSueltas): Map<string, string> {
  const {
    trazos,
    enTronco,
    enConector,
    conexiones,
    nombrePropioDe,
    nudos,
    puntoTroncoEn,
    clavePorNombre,
    registrosContacto,
    clavesUsadas,
    nextAutoClave,
    letraDeriv,
    totalTronco,
    letrasDePos,
    conDe,
    tramosRows,
    ramalesRows,
    aristaDeFilaEntera,
    registrarAristaTramo,
    registrarAristaRamal,
    textoExtremo,
    asignadosPorTrazo,
    nombreTDe,
    nombreR,
  } = args;

  /* ── SUELTOS: secciones entre intersecciones DEFINIDAS ───────────────────────────────
   * Un tramo es la sección entre dos intersecciones de ramales y un nudo es cada
   * intersección DEFINIDA POR EL USUARIO con nombre propio (ini/fin digitado en la punta
   * que apoya): sin nombre propio NO hay nudo, ni letra en Nudos, ni corte en el trazo
   * anfitrión — primero se define el nudo, si no, no se muestra nada (ped. usuario
   * 2026-12-09; el extractor ya no inventa la serie D, E, F… para los sueltos). Las
   * intersecciones son solo TEES: el extremo de un trazo apoyado sobre el cuerpo de otro
   * (un cruce en X interior-interior NO crea nudo). Los trazos fuera de la red principal
   * se cortan solo en sus tees DEFINIDAS: cada sección sale como fila T (sinConexion:
   * computeRed la exporta sin calcularla). La red ya conectada no se toca. Ej: vertical
   * que apoya su punta (fin='TEE-2') sobre un ramal horizontal suelto → el horizontal se
   * corta en 2 secciones en el nudo TEE-2; el mismo apoyo sin fin digitado no corta nada. */
  const nudosSueltos = new Map<string, string>();
  const grupoSuelto = trazos.filter(
    (t) =>
      !enTronco.has(t.orden) &&
      !enConector.has(t.orden) &&
      !conexiones.has(t.orden) &&
      !esDerivFinal(t.el),
  );
  if (grupoSuelto.length) {
    /* nombre = nombre PROPIO digitado en la punta que apoya (ini/fin); '' si el usuario
     * no definió nombre ahí — esa intersección no llega a nudo (abajo). */
    type Hit = { t: TrazoDib; frac: number; punto: Punto; nombre: string };
    const hits: Hit[] = [];
    const registrar = (t: TrazoDib, frac: number, punto: Punto, nombre = ''): void => {
      hits.push({ t, frac: Math.max(0, Math.min(1, frac)), punto, nombre });
    };
    for (let i = 0; i < grupoSuelto.length; i++) {
      const A = grupoSuelto[i];
      const ptsA = A.el.pts || [];
      for (let j = i + 1; j < grupoSuelto.length; j++) {
        const B = grupoSuelto[j];
        const ptsB = B.el.pts || [];
        /* Extremo sobre el cuerpo del otro (tee dibujada): el punto del extremo manda.
         * Tolerancia de contacto en metros del trazo (0,10 m): a escala de plano real la
         * punta puede quedar a pocos px del cuerpo y aun así estar apoyada. */
        const tolHit = Math.max(TOL_PUNTO, tolContactoDe(A), tolContactoDe(B));
        for (const [punto, fracA] of [
          [A.a, 0],
          [A.b, 1],
        ] as const) {
          const mc = masCercanoEnPolilinea(punto, ptsB);
          if (mc.dist < tolHit) {
            const nombre = nombrePropioDe(A.el, fracA === 0);
            registrar(A, fracA, { x: punto.x, y: punto.y }, nombre);
            registrar(B, mc.frac, { x: punto.x, y: punto.y }, nombre);
          }
        }
        for (const [punto, fracB] of [
          [B.a, 0],
          [B.b, 1],
        ] as const) {
          const mc = masCercanoEnPolilinea(punto, ptsA);
          if (mc.dist < tolHit) {
            const nombre = nombrePropioDe(B.el, fracB === 0);
            registrar(B, fracB, { x: punto.x, y: punto.y }, nombre);
            registrar(A, mc.frac, { x: punto.x, y: punto.y }, nombre);
          }
        }
      }
    }
    /* Puntas de trazos YA en la red (tronco, conectores, conectados) apoyadas sobre un
     * suelto: también cortan al anfitrión si traen nombre propio. Sin esto la vertical
     * del tronco que llega a B sobre el ramal suelto largo no dejaba frontera en B: no
     * había sección B→C y toda la cadena siguiente (C→D…) quedaba sinConexion («el nudo
     * D no tiene salida») aunque en el dibujo todo se toca en las tees. */
    {
      const enSuelto = new Set(grupoSuelto.map((t) => t.orden));
      for (const tip of trazos) {
        if (enSuelto.has(tip.orden)) continue;
        for (const [punto, esIni] of [
          [tip.a, true],
          [tip.b, false],
        ] as const) {
          const nombre = nombrePropioDe(tip.el, esIni);
          if (!nombre) continue;
          for (const host of grupoSuelto) {
            const mc = masCercanoEnPolilinea(punto, host.el.pts || []);
            const tolHit = Math.max(TOL_PUNTO, tolContactoDe(tip), tolContactoDe(host));
            if (mc.dist < tolHit) registrar(host, mc.frac, { x: punto.x, y: punto.y }, nombre);
          }
        }
      }
      /* Y al revés: la punta de un suelto con nombre propio apoyada sobre un trazo YA en
       * la red forma el clúster de ese punto (el nombre vive en la punta que llega; sin
       * clúster la sección del suelto no ve su letra en ese extremo). */
      for (const tip of grupoSuelto) {
        for (const [punto, esIni] of [
          [tip.a, true],
          [tip.b, false],
        ] as const) {
          const nombre = nombrePropioDe(tip.el, esIni);
          if (!nombre) continue;
          for (const host of trazos) {
            if (enSuelto.has(host.orden)) continue;
            const mc = masCercanoEnPolilinea(punto, host.el.pts || []);
            const tolHit = Math.max(TOL_PUNTO, tolContactoDe(tip), tolContactoDe(host));
            if (mc.dist < tolHit) registrar(tip, esIni ? 0 : 1, { x: punto.x, y: punto.y }, nombre);
          }
        }
      }
    }
    /* CLÚSTERES de puntos coincidentes (la misma intersección vista desde los dos trazos).
     * Solo los clústeres con nombre PROPIO digitado en alguna punta llegan a nudo, y su
     * letra ES ese nombre; los demás no cortan ningún trazo ni entran al registro: el
     * extractor ya no continúa la serie automática (D, E, F…) para los sueltos. El
     * clúster usa la tolerancia de contacto mayor del grupo (0,10 m), no 0,5 px: el mismo
     * punto visto desde dos trazos puede diferir en pocos px de plano. */
    const tolCluster = Math.max(TOL_PUNTO, ...grupoSuelto.map((t) => tolContactoDe(t)));
    /* Clústeres y claves de las intersecciones sueltas viven en looseClusters.ts (M-02). */
    const clusters = clusterizarHits(hits, tolCluster);
    /* Puntos del tronco (nudos + derivación): un clúster suelto en el MISMO punto físico
     * es el mismo nodo — hereda la clave del tronco en vez de crear otra paralela. */
    const puntosTronco: { punto: Punto; clave: string }[] = [];
    for (const n of nudos) {
      const pt = puntoTroncoEn(n.pos);
      if (pt) puntosTronco.push({ punto: pt, clave: n.letra });
    }
    const ptDeriv = puntoTroncoEn(totalTronco);
    if (ptDeriv) puntosTronco.push({ punto: ptDeriv, clave: letraDeriv });
    /* R-04: si el nombre ya identifica una CLAVE de la red (nudo del tronco, conector o
     * letra de posición) en OTRO punto, no puede volver a usarse como clave. */
    const clavesDeRed = new Set<string>([
      ...nudos.map((n) => n.letra),
      ...conDe.values(),
      ...letrasDePos.values(),
      letraDeriv,
      ...tramosRows.flatMap((r) => [String(r.de || ''), String(r.a || '')]),
      ...ramalesRows.map((r) => String(r.con || '')),
    ]);
    for (const [clave, nombre] of asignarClavesSueltas({
      clusters,
      puntosTronco,
      clavePorNombre,
      nudos,
      puntoTroncoEn,
      clavesDeRed,
      clavesUsadas,
      tolCluster,
      nextAutoClave,
      registrosContacto,
    }))
      nudosSueltos.set(clave, nombre);
    const letraDe = letraDeCluster(clusters, tolCluster);
    /* Secciones de cada trazo suelto entre sus fronteras (extremos + intersecciones). */
    for (const t of grupoSuelto) {
      const pts = t.el.pts || [];
      const totalPx = totalPxDe(pts);
      type Bnd = { frac: number; letra: string };
      const bs: Bnd[] = [
        { frac: 0, letra: '' },
        { frac: 1, letra: '' },
      ];
      const porLetra = new Map<string, number>();
      for (const h of hits) {
        if (h.t !== t) continue;
        /* Intersección SIN nombre propio del usuario: no es frontera — el trazo no se
         * corta ahí y no aparece nudo alguno (primero definirlo, si no, nada). */
        const letra = letraDe(h.punto);
        if (!letra) continue;
        if (!porLetra.has(letra)) porLetra.set(letra, h.frac);
      }
      for (const [letra, frac] of porLetra) {
        if (frac <= 1e-9) bs[0].letra = letra;
        else if (frac >= 1 - 1e-9) bs[1].letra = letra;
        else bs.push({ frac, letra });
      }
      bs.sort((x, y) => x.frac - y.frac);
      /* Ramal suelto CON rociadores y extremo DEFINIDO (con nombre propio en la punta):
       * ese extremo ES su conexión — se le asigna el nombre del nudo ahí. Sin nombre
       * propio no hay conexión inventada (con='' y nada en Nudos). La cola (frac 0)
       * manda si ambos extremos apoyan, como en mejorConexion.
       * Adopción por proximidad (orig. usuario): el nombre del nodo puede vivir en UNA
       * sola punta del punto compartido (p. ej. fin='A' de RRCI7) y los demás ramales del
       * mismo punto toman ese nombre — si este ramal quedó a ≤1,00 m del punto nombrado
       * sin registrar hit en su propio extremo, conecta ahí igual. */
      if (t.roci > 0) {
        const filaR = ramalesRows.find((r) => r.id === t.id);
        let letraCon = bs[0]?.letra || bs[bs.length - 1]?.letra || '';
        if (!letraCon) {
          const pxPorM = t.L > 0 ? totalPx / t.L : 0;
          const tolCerca = Math.max(0.5, 1.0 * pxPorM);
          let mejorD = Infinity;
          for (const c of clusters) {
            if (!c.clave) continue;
            const d = Math.min(
              Math.hypot(t.a.x - c.punto.x, t.a.y - c.punto.y),
              Math.hypot(t.b.x - c.punto.x, t.b.y - c.punto.y),
            );
            if (d < tolCerca && d < mejorD) {
              mejorD = d;
              letraCon = c.clave;
            }
          }
          /* La intersección nombrada puede estar sobre el CUERPO de este ramal cerca de
           * su extremo (la punta ajena apoya a mitad de su último segmento, a <1,00 m de
           * arco del extremo): ese boundary también es su conexión. */
          if (!letraCon) {
            for (const b of bs) {
              if (!b.letra) continue;
              const dArco = Math.min(b.frac, 1 - b.frac) * (t.L || 0);
              if (dArco < 1.0 && dArco < mejorD) {
                mejorD = dArco;
                letraCon = b.letra;
              }
            }
          }
        }
        if (filaR && !String(filaR.con || '').trim() && letraCon) {
          filaR.con = letraCon;
          /* La arista explícita de su fila entera se actualiza en el mismo punto donde se
           * fija la conexión adoptada (A-PIPE-2). */
          const aristaEntera = aristaDeFilaEntera.get(filaR);
          if (aristaEntera) aristaEntera.a = letraCon;
        }
      }
      /* El armado de las filas de secciones vive en looseRows.ts (M-02). */
      const rotulo = String(t.el.label || '').trim();
      const filasSec = filasDeSeccionesSueltas({
        t,
        bs,
        rotulo,
        iniDibujo: textoExtremo(t.el, true),
        finDibujo: textoExtremo(t.el, false),
        numerosRociador: (accs) => numerosRociadorEn(accs, asignadosPorTrazo.get(t.orden)),
        /* H-20: mismo nombreTDe del tronco/conectores: dos trazos con la misma etiqueta
         * ya no repiten el nombre T pelado en todo el piso. */
        nombreT: nombreTDe,
        nombreR,
        codigosEsp: args.codigosEsp,
      });
      for (const f of filasSec.tramos) {
        tramosRows.push(f);
        registrarAristaTramo(f);
      }
      for (const f of filasSec.ramales) {
        ramalesRows.push(f);
        registrarAristaRamal(f);
      }
    }
  }
  return nudosSueltos;
}
