// Regla de HABILITACIÓN del flag «ramal final de derivación» (red rci), compartida por el
// menú contextual y el panel derecho: un extremo del ramal debe tocar la derivación de un
// montante rci (tolerancia TOL_BAJANTE del extractor, 2 px) y el OTRO debe tocar una
// intersección con otro ramal rci (extremo o cuerpo, tolerancia de dibujo ~0,5 px como
// TOL_PUNTO). Sin las dos condiciones el botón va disabled con el motivo en el title.
// Ej: ramal colgado del montante MRCI1 que llega al ramal RRCI2 → null (habilitado).
import type { PlanoBajante, PlanoRamal } from './PlanoState.ts';

/** Lo que exige el extractor: contacto con bajante/montante a < 2 px (puras.ts). */
const TOL_MONTANTE = 2;
/** Tolerancia de contacto extremo/cuerpo entre trazos (la TOL_PUNTO del extractor). */
const TOL_CONTACTO = 0.5;

/** Distancia de un punto (px) al segmento a→b (px): la geometría del cuerpo de un ramal. */
function distASegmento(p: number[], a: number[], b: number[]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Motivo por el que el ramal NO puede marcarse como ramal final de derivación, o null si
 *  cumple las dos condiciones (montante en un extremo + otro ramal rci en el otro).
 *  Ej: motivoDerivFinal(eng, ramal) → 'Ningún extremo toca la derivación de un montante rci…'. */
export function motivoDerivFinal(
  eng: {
    ramales: PlanoRamal[];
    bajantes: PlanoBajante[];
    nivelActual?: { label?: string } | null;
  },
  ramal: PlanoRamal | undefined | null,
): string | null {
  const pts = ramal?.pts;
  if (!pts || pts.length < 2) return 'El ramal no tiene un trazo válido (mínimo 2 puntos).';
  const a = pts[0];
  const b = pts[pts.length - 1];
  // El montante puede estar DESPLAZADO en este piso: su posición dibujada es
  // x + desplazamientos[nivel].dx (el mismo contrato que usa autoDetectRamalConnections).
  // Comparar x,y crudos hacía que un extremo «tocando» el montante no se reconociera.
  const nivel = eng.nivelActual?.label ?? '';
  const posMontante = (m: PlanoBajante): { x: number; y: number } => {
    const disp = m.desplazamientos?.[nivel] || {};
    return { x: (m.x || 0) + (disp.dx || 0), y: (m.y || 0) + (disp.dy || 0) };
  };
  const montantes = eng.bajantes.filter((m) => m.net === 'rci' && m.tipo === 'montante');
  const tocaMontante = (p: number[]): boolean =>
    montantes.some((m) => {
      const pos = posMontante(m);
      return Math.hypot(pos.x - p[0], pos.y - p[1]) < TOL_MONTANTE;
    });
  const aMont = tocaMontante(a);
  const bMont = tocaMontante(b);
  if (!aMont && !bMont) {
    return montantes.length
      ? 'Ningún extremo toca la derivación de un montante rci (arrastre un extremo del ramal hasta el montante).'
      : 'No hay montante rci dibujado en el piso: dibuje el montante y conecte un extremo del ramal a su derivación.';
  }
  const otro = aMont ? b : a;
  const otros = eng.ramales.filter(
    (o) => o.net === 'rci' && o.id !== ramal.id && o.pts && o.pts.length >= 2,
  );
  const tocaOtro = (p: number[]): boolean =>
    otros.some((o) => {
      const q = o.pts;
      const extremos =
        Math.hypot(q[0][0] - p[0], q[0][1] - p[1]) < TOL_CONTACTO ||
        Math.hypot(q[q.length - 1][0] - p[0], q[q.length - 1][1] - p[1]) < TOL_CONTACTO;
      if (extremos) return true;
      for (let i = 0; i < q.length - 1; i++) {
        if (distASegmento(p, q[i], q[i + 1]) < TOL_CONTACTO) return true;
      }
      return false;
    });
  if (!tocaOtro(otro)) {
    return 'El otro extremo no toca otro ramal rci (extiéndalo hasta el ramal de la red que lo alimenta).';
  }
  return null;
}
