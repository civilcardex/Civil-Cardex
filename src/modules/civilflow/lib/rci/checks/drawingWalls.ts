/**
 * Verificaciones de dibujo (piso activo del visor): distancia MÍNIMA del centro de cada
 * rociador estándar al muro (0,10 m, NFPA 13 10.2.6.3) y el CRUCE de tubería con muro como
 * CRITERIO DE DISEÑO (no como prohibición normativa: 9.5.3 no regula trazado de tuberías). La DMR
 * (distancia MÁXIMA a muro) ya NO se verifica en esta tabla (ped. usuario 2026-11-27): se
 * chequea SOLO en el dibujo, en vivo al crear/mover el ramal (RCIAutoDraw.chequeoMurosTrazo).
 * Ej: centro a 0,05 m del muro → "1 de 1 rociador(es) pegados" en NO CUMPLE.
 */
import { fmtEs as f1 } from '../fmtEs.ts';
import { distToSegment, segmentosSeCruzan, MIN_MURO_M } from '../../shared/geometry.ts';
import type { CentroRociador, ChecksCtx } from './helpers';

/** Norma y doctrina compartidas por las dos filas de muro. */
const NORMA =
  'NFPA 13 9.5.3.3.1 y 10.2.6.3 (edición según jurisdicción) — centro del rociador estándar (colgante/montante) a ≥ 0,10 m del muro, medido perpendicularmente. Círculos de radio S = guía visual del proyecto.';

/** Distancia perpendicular del centro al muro más cercano (m). Sin muros → Infinity. */
function distanciaCentroMuro(c: CentroRociador, muros: number[][][]): number {
  let mejor = Infinity;
  for (const muro of muros) {
    for (let i = 0; i < muro.length - 1; i++) {
      mejor = Math.min(mejor, distToSegment([c.x, c.y], muro[i], muro[i + 1]));
    }
  }
  return mejor;
}

/** Las verificaciones geométricas contra el dibujo del piso activo (rociadores/muros/ramales). */
export function verificarMurosDibujo(ctx: ChecksCtx): void {
  const { add, dibujo } = ctx;
  if (!dibujo) return;

  /* SOLO centros reales de rociadores. Un vértice del ramal sin accesorio NO es un rociador:
     usarlo como centro daba «Cumple» aunque no hubiera rociador junto al muro. Sin centros,
     la verificación queda PENDIENTE. */
  const centros: CentroRociador[] = dibujo.rocPts ?? [];
  const estandar = centros.filter((c) => c.tipo === 'colgante' || c.tipo === 'montante');

  /* CRUCE de tubería con muro se cuenta PRIMERO: es una fila INDEPENDIENTE (9.5.3) y esos
     muros se excluyen de la regla de distancia máxima (no se juzga dos veces lo mismo). */
  const aristas = dibujo.muros.flatMap((muro) =>
    muro.slice(1).map((b, j) => ({ a: muro[j], b, cruzada: false })),
  );
  let cruces = 0;
  for (const pts of dibujo.ramPts) {
    for (let j = 0; j < pts.length - 1; j++) {
      for (const arista of aristas) {
        if (segmentosSeCruzan(pts[j], pts[j + 1], arista.a, arista.b)) {
          cruces++;
          arista.cruzada = true;
        }
      }
    }
  }

  if (!dibujo.muros.length) return; // sin muros no hay nada que medir (la DMR vive en el dibujo)

  /* MÍNIMO (centro REAL del rociador estándar): sin centros no hay conformidad que declarar. */
  if (!estandar.length) {
    add(
      'Distancia mínima rociador–muro ≥ 0,10 m',
      'PENDIENTE',
      'Sin centros reales de rociadores en el piso activo',
      NORMA,
      'Marque los rociadores en el dibujo; los vértices del ramal no se cuentan como rociadores.',
      ['rociadores', 'rectangulo'],
    );
  } else {
    const medidas = estandar.map((c) => ({ c, d: distanciaCentroMuro(c, dibujo.muros) }));
    const pegados = medidas.filter((m) => m.d < MIN_MURO_M - 1e-9);
    const menor = Math.min(...medidas.map((m) => m.d));
    add(
      'Distancia mínima rociador–muro ≥ 0,10 m',
      pegados.length ? 'NO CUMPLE' : 'CUMPLE',
      `${pegados.length} de ${estandar.length} rociador(es) pegados · menor ${f1(menor, 2)} m`,
      NORMA,
      pegados.length
        ? 'Aleje el rociador señalado del muro: la distancia mínima centro–muro es de 0,10 m.'
        : '',
      ['rociadores', 'rectangulo'],
    );
  }

  /* CRUCE de tubería con muro: se INFORMA como criterio de diseño de la app. NFPA 13 9.5.3
     regula espaciado de rociadores, NO prohíbe cruzar muros: no se emite «NO CUMPLE» normativo. */
  add(
    'Cruce de tubería con muro (criterio de diseño)',
    'PENDIENTE',
    `${cruces} cruce(s) tubería–muro en el piso activo — requiere revisión del proyectista`,
    'Criterio de verificación de la app: conviene no cruzar muros marcados. NFPA 13 9.5.3 NO es base de esta regla; verifique la edición y la autoridad competente.',
    cruces ? 'Revise el tramo que atraviesa el muro marcado y decida si debe re-routearse.' : '',
    ['rociadores', 'rectangulo'],
  );
}
