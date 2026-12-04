/** Chequeo de canales de ll (Lluvias): tabla por canal con Q (Caudal) de diseño, pendiente y
 *  diámetro Manning (fórmula de flujo en tubería). Ej: 80 m² de techo -> canal con su Q pluvial. */
import React from 'react';
import TableScroll from './shared/TableScroll.tsx';
import { leerDocDePlan } from '../utils/readPlanDrawing';
import { FilaCanalRow } from './rainChannels/ChannelRow.tsx';
import EditButton from './shared/EditButton.tsx';
import { useStickyThead2Offset } from './shared/useStickyThead2Offset';
import { pisoCorto, DIAM_BAN } from '../constants';
import { useRainwater } from '../context/RainwaterContext.tsx';
import { usePlans } from '../context/PlansContext.tsx';
import { writeCanalDimsToDrawing } from '../utils/writeDiameterToDrawing.ts';
import { avisarDiametroInvalido } from '../utils/diameterValidation.ts';
import { sectorDe } from '../utils/formatUtils.ts';
import { entradaPor } from '../utils/diamLookup';
import { repartirOtrasCanal } from '../utils/rainwaterRows.ts';
import type { DrawingData } from '../utils/drawingSync.ts';
import { EV_SAN_SYNC, EV_HIDRO_SYNC, EV_STORAGE } from '../utils/fixtureEvents.ts';
import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';

// Encabezados compactos (orig. usuario: sin scroll horizontal): wrap a 2-3 líneas.
// (.tbl th.rain-th10/.rain-thg10 del tables.css llevan white-space: normal).

export default function ChequeoCanalesLluvias() {
  const [edit, setEdit] = React.useState(false);
  const tablaRef = useStickyThead2Offset();
  const {
    canalesLl,
    updCanalLL,
    updCanalSector,
    conRecolectora,
    canalBajantes,
    updBajanteLL,
    setMaterialCanal,
  } = useRainwater();
  const { plans } = usePlans();
  // ── Canal = Σ bajantes asociados (REQ: fuente única = overrides de los BAJANTES) ──
  // Con bajantes asociados, las celdas Parcial/Otras/Material cubierta muestran el valor
  // DERIVADO del context (canalesLlAuto ya lo calcula con areaParcialBajanteLl) y al editar
  // se escribe updBajanteLL en CADA asociado — así la tabla de bajantes y esta leen el mismo
  // override y sincronizan en vivo. Sin asociados → override propio del canal (como hoy).
  const asociadosDe = (drawId?: string): string[] => (drawId ? canalBajantes[drawId] || [] : []);
  // Escritura bidireccional con el dibujo (ítem 7 usuario): b/h/longitud/pendiente de filas
  // fromCanal van al glifo (writeCanalDimsToDrawing = manda el dibujo); área/intensidad van
  // al override por sector (updCanalSector); filas manuales usan updCanalLL como siempre.
  const onCanalField = (id: string, field: string, val: number) => {
    const row = canalesLl.find((c) => c.id === id);
    if (!row) return;
    // REQ canal = Σ bajantes: "Otras" con asociados REPARTE el total tecleado entre ellos
    // (repartirOtrasCanal: Σ(escrito) == total, residuo al primero). Escribir el MISMO valor
    // a cada uno inflaba N× (5 → mostraba 15 → 45...). La celda muestra la Σ real vía context.
    if (field === 'areaOtras' && asociadosDe(row.drawId).length > 0) {
      const asociados = asociadosDe(row.drawId);
      const vals = repartirOtrasCanal(val, asociados.length);
      asociados.forEach((chip, i) => updBajanteLL(sectorDe(chip), 'areaOtras', vals[i] ?? 0));
      return;
    }
    if (row.fromCanal && row.drawId != null && row.drawPlanId != null) {
      if (field === 'b' || field === 'h' || field === 'longitud' || field === 'pendiente') {
        if (field === 'pendiente' && (val <= 0 || val > 15)) {
          if (
            avisarDiametroInvalido(
              'La pendiente del canal debe ser mayor que 0% y hasta 15%. Se conserva el valor anterior.',
              'Pendiente no permitida',
            )
          )
            return;
        }
        const key =
          field === 'b'
            ? 'base'
            : field === 'h'
              ? 'altura'
              : field === 'longitud'
                ? 'longitud'
                : 'pendiente';
        writeCanalDimsToDrawing(row.drawId, row.drawPlanId, { [key]: val }, plans);
        return;
      }
      if (row.sector) {
        updCanalSector(row.sector, field, val);
        return;
      }
    }
    updCanalLL(id, field, val);
  };

  // Materiales: routing único del contexto (setMaterialCanal directo — la
  // misma que usan panel y menú). Los materiales viven en el override, no en el glifo.

  // D propuesto por CHIP de bajante asociado ("BALL1-P1"): el chequeo de embocadura usa el
  // D menor de los asociados (conservador) y el N° de chips como N° de bajantes (port hoja 2
  // AA/Z — columnas rojas del Excel, aquí derivadas del dibujo).
  // Tick de refresco del dibujo (mismo trío de eventos que RainwaterContext): el memo de
  // abajo lee storage crudo — sin tick, cambiar D de un bajante en el visor dejaba las
  // columnas "D baj."/"Lámina" con el valor viejo hasta remontar.
  const [diamTick, setDiamTick] = React.useState(0);
  // Re-escaneo del storage cuando el dibujo sincroniza (el D baj. del colgroup se lee crudo):
  // MISMO trío de eventos que RainwaterContext (antes había un 2º listener duplicado sin el
  // evento de hidro — solo el primero de los dos disparaba dos veces por cambio).
  React.useEffect(() => {
    const bump = () => setDiamTick((n) => n + 1);
    window.addEventListener(EV_STORAGE, bump);
    window.addEventListener(EV_SAN_SYNC, bump as EventListener);
    window.addEventListener(EV_HIDRO_SYNC, bump as EventListener);
    return () => {
      window.removeEventListener(EV_STORAGE, bump);
      window.removeEventListener(EV_SAN_SYNC, bump as EventListener);
      window.removeEventListener(EV_HIDRO_SYNC, bump as EventListener);
    };
  }, []);
  const diamPulgPorChip = React.useMemo(() => {
    const map: Record<string, number> = {};
    for (const plan of plans || []) {
      if (plan.nivel == null) continue;
      const data = leerDocDePlan<DrawingData>(plan.id);
      if (!data) continue;
      const suf = pisoCorto(plan.nivel);
      for (const b of data.bajantes || []) {
        if (b.net !== 'll' || b.tipo !== 'bajante') continue;
        const chip = `${String(b.code || b.id).split('-')[0]}-${suf}`;
        // El dibujo guarda el diámetro como etiqueta nominal ('4"'); tramos guardan pulg.
        const rawPulg = (b as { diamDisPulg?: number }).diamDisPulg;
        const pulg =
          rawPulg && rawPulg > 0 ? rawPulg : (entradaPor(DIAM_BAN, 'nom', b.dNominal)?.pulg ?? 0);
        if (pulg > 0) map[chip] = pulg;
      }
    }
    return map;
    // 'diamTick' en deps es intencional: fuerza el re-escaneo del storage (no se lee directo).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans, diamTick]);

  return (
    <section className="card">
      <div className="card-h rain-flex-8">
        <h3 className="card-t">
          <img
            src="/iconos_civilflow/diseno_redes/aguas_lluvias/RALL_Chequeo_canal_cubierta.webp"
            alt="Chequeo canal cubierta"
            width={24}
            height={24}
            className="gas-icon-24"
            loading="lazy"
          />{' '}
          Chequeo capacidad canal recolectora cubierta aguas lluvias
        </h3>
        <div className="ml-auto-x">
          <EditButton edit={edit} setEdit={setEdit} />
        </div>
      </div>
      {!conRecolectora ? (
        <div className="rain-empty-12">Activa el canal recolectora para ver este chequeo.</div>
      ) : (
        <div className="rain-pad-12">
          {/* Ancho mínimo legible (25 columnas): en tablet scrollea en vez de aplastarse. */}
          <TableScroll label="Chequeo de canales de aguas lluvias" className="tbl-wrap-x">
            <table ref={tablaRef} className="tbl rain-table-fix" style={{ minWidth: 1250 }}>
              <colgroup>
                <col data-w="4.5" />
                <col data-w="5.5" />
                <col data-w="3.8" />
                <col data-w="3.4" />
                <col data-w="3.8" />
                <col data-w="3.8" />
                <col data-w="3.8" />
                <col data-w="7" />
                <col data-w="3.2" />
                <col data-w="4.5" />
                <col data-w="4" />
                <col data-w="7.5" />
                <col data-w="3.6" />
                <col data-w="3.4" />
                <col data-w="3.2" />
                <col data-w="3.2" />
                <col data-w="3.6" />
                <col data-w="3.4" />
                <col data-w="3.6" />
                <col data-w="4" />
                <col data-w="3.8" />
                <col data-w="4.2" />
                <col data-w="4.2" />
                <col data-w="4.4" />
                <col data-w="4.2" />
                <col data-w="4.2" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className="col-h ll rain-th10" rowSpan={2}>
                    <InfoPopover texto="Canal recolector de cubierta (CNL) según el dibujo.">
                      Canal
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10" rowSpan={2}>
                    <InfoPopover texto="Bajantes que descargan al canal: definen el N° de bocas y el reparto del caudal.">
                      Bajantes
                      <br />
                      asociados
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-thg10" colSpan={5}>
                    <InfoPopover texto="Áreas que drenan al canal (m²).">ÁREA (m²)</InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-thg10" colSpan={4}>
                    <InfoPopover texto="Método racional aplicado al área efectiva.">
                      CAUDAL DE DISEÑO
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-thg10" colSpan={3}>
                    <InfoPopover texto="Material, rugosidad y pendiente del canal.">
                      CANAL
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ok rain-thg10" colSpan={4}>
                    <InfoPopover texto="Dimensiones de la sección del canal (cm) — manda el dibujo.">
                      SECCIÓN PROPUESTA
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-thg10" colSpan={2}>
                    <InfoPopover texto="Capacidad de la sección y uso del canal.">
                      CAPACIDAD (Manning)
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-thg10" colSpan={2}>
                    <InfoPopover texto="Tirante normal y velocidad del agua en el canal.">
                      FLUJO REAL
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-thg10" colSpan={2}>
                    <InfoPopover texto="Entrega del canal al bajante: embocadura y su altura de agua.">
                      DESCARGA AL BAJANTE
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-thg10" colSpan={2}>
                    <InfoPopover texto="Chequeos de capacidad del canal y de la embocadura.">
                      CHEQUEOS
                    </InfoPopover>
                  </th>
                </tr>
                <tr>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Área de los bajantes que descargan al canal (m²).">
                      Parcial
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Área adicional no dibujada, editable (m²).">
                      Otras
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Área total = Parcial + Otras (m²).">Total</InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Área de muros que descargan sobre el canal (m²).">
                      Muro
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Área efectiva = Total más la mitad del muro vertical.">
                      Efectiva
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Material de la cubierta: define el coeficiente de escorrentía C. Visite el catálogo maestro para más información.">
                      Material
                      <br />
                      cubierta
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Coeficiente de escorrentía del material; sin material elegido el cálculo no se realiza (Q = 0).">
                      Coef.
                      <br />
                      escorr.
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Intensidad de lluvia de diseño (mm/h). Unidad: mm/h.">
                      Intensidad
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Caudal real que llega al canal (L/s). Unidad: L/s.">
                      Q real
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Material del canal: define la rugosidad n. Visite el catálogo maestro para más información.">
                      Material
                      <br />
                      canal
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Rugosidad del material del canal.">Manning</InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Pendiente longitudinal del canal (%) — manda el dibujo. Unidad: porcentaje (%).">
                      Pend.
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ok rain-th10">
                    <InfoPopover texto="Ancho de la base del canal (cm) — editable, escribe al dibujo. Unidad: cm.">
                      Base
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ok rain-th10">
                    <InfoPopover texto="Altura útil del canal (cm) — editable, escribe al dibujo. Unidad: cm.">
                      Altura
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ok rain-th10">
                    <InfoPopover texto="Borde libre sobre el tirante (cm) — editable, default 10. Unidad: cm.">
                      Borde
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ok rain-th10">
                    <InfoPopover texto="Sección total = base más altura más borde libre. Unidad: cm.">
                      Total
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Capacidad máxima de la sección (L/s). Unidad: L/s.">
                      Q máx
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Uso de la capacidad del canal: debe ser ≤ 100%.">
                      Q real/
                      <br />Q máx
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Profundidad del agua en el canal (m). Unidad: m.">
                      Tirante
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Velocidad del agua en el canal (m/s). Unidad: m/s.">
                      Vel.
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Menor diámetro propuesto de los bajantes asociados (pulg). Unidad: pulg.">
                      Diámetro
                      <br />
                      baj.
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="Altura de lámina de agua requerida en la embocadura (m). Unidad: m.">
                      Lámina
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ll rain-th10">
                    <InfoPopover texto="O.K. si el canal tiene capacidad para el caudal real.">
                      Qreal ≤<br />
                      Qmáx
                    </InfoPopover>
                  </th>
                  <th scope="col" className="col-h ok rain-th10">
                    <InfoPopover texto="O.K. si la lámina requerida cabe en la altura útil; sin bajantes: Revisar.">
                      H ≤ h<br />
                      útil
                    </InfoPopover>
                  </th>
                </tr>
              </thead>
              <tbody>
                {canalesLl.length === 0 ? (
                  <tr>
                    <td colSpan={26} className="rain-empty-10">
                      No hay canales. Dibuja canales recolectores en el visor para que aparezcan
                      aquí.
                    </td>
                  </tr>
                ) : (
                  canalesLl.map((c) => (
                    <FilaCanalRow
                      c={c}
                      diamPulgPorChip={diamPulgPorChip}
                      canalBajantes={canalBajantes}
                      onCanalField={onCanalField}
                      setMaterialCanal={setMaterialCanal}
                      edit={edit}
                    />
                  ))
                )}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
    </section>
  );
}
