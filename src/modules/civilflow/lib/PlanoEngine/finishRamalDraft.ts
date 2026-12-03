import {
  NETS,
  allocNetNumber,
  allocTributaryNumber,
  rootTributarioLabel,
  uniqRamalId,
  type PlanoRamal,
  type IPlanoEngineCore,
} from './PlanoState.ts';
import { angleAtHalfLength } from './drawingAngles.ts';
import { DEFAULT_PENDIENTE_PCT } from '../../constants';
import { calculateRamalLength } from './ramalMeasure.ts';
import { detectTributaryPadre } from './junctionAutoSplit.ts';
import { _nextLabel, _midpoint } from './drawingUtils.ts';
import { detectarCanalEnExtremos } from './channelAssociation';

/** Prepara los datos del ramal, reserva su número y orienta la salida de canal antes de validar. */
export function prepararRamalNuevo(
  engine: IPlanoEngineCore,
  activo: NonNullable<IPlanoEngineCore['activeRamal']>,
) {
  const def = engine._ramalDefaults || { material: '', diametro: '', pendiente: 0 };
  // El 2" con que nacen los ramales san/vent sin default es un VALOR POR DEFECTO, no una
  // elección: la herencia de diámetro (más abajo) puede mejorarlo con el mayor de los
  // ramales que toca. Un def.diametro explícito del usuario nunca se sobreescribe.
  const diametroBornDefault = !def.diametro;
  const net = NETS.find((n) => n.id === activo.net);
  const netPfx = net ? net.lbl : 'R';
  const isTrib = engine.tipoTramo === 'tributario' && activo.net !== 'rci';
  // Autodetección de padre prioriza geometría: evita stale RS1 cuando barra quedó en RS1
  const autoPadre = isTrib ? detectTributaryPadre(engine, activo.pts, activo.net) : null;
  const padreId = isTrib ? autoPadre || engine.padreTributario : null;
  const padreObj = padreId ? engine.ramales.find((r) => r.id === padreId) : null;
  const padreLbl = padreId
    ? padreObj?.tipo === 'tributario'
      ? rootTributarioLabel(engine.ramales, padreId)
      : padreObj?.label || padreId
    : '';
  const cnt = isTrib
    ? allocTributaryNumber(engine, padreLbl)
    : allocNetNumber(engine, activo.net, 'ramal', (n) =>
        engine.ramales.some((r) => r.id === `${netPfx}${n}` || r.label === `${netPfx}${n}`),
      );
  const id = isTrib ? uniqRamalId() : netPfx + cnt;
  // RAMAL DE CANAL (orig. usuario): un extremo del trazo dentro del rect de un canal ll marca
  // el ramal como "sale de canal". La detección va ANTES de derivar ángulo/etiqueta para que,
  // si el canal quedó en la LLEGADA, la polilínea se invierta aquí y TODO lo que sigue (flecha,
  // validación de flujo, asociación a bajante) nazca en orientación canal→bajante.
  let canalOrigenId: string | null = null;
  if (activo.net === 'll' && !isTrib && activo.pts.length >= 2) {
    const det = detectarCanalEnExtremos(engine, activo.pts);
    if (det.canal) {
      canalOrigenId = det.canal.id;
      if (det.voltear) activo.pts = activo.pts.toReversed();
    }
  }
  const firstAngle = angleAtHalfLength(activo.pts);

  const [midX, midY] = _midpoint(activo.pts);
  const labelX = midX;
  const labelY = midY;

  const r: PlanoRamal = {
    id,
    net: activo.net,
    tipo: activo.tipo,
    padre: padreId,
    pts: activo.pts,
    totalL: calculateRamalLength(activo.pts, engine),
    label: isTrib && padreId ? `T${cnt}${padreLbl}` : _nextLabel(engine),
    ini: '',
    fin: '',
    piso: String(engine.nivelActual?.n ?? ''),
    dz: '',
    uc: 0,
    labelX: labelX,
    labelY: labelY,
    labelAngle: firstAngle,
    material: def.material || '',
    // Ítem usuario (diámetro inicial): todo trazo nace SIN diámetro asignado — solo un
    // default explícito del usuario (def.diametro) o una acción posterior (asignar aparato,
    // herencia de ramales que toca) lo establece. Sin default manda '' (el cierre marca
    // "Diámetros pendientes" hasta asignarlo). EXCEPCIÓN (orig. usuario): la red de
    // ventilación nace en 2" (igual que sus bajantes/montantes) — cuenta como default de
    // regla, no explícito: la herencia aún puede mejorarlo (diametroBornDefault intacto).
    diametro: def.diametro || (activo.net === 'vent' ? '2"' : ''),
    // Ítem 4: los ramales sanitarios nuevos nacen con pendiente por defecto 2% cuando no se
    // eligió explícitamente otra. El default del selector para san ya trae DEFAULT_PENDIENTE_PCT
    // desde PdfViewer; este fallback cubre el caso de _ramalDefaults ausente o pendiente sin
    // valor (0/null). Otras redes conservan su default.
    pendiente:
      activo.net === 'san' && (typeof def.pendiente !== 'number' || def.pendiente === 0)
        ? DEFAULT_PENDIENTE_PCT
        : typeof def.pendiente === 'number'
          ? def.pendiente
          : 0,
    bloqueado: true,
    showLength: true,
    showName: true,
    showGuide: true,
    showFlowDir: true,
    showMatDiamPend: true,
  };
  return { r, isTrib, canalOrigenId, diametroBornDefault };
}
