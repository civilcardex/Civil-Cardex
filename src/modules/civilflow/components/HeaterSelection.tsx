/** Selección de calentadores para ac (Agua Caliente): elige modelo del catálogo, lo estampa en el dibujo y recalcula el total de la red. Ej: 2 duchas + 1 lavadero -> el Q (Caudal) ac define el calentador de paso necesario. */
import { useMemo } from 'react';
import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';
import TableScroll from './shared/TableScroll.tsx';
import { useTramos } from '../context/TramosContext.tsx';
import { useApparatus } from '../context/ApparatusContext.tsx';
import { CAT_GAS } from '../constants/engineeringDataGas.ts';
import { fmt } from '../utils/formatUtils.ts';
import { descripcionDemanda } from '../utils/waterDemand/demandLive.ts';
import { resumenCalentador } from '../utils/heaterSelectionRows.ts';
import { usePlans } from '../context/PlansContext.tsx';
import { useProject } from '../context/ProjectContext.tsx';
import { writeBajantePropToDrawing } from '../utils/writeDiameterToDrawing.ts';

const HeaterSelection_S1: React.CSSProperties = {
  width: '100%',
  minWidth: 150,
  textAlign: 'center',
  background: 'var(--bg2)',
  padding: '6px 10px',
  border: '1px solid var(--bd)',
  borderRadius: 4,
};

export default function HeaterSelection() {
  const { tramosAc } = useTramos();
  const { plans } = usePlans();
  const { proy } = useProject();
  const { aps } = useApparatus();

  const selectedHeaterTram = useMemo(
    () => tramosAc.find((t) => t.calCapacidad !== undefined),
    [tramosAc],
  );

  const selectedHeaterId = selectedHeaterTram ? selectedHeaterTram.calCapacidad : '';
  const selectedHeater = useMemo(
    () => CAT_GAS.find((g) => g.id === selectedHeaterId),
    [selectedHeaterId],
  );

  // Agrupar aparatos de TODA la red AC (el calentador alimenta cada ramal aguas abajo, no solo
  // el ramal-stub AC-01-{calId}) y tomar el total UC real del nodo raíz tal como lo calcula la
  // tabla de diseño — antes solo sumaba los aparatos asignados directamente al stub.
  const { summary, totalUC, caudalLps } = useMemo(
    () => resumenCalentador(tramosAc, plans, proy?.pais, aps),
    [tramosAc, plans, proy?.pais, aps],
  );

  // Mismo Q que la tabla de diseño (fila raíz del calentador); la memoria usa este número.
  const caudalProbableLps = caudalLps;
  const caudalProbableGpm = caudalProbableLps * 15.8503;
  const caudalAjustado = caudalProbableLps * 60.0;

  const heaterRecommendation = useMemo(() => {
    const heaters = CAT_GAS.filter((g) => g.id.startsWith('cal')); // cal6, cal11, cal21
    const parsedHeaters = heaters
      .map((h) => {
        const match = h.id.match(/\d+/);
        const cap = match ? parseInt(match[0]) : 0;
        return { ...h, cap };
      })
      .sort((a, b) => a.cap - b.cap);

    const selectedHeaterTram = tramosAc.find((t) => t.calCapacidad);
    const selectedHeaterId = selectedHeaterTram ? selectedHeaterTram.calCapacidad : '';
    const selectedHeater = CAT_GAS.find((g) => g.id === selectedHeaterId);

    let recText = '';
    const suitable = parsedHeaters.find((h) => h.cap >= caudalAjustado);
    if (suitable) {
      recText = `Recomendado: Usar ${suitable.n}`;
    } else if (caudalAjustado > 0) {
      const max = parsedHeaters[parsedHeaters.length - 1];
      recText = `Recomendado: Usar equipo mayor a ${max?.cap || 21} LPM o múltiples unidades`;
    } else {
      recText = 'No requiere calentador';
    }

    if (selectedHeaterId && selectedHeater) {
      const match = selectedHeater.id.match(/\d+/);
      const cap = match ? parseInt(match[0]) : 0;
      if (cap >= caudalAjustado) {
        return (
          <span style={{ color: '#fff', fontWeight: 'normal' }}>
            El equipo seleccionado ({selectedHeater.n}){' '}
            <span style={{ color: 'var(--ok)', fontWeight: 'bold' }}>CUMPLE</span> con el caudal
            ajustado.
          </span>
        );
      } else {
        return (
          <span style={{ color: '#fff', fontWeight: 'normal' }}>
            El equipo seleccionado ({selectedHeater.n}){' '}
            <span style={{ color: 'var(--err)', fontWeight: 'bold' }}>NO CUMPLE</span>. {recText}
          </span>
        );
      }
    }

    return <span style={{ color: '#fff', fontWeight: 'normal' }}>{recText}</span>;
  }, [caudalAjustado, tramosAc]);

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <p>{descripcionDemanda(proy?.pais)}</p>
      <section className="card" style={{ width: '100%', maxWidth: 600, marginBottom: 20 }}>
        <TableScroll label="Aparatos para selección de calentador">
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">
                  <InfoPopover texto="Aparato conectado a la red de agua caliente.">
                    Aparato
                  </InfoPopover>
                </th>
                <th scope="col" className="c">
                  <InfoPopover texto="Cantidad de ese aparato en el proyecto.">
                    Cantidad
                  </InfoPopover>
                </th>
                <th scope="col" className="c">
                  <InfoPopover texto="Unidades de consumo por aparato.">UC</InfoPopover>
                </th>
                <th scope="col" className="c">
                  <InfoPopover texto="Unidades de consumo totales del aparato.">
                    Total UC
                  </InfoPopover>
                </th>
              </tr>
            </thead>
            <tbody>
              {summary.map((item) => (
                <tr key={item.id}>
                  <td>{item.nombre}</td>
                  <td className="c">{item.cant}</td>
                  <td className="c">{fmt(item.uc, 2)}</td>
                  <td className="c">{fmt(item.total, 2)}</td>
                </tr>
              ))}
              {summary.length === 0 && (
                <tr>
                  <td colSpan={4} className="c" style={{ color: 'var(--txt2)', padding: 10 }}>
                    No hay aparatos en la red de agua caliente
                  </td>
                </tr>
              )}
              {summary.length > 0 && (
                <tr style={{ background: 'var(--bg3)', fontWeight: 'bold' }}>
                  <td colSpan={3} style={{ textAlign: 'right', paddingRight: 10 }}>
                    Total UC
                  </td>
                  <td className="c">{fmt(totalUC, 2)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </TableScroll>
      </section>

      <section className="card" style={{ maxWidth: 600 }}>
        <TableScroll label="Selección de calentador">
          <table className="tbl">
            <tbody>
              <tr>
                <td className="c" style={{ width: '50%' }}>
                  Caudal probable
                </td>
                <td className="c">{fmt(caudalProbableLps, 3)} Lps</td>
              </tr>
              <tr>
                <td className="c"></td>
                <td className="c">{fmt(caudalProbableGpm, 2)} GPM</td>
              </tr>
              <tr>
                <td className="c">Caudal de diseño</td>
                <td className="c" style={{ fontWeight: 'bold' }}>
                  {fmt(caudalAjustado, 2)} LPM
                </td>
              </tr>
              <tr>
                <td className="c">Calentador seleccionado</td>
                <td className="c" style={{ fontWeight: 'bold' }}>
                  <select
                    className="ni"
                    style={{
                      ...HeaterSelection_S1,
                      color: selectedHeater ? 'var(--fg1)' : 'var(--txt2)',
                      cursor: selectedHeaterTram ? 'pointer' : 'not-allowed',
                    }}
                    aria-label="Calentador seleccionado"
                    value={selectedHeaterId || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (selectedHeaterTram) {
                        const calId = selectedHeaterTram.fin;
                        const planId = selectedHeaterTram.planId;
                        const bajanteKey = `${calId}-${planId}`;
                        writeBajantePropToDrawing(bajanteKey, 'ac', 'capacidad', val, plans);
                      }
                    }}
                    disabled={!selectedHeaterTram}
                  >
                    <option value="">Ninguno</option>
                    {CAT_GAS.filter((g) => g.id.startsWith('cal')).map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.n}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
              <tr style={{ background: 'var(--bg3)' }}>
                <td
                  colSpan={2}
                  className="c"
                  style={{ fontStyle: 'italic', fontWeight: 'bold', color: 'var(--acc)' }}
                >
                  {/* El veredicto cambia al recalcular el caudal: live para que el lector lo oiga. */}
                  <span role="status" aria-live="polite">
                    {heaterRecommendation}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </TableScroll>
      </section>
    </div>
  );
}
