// Tarjeta flotante del perfil de presiones RCI (Red Contra Incendio): caudal, presiones,
// holgura, estatica, jockey y avisos VRP/reguladora del piso bajo el cursor. Extraida de
// RCISvgProfile (etapa 3) sin cambio de comportamiento. Ej: hover en franja pfhit -> tarjeta.
import type { RefObject } from 'react';
import { fmtNum, type TemaRci } from './RCISvgSchemas';
import type { PisoPerfilPresion } from './pressureProfileLayout';
import type { Tipologia } from '../../lib/rci/types';

/** Piso del perfil con cota de derivacion (lo dibuja sobrePfhit). */
export type PisoConZ = PisoPerfilPresion;

/** Estado del overlay: piso bajo el cursor + posicion en viewport. */
export interface TipPerfil {
  o: PisoConZ;
  x: number;
  y: number;
}

export function PerfilTipCard({
  tip,
  tipRef,
  tipH,
  c,
  tipMap,
  Pc,
  hasJ,
  js,
  jp,
}: {
  tip: TipPerfil | null;
  tipRef: RefObject<HTMLDivElement | null>;
  tipH: number;
  c: TemaRci;
  tipMap: Map<string, Tipologia>;
  Pc: number;
  hasJ: boolean;
  js?: number;
  jp?: number;
}) {
  const PSIM = 0.433 * 3.28084;
  const n1 = (v: number | null | undefined) => fmtNum(v, 1);
  if (!tip) return null;
  return (
    <div
      ref={tipRef}
      className="pftip"
      style={{
        position: 'fixed',
        zIndex: 60,
        left:
          typeof window !== 'undefined'
            ? Math.max(10, Math.min(tip.x + 14, window.innerWidth - 350))
            : tip.x + 14,
        top:
          typeof window !== 'undefined'
            ? Math.max(10, Math.min(tip.y + 14, window.innerHeight - (tipH || 240) - 10))
            : tip.y + 14,
        background: c.surf,
        border: `1px solid ${c.lineStrong}`,
        borderTop: `3px solid ${c.steel}`,
        borderRadius: 8,
        boxShadow: '0 10px 28px rgba(0,0,0,.18)',
        padding: '8px 12px',
        fontSize: 12.5,
        color: c.ink,
        pointerEvents: 'none',
        maxWidth: 340,
      }}
    >
      <b>{tip.o.f.nombre}</b>{' '}
      <span style={{ color: c.muted }}>
        (
        {(tip.o.tId ? tipMap.get(tip.o.tId)?.tipo : undefined) ||
          tip.o.t?.g.tipo ||
          tip.o.tId ||
          '—'}
        ) — derivación a {fmtNum(tip.o.zT, 2)} m del eje de la bomba
      </span>
      <table style={{ borderCollapse: 'collapse', marginTop: 4 }}>
        <tbody>
          {(
            [
              ['Caudal del piso', n1(tip.o.Q), 'gpm', c.ink],
              ['Requerida en la derivación', n1(tip.o.Preq), 'psi', c.ink],
              ['Disponible', n1(tip.o.disp), 'psi', c.ink],
              [
                'Holgura',
                tip.o.holg !== undefined && tip.o.holg !== null
                  ? `${tip.o.holg >= 0 ? '+' : ''}${n1(tip.o.holg)}`
                  : '—',
                'psi',
                tip.o.holg !== undefined && tip.o.holg !== null
                  ? tip.o.okH
                    ? c.ok
                    : c.fire
                  : c.ink,
              ],
              [
                'Estática en la derivación',
                n1(tip.o.Pst),
                'psi',
                tip.o.Pst !== undefined && tip.o.Pst !== null && tip.o.Pst > Pc ? c.fire : c.ink,
              ],
              ...(hasJ
                ? [
                    [
                      'Reposo con la jockey',
                      `${n1((js ?? 0) - PSIM * tip.o.zT)} — ${n1((jp ?? 0) - PSIM * tip.o.zT)}`,
                      'psi',
                      c.ink,
                    ] as [string, string, string, string],
                  ]
                : []),
              ...(tip.o.res15 !== undefined && tip.o.res15 !== null
                ? [
                    [
                      'Residual salida 1½"',
                      n1(tip.o.res15),
                      'psi',
                      tip.o.res15 > 100 ? c.warn : c.ink,
                    ] as [string, string, string, string],
                  ]
                : []),
            ] as [string, string, string, string][]
          ).map(([k, v, u, col]) => (
            <tr key={k}>
              <td style={{ padding: '1px 8px 1px 0' }}>{k}</td>
              <td
                style={{
                  padding: '1px 0',
                  textAlign: 'right',
                  fontWeight: 600,
                  color: col,
                }}
              >
                {v} {u}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {tip.o.vrp ? (
        <div style={{ marginTop: 4, color: c.fire, fontWeight: 600 }}>
          VRP en la derivación
          {tip.o.vrpSet ? `, ajuste a ${fmtNum(tip.o.vrpSet, 0)} psi` : ''}
        </div>
      ) : null}
      {tip.o.reg ? (
        <div style={{ marginTop: 4, color: c.warn, fontWeight: 600 }}>
          Válvula reguladora en la salida 1½" del gabinete
        </div>
      ) : null}
    </div>
  );
}
