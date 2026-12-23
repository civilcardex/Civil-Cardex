import type { ReactNode } from 'react';
import { estadoTanque } from './epTank';
import Card from '../shared/Card';
import type { EpCalc } from './epAdapter';
import { svgSetpoint } from './epSvgSetpoint';
import { fmtUn, unS, type EpUn } from './epUnidades';

/** Valor de tabla unificado (estilo bloque 7): 2 decimales fijos con punto. */
const f = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : '—');

export default function EPControlPanel({ calc: r, unidad }: { calc: EpCalc; unidad: EpUn }) {
  const p = (n: number) => fmtUn(n, unidad).replace('.', ',');
  const u = unS(unidad);
  // Misma evaluación que el motor y la memoria (evaluarPmax): sin tolerancias propias.
  const pm = r.pmaxEval;
  const exceso = pm.exceso;
  const fuenteLimite = pm.fuente === 'perfil' ? 'Perfil' : pm.fuente === 'sistema' ? 'sistema' : '';
  const factor = r.ponMca ? String(Number((r.pn2Mca / r.ponMca).toFixed(2))) : '0.9';
  function fila(label: string, value: ReactNode, unit: string, tip?: string) {
    return (
      <tr title={tip}>
        <th
          scope="row"
          style={{
            textTransform: 'none',
            textAlign: 'left',
            whiteSpace: 'normal',
            fontWeight: 500,
          }}
        >
          {label}
        </th>
        <td className="ep-mb" style={{ width: 142, textAlign: 'center' }}>
          {value}
        </td>
        <td className="ep-dim" style={{ width: 80, whiteSpace: 'nowrap' }}>
          {unit}
        </td>
      </tr>
    );
  }
  return (
    <Card
      className="ep-card-col"
      iconImg="/iconos_civilflow/diseno_redes/equipos/setpoint_tanque.webp"
      iconClassName="card-icon-22"
      title={(r.isRed ? 7 : 8) + '. Control con variador y tanque'}
      headerRight={<span className="ep-dim">sugerido</span>}
      bodyClassName="card-b-p0"
    >
      <table className="tbl" aria-label="Control con variador y tanque">
        <thead>
          <tr>
            <th scope="col">Concepto</th>
            <th scope="col" style={{ width: 142 }}>
              Valor
            </th>
            <th scope="col" style={{ width: 80 }}>
              Unidad
            </th>
          </tr>
        </thead>
        <tbody>
          {fila(
            'Presión de arranque (mayor o igual a la mínima más el margen)',
            p(r.ponMca),
            u,
            'Redondeada hacia arriba en m.c.a. antes de convertir a la unidad activa.',
          )}
          {fila('Presión objetivo del variador (setpoint)', p(r.pset), u)}
          {fila(
            'Presión de parada (arranque más banda)',
            <span style={{ color: exceso ? 'var(--err)' : undefined }}>{p(r.poffMca)}</span>,
            u,
            exceso
              ? `La parada (${p(r.poffMca)}) supera la máxima admisible ${fuenteLimite ? 'del ' + fuenteLimite : 'del sistema'} (${p(pm.limite ?? 0)}). Revise la presión en los pisos bajos.`
              : pm.fuente === 'sin-dato'
                ? 'Sin presión máxima admisible: no se puede verificar la parada.'
                : undefined,
          )}
          {fila(
            'Presión máxima admisible (' + (fuenteLimite || 'sin dato') + ')',
            pm.limite == null ? 'sin dato' : p(pm.limite),
            u,
            'Límite con el que se compara la parada: poffmax del Perfil si existe; si no, la P máx. del sistema.',
          )}
          {fila('Precarga de nitrógeno (' + factor + ' del arranque)', p(r.pn2Mca), u)}
          {fila(
            'Caudal mínimo de parada y tiempo de ciclo',
            f(r.qmin) + ' / ' + f(r.tc),
            'L/s / s',
          )}
          {fila(
            'Factor de entrega del tanque (ley de Boyle con precarga)',
            <span className={r.alfa < 0.04 ? 'ep-err' : undefined}>{f(r.alfa)}</span>,
            'dec',
            'β = (P₀+Patm)/(P_arr+Patm) − (P₀+Patm)/(P_par+Patm), presiones absolutas, P₀ = precarga',
          )}
          {fila('Volumen total del tanque hidroneumático', r.alfa > 0 ? f(r.vtk) : '—', 'L')}
          {fila(
            'Volumen adoptado (comercial o mínimo)',
            r.alfa > 0 ? f(r.vtkAdoptado) : '—',
            'L',
            r.tanqueSel > 0 ? 'Tanque comercial elegido por el usuario.' : 'Mínimo calculado.',
          )}
          {fila(
            'Volumen útil disponible del adoptado (α × adoptado)',
            r.alfa > 0 ? f(r.vuDisp) : '—',
            'L',
          )}
          {fila('Volumen útil requerido', f(r.vu), 'L')}
          {fila('Verificación del tanque', estadoTanque(r), '')}
        </tbody>
      </table>
    </Card>
  );
}

/** Sección propia de la banda de presión: el dibujo del setpoint debajo de las tablas,
 *  a todo el ancho disponible. Ej: <EPSetpointPanel calc={calc} unidad="mca" />. */
export function EPSetpointPanel({ calc: r, unidad }: { calc: EpCalc; unidad: EpUn }) {
  return (
    <Card
      className="ep-card-col"
      iconImg="/iconos_civilflow/diseno_redes/equipos/setpoint_tanque.webp"
      iconClassName="card-icon-20"
      title="Banda de presión del variador"
      bodyClassName="card-b-p4"
    >
      {/* Ancho acotado (sin estirarse a toda la página ni encogerse): width 100% + tope 900.
          Con solo max-width y márgenes automáticos, el ítem flex se encogía a ~300 px. */}
      <div
        style={{ width: '100%', maxWidth: 900, margin: '0 auto' }}
        dangerouslySetInnerHTML={{ __html: svgSetpoint(r, unidad) }}
      />
    </Card>
  );
}
