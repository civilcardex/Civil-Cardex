/** Chequeo de bajantes de ll (Lluvias): tabla por bajante con área aportada, Q (Caudal) y
 *  diámetro. Ej: BLL1 que drena 120 m² -> fila con su caudal pluvial y diámetro propuesto. */
import { useMemo } from 'react';
import TableScroll from './shared/TableScroll.tsx';
import { useRainwater, type BajanteLL } from '../context/RainwaterContext.tsx';
import { useTramos } from '../context/TramosContext.tsx';
import EditButton from './shared/EditButton.tsx';
import { useStickyThead2Offset } from './shared/useStickyThead2Offset';
import { writeBajantePropToDrawing } from '../utils/writeDiameterToDrawing.ts';
import {
  buildLlBajanteAssociations,
  computeCanalBajanteRamalKeys,
  maxRamalPulgDeBajante,
  areaParcialBajanteLl,
} from '../utils/rainwaterRows.ts';
import {
  buildAreaDibujoMap,
  buildCanalDeBaj,
  buildRamalesByBajante,
  buildUppersByBajante,
} from '../utils/rainDownpipesDerived.ts';
import { RainDownpipesHeader } from './rainDownpipesHeader.tsx';
import { usePlans } from '../context/PlansContext.tsx';
import { avisarDiametroInvalido } from '../utils/diameterValidation.ts';
import { DIAM_BAN, pisoCorto } from '../constants';
import { cDeCubierta } from '../constants/engineeringDataMaterials.ts';
import { entradaPor } from '../utils/diamLookup';
import React from 'react';
import { RainDownpipeRow, type BajanteLlRowData } from './RainDownpipeRow.tsx';

// Encabezados compactos viven en rainDownpipesStyles.ts (compartidos con el header extraído).

export default function ChequeoBajantesLluvias() {
  const [edit, setEdit] = React.useState(false);
  const tablaRef = useStickyThead2Offset();
  const { bajantesLl, updBajanteLL, canalesLl, canalAlimIds } = useRainwater();
  const canalDeBaj = useMemo(
    () => buildCanalDeBaj(canalesLl, canalAlimIds),
    [canalesLl, canalAlimIds],
  );
  const { tramosLl, updTramoLL } = useTramos();
  const { plans } = usePlans();

  // Las CAJAS de aguas lluvias (CALL, tipo caja_ll) no son bajantes: fuera de la tabla.
  const drawingBajantes = useMemo(() => {
    return tramosLl.filter(
      (t) =>
        t.esBajante &&
        !String(t.code ?? '').startsWith('CALL') &&
        !String(t.id ?? '').startsWith('CALL'),
    );
  }, [tramosLl]);

  const areaDibujoMap = useMemo(() => buildAreaDibujoMap(plans || []), [plans]);

  // (areaAcumMap del total dibujado del piso retirado — orig. usuario: TOTAL = Parcial + Otras,
  // sin fallback al total del piso; el área que no sea la del dibujo se escribe en Otras.)

  // Bajantes del piso superior que descargan en cada bajante: el bajante superior deja
  // descargaEnId = "planId|id" apuntando al inferior (asociación entre pisos) — un escaneo de
  // todos los pisos construye el mapa inverso.
  const uppersByBajante = useMemo(() => buildUppersByBajante(plans || []), [plans]);

  // Ramales asociados a cada bajante: misma BFS que Diseño de red lluvias, invertida
  // (clave de bajante → ids de ramales que le drenan).
  const bajanteAssociations = useMemo(
    () => buildLlBajanteAssociations(tramosLl, plans),
    [tramosLl, plans],
  );
  // Ramales de/descargando al canal: nunca son "ramales asociados" de un bajante.
  const canalRamalKeys = useMemo(() => computeCanalBajanteRamalKeys(plans), [plans]);

  const ramalesByBajante = useMemo(
    () => buildRamalesByBajante(bajanteAssociations, canalRamalKeys, tramosLl, plans || []),
    [bajanteAssociations, tramosLl, plans, canalRamalKeys],
  );

  const rows = useMemo(() => {
    const manualMap = new Map<string, BajanteLL>();
    for (const m of bajantesLl) {
      const key = m.bajante || m.id;
      manualMap.set(key, m);
    }

    const usedManual = new Set<string>();
    const out: BajanteLlRowData[] = [];

    for (const d of drawingBajantes) {
      const code = d.code || d.id;
      const manual = manualMap.get(code) || manualMap.get(d.id);
      if (manual) usedManual.add(manual.bajante || manual.id);
      const areaDib = areaDibujoMap[code] || areaDibujoMap[d.id] || 0;
      // Parcial = área asociada al bajante en el dibujo (fórmula compartida con el canal);
      // Otras = editable (default 0); TOTAL = Parcial + Otras alimenta el caudal.
      const areaParcial = areaParcialBajanteLl(areaDib, d.area_m2, manual);
      const areaOtras = manual?.areaOtras ?? 0;
      const areaAcum = areaParcial + areaOtras;
      const rVal = d.bajR != null ? (Math.abs(d.bajR - 0.25) < 0.001 ? '1/4' : '7/24') : '7/24';
      out.push({
        key: 'd_' + d.id + '_' + d.piso,
        bajante: code,
        drawId: d.id,
        drawPlanId: String(d.planId ?? ''),
        nivel: pisoCorto(d.piso),
        asociadosSup: uppersByBajante[`${d.planId}|${d.id}`] ?? [],
        canalesAsoc: canalDeBaj.get(`${d.planId}|${d.id}`)
          ? [canalDeBaj.get(`${d.planId}|${d.id}`)!]
          : [],
        ramalesAsoc: ramalesByBajante[`${d.id}-${d.planId}`] ?? [],
        areaParcial,
        areaOtras,
        areaAcum,
        intensidad: manual?.intensidad ?? 100,
        coeficienteC: cDeCubierta(manual?.materialCubierta ?? '') ?? 0,
        materialCubierta: manual?.materialCubierta ?? '',
        R: rVal,
        manning: manual?.manning || 0.009,
        diamPropuesto: d.diamDisPulg || 0,
      });
    }

    for (const m of bajantesLl) {
      const key = m.bajante || m.id;
      if (usedManual.has(key)) continue;
      const bajDib = drawingBajantes.find((d) => d.code === m.bajante || d.id === m.bajante);
      const areaDib = areaDibujoMap[m.bajante] || 0;
      // Fórmula compartida con la tabla de dibujo y el canal (areaParcialBajanteLl).
      const areaParcial = areaParcialBajanteLl(areaDib, bajDib?.area_m2, m);
      const areaOtras = m.areaOtras ?? 0;
      const areaAcum = areaParcial + areaOtras;
      out.push({
        key: 'm_' + m.id,
        bajante: m.bajante || m.id,
        nivel: '—',
        asociadosSup: [],
        canalesAsoc: [],
        ramalesAsoc: [],
        areaParcial,
        areaOtras,
        areaAcum,
        intensidad: m.intensidad ?? 100,
        coeficienteC: cDeCubierta(m.materialCubierta ?? '') ?? 0,
        materialCubierta: m.materialCubierta ?? '',
        R: m.R,
        manning: m.manning || 0.009,
        diamPropuesto: m.diamPropuesto,
      });
    }

    return out;
  }, [drawingBajantes, bajantesLl, areaDibujoMap, uppersByBajante, ramalesByBajante, canalDeBaj]);

  // Diámetro del bajante: regla «no menor que sus ramales» + escritura bidireccional al
  // dibujo; vive aquí porque toca tramosLl/plans/updTramoLL del padre.
  const handleDiamChange = (row: BajanteLlRowData, nom: string) => {
    const opt = entradaPor(DIAM_BAN, 'nom', nom);
    // Regla ll: el bajante no puede quedar menor que sus ramales conectados.
    if (opt && row.drawId) {
      const maxRamal = maxRamalPulgDeBajante(row.drawId, String(row.drawPlanId ?? ''), tramosLl);
      if (maxRamal > 0 && opt.pulg < maxRamal) {
        if (
          avisarDiametroInvalido(
            `El diámetro del bajante no puede ser menor al de los ramales conectados (máximo ${maxRamal}"). Sube primero el diámetro de los ramales o selecciona un bajante mayor.`,
          )
        )
          return;
      }
    }
    // Bidireccional (orig. usuario): escribe el dNominal del bajante en el
    // dibujo (engine vivo o storage) y refleja el pulg en el tramo.
    if (row.drawId && opt) {
      // Regla entre pisos: si se bloquea, no avanzar optimista.
      if (
        writeBajantePropToDrawing(
          `${row.drawId}-${row.drawPlanId}`,
          'll',
          'dNominal',
          nom,
          plans,
        ) === false
      )
        return;
      updTramoLL(`${row.drawId}-${row.drawPlanId}`, 'diamDisPulg', opt.pulg);
    }
  };

  return (
    <section className="card">
      <div className="card-h">
        <h3 className="card-t">
          <img
            src="/iconos_civilflow/diseno_redes/aguas_lluvias/RALL_Chequeo_bajantes.webp"
            alt="Chequeo bajantes"
            width={24}
            height={24}
            style={{ width: 24, height: 24, verticalAlign: 'middle', marginRight: 4 }}
            loading="lazy"
          />{' '}
          Chequeo capacidad bajantes aguas lluvias
        </h3>
        <div style={{ marginLeft: 'auto' }}>
          <EditButton edit={edit} setEdit={setEdit} />
        </div>
      </div>
      <TableScroll label="Chequeo de bajantes de aguas lluvias" className="san-pad-16">
        <table
          ref={tablaRef}
          className="tbl"
          style={{
            fontSize: 11,
            // AUTO (no fixed): con 18 columnas el fixed las aplastaba y partía palabras;
            // los minWidth de los th mandan y la tarjeta da scroll horizontal.
            tableLayout: 'auto',
            width: '100%',
            borderCollapse: 'collapse',
          }}
        >
          <RainDownpipesHeader />
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={17}
                  style={{
                    padding: '24px 0',
                    textAlign: 'center',
                    color: 'var(--txt3)',
                    fontSize: 11,
                  }}
                >
                  No hay bajantes de lluvias definidos. Dibuje bajantes en el plano o agréguelos en
                  el panel de entrada.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <RainDownpipeRow
                  key={row.key}
                  row={row}
                  edit={edit}
                  onOtrasCommit={(baj, v) => updBajanteLL(baj, 'areaOtras', v)}
                  onMaterialCommit={(baj, mat) => updBajanteLL(baj, 'materialCubierta', mat)}
                  onDiamChange={handleDiamChange}
                />
              ))
            )}
          </tbody>
        </table>
      </TableScroll>
    </section>
  );
}
