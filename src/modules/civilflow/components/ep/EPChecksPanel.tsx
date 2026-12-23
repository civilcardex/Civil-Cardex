/** Vista de VERIFICACIONES del EPC: conteo de errores/pendientes/advertencias, incidencias
 *  accionables primero (con «Ir al dato») y ficha de especificación a la derecha.
 *  Lee la MISMA lista del motor que gatea Informes (una sola fuente).
 *  Ej: <EPChecksPanel calc={calc} onGo={irAlDato} />. */
import { estadoTanque } from './epTank.ts';
import Card from '../shared/Card.tsx';
import type { EpCalc } from './epAdapter.ts';

const f = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : '—');

export default function EPChecksPanel({
  calc: r,
  onGo,
}: {
  calc: EpCalc;
  onGo?: (go: string) => void;
}) {
  const errores = r.alertas.filter((a) => a.tipo === 'er');
  const avisos = r.alertas.filter((a) => a.tipo === 'wa');
  const infos = r.alertas.filter((a) => a.tipo === 'in');
  const pendientes = r.incompleto ?? [];
  const fila = (a: (typeof r.alertas)[number], i: number) => (
    <div
      key={`${a.tipo}-${i}`}
      style={{
        display: 'flex',
        gap: 8,
        alignItems: 'flex-start',
        padding: '6px 0',
        borderBottom: '1px solid var(--bor)',
        fontSize: 12,
        lineHeight: 1.35,
      }}
    >
      <span
        aria-hidden
        style={{
          color: a.tipo === 'er' ? 'var(--err)' : a.tipo === 'wa' ? 'var(--warn)' : 'var(--txt4)',
          fontWeight: 700,
        }}
      >
        {a.tipo === 'er' ? '✗' : a.tipo === 'wa' ? '⚠' : 'ℹ'}
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div>{a.msg}</div>
        {a.h.length > 0 ? <div className="ep-dim">{a.h.join(' · ')}</div> : null}
      </div>
      {a.go && onGo ? (
        <button
          type="button"
          className="ep-btn-mini"
          style={{ fontWeight: 700 }}
          onClick={() => onGo(a.go!)}
        >
          Ir al dato
        </button>
      ) : null}
    </div>
  );
  const ficha: Array<[string, string]> = [
    ['Fuente', r.isRed ? 'Red (succión directa)' : 'Cisterna'],
    ['Bombas (trabajo + reserva)', `${r.nt} + ${r.nr}`],
    ['Punto unitario', `${f(r.qb)} L/s a ${f(r.hmt)} m`],
    ['Altura a caudal cero', `${f(r.hcero)} m`],
    [
      'Motor',
      `${r.potSerie === 'iec' ? f(r.potComKw) + ' kW (IEC)' : f(r.potComHp) + ' HP (NEMA)'} (${r.potOrigen})`,
    ],
    ['Control', `arranque ${f(r.ponMca)} · objetivo ${f(r.pset)} · parada ${f(r.poffMca)} m.c.a.`],
    [
      'Tanque',
      estadoTanque(r) === 'Sin determinar'
        ? 'Sin determinar'
        : `${f(r.vtkAdoptado)} L (útil ${f(r.vuDisp)} L) · ${estadoTanque(r)}`,
    ],
    ['Diámetros (suc / imp)', `DN ${r.dnSuc.dn} / DN ${r.dnImp.dn}`],
    [
      'Succión',
      `NPSH disp. ${f(r.npshd)} m · req. ${r.npshReq == null ? 'sin ficha' : f(r.npshReq) + ' m'}`,
    ],
    [
      'Potencia máxima declarada',
      r.curvaEstado === 'sin-dato'
        ? 'Sin dato'
        : r.curvaEstado === 'cumple'
          ? 'Cubierta por la placa'
          : 'Placa insuficiente',
    ],
    ['Selección', 'Predimensionamiento · operación pendiente de verificar'],
  ];
  return (
    <div className="ep-grid-2">
      <Card
        className="ep-card-col"
        iconImg="/iconos_civilflow/diseno_redes/general/datos_de_entrada.webp"
        iconClassName="card-icon-22"
        title={`Verificaciones: ${errores.length} error(es) · ${avisos.length} advertencia(s) · ${pendientes.length} pendiente(s)`}
        bodyClassName="card-b-p4"
      >
        {pendientes.length > 0 ? (
          <div style={{ fontSize: 12, lineHeight: 1.4, paddingBottom: 6 }}>
            <b>Datos faltantes:</b> {pendientes.join(' · ')}.
          </div>
        ) : null}
        {errores.map(fila)}
        {avisos.map(fila)}
        {infos.map(fila)}
        {r.alertas.length === 0 && pendientes.length === 0 ? (
          <div className="ep-ok" style={{ fontSize: 13 }}>
            ✓ Sin incidencias: el diseño cumple todas las verificaciones.
          </div>
        ) : null}
        {errores.length === 0 && r.alertas.length > 0 ? (
          <div className="ep-dim" style={{ paddingTop: 6 }}>
            Solo advertencias/recomendaciones: la emisión sigue permitida.
          </div>
        ) : null}
        {errores.length > 0 ? (
          <div className="ep-err" style={{ paddingTop: 6, fontSize: 12 }}>
            Hay errores bloqueantes: la memoria no se puede emitir hasta corregirlos.
          </div>
        ) : null}
      </Card>
      <Card
        className="ep-card-col"
        iconImg="/iconos_civilflow/diseno_redes/equipos/parametros_equipo.webp"
        iconClassName="card-icon-22"
        title="Especificación final"
        bodyClassName="card-b-p4"
      >
        <table className="tbl" aria-label="Especificación final" style={{ width: '100%' }}>
          <tbody>
            {ficha.map(([k, v]) => (
              <tr key={k}>
                <th scope="row" style={{ textAlign: 'left', fontWeight: 500 }}>
                  {k}
                </th>
                <td style={{ textAlign: 'right' }}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
