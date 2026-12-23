/** Chip de estado de un tramo de la ruta de gabinetes RCI (Red Contra Incendio): color, tono,
 *  etiqueta y ayuda por resultado del cálculo. Ej: 'V alta' con 7,20 m/s → chip rojo «Velocidad
 *  alta · 7,20 m/s» con el detalle en globo. */
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';

/** Estilo del chip de estado de la ruta: color y tono por resultado. */
const CHIP_ESTADO: Record<
  string,
  { fg: string; bg: string; bd: string; title: string; label?: string }
> = {
  OK: {
    fg: 'var(--succ, #5DBB83)',
    bg: 'rgba(93,187,131,.14)',
    bd: 'rgba(93,187,131,.55)',
    title: 'Tramo dentro de los límites de velocidad y presión',
  },
  'P alta': {
    label: 'Presión alta',
    fg: 'var(--err, #F04545)',
    bg: 'rgba(240,69,69,.13)',
    bd: 'rgba(240,69,69,.5)',
    title: 'Presión por encima del límite de los componentes en este tramo',
  },
  'P baja': {
    label: 'Presión baja',
    fg: 'var(--err, #F04545)',
    bg: 'rgba(240,69,69,.13)',
    bd: 'rgba(240,69,69,.5)',
    title: 'Presión por debajo del mínimo requerido en la salida de este piso',
  },
  'V alta': {
    label: 'Velocidad alta',
    fg: 'var(--err, #F04545)',
    bg: 'rgba(240,69,69,.13)',
    bd: 'rgba(240,69,69,.5)',
    title: 'La velocidad supera el máximo del proyecto. Revise el diámetro del tramo.',
  },
  'Válv. reguladora': {
    label: 'Válvula reguladora',
    fg: '#E0A400',
    bg: 'rgba(224,164,0,.15)',
    bd: 'rgba(224,164,0,.5)',
    title: 'La salida de manguera de este piso exige válvula reguladora',
  },
  'Falta reguladora': {
    label: 'Falta reguladora',
    fg: 'var(--err, #F04545)',
    bg: 'rgba(240,69,69,.13)',
    bd: 'rgba(240,69,69,.5)',
    title: 'Se requiere válvula reguladora y la columna V. reg. está en «No» (Tipologías)',
  },
  Incompleto: {
    fg: 'var(--txt3)',
    bg: 'rgba(148,163,178,.12)',
    bd: 'var(--line)',
    title: 'Faltan datos o el cálculo del tramo no cerró',
  },
  'Sin tramo': {
    fg: 'var(--txt2)',
    bg: 'rgba(148,163,178,.10)',
    bd: 'var(--line)',
    title: 'El cuarto de bombas aún no tiene tramo guardado: créelo con el botón',
  },
};

/** Chip con popover de estado de un tramo. Ej: <ChipEstado estado="P baja" valor="96,00 psi" />. */
export function ChipEstado({
  estado,
  detalle,
  valor,
}: {
  estado: string;
  detalle?: string | null;
  valor?: string;
}) {
  const s = CHIP_ESTADO[estado] ?? {
    fg: 'var(--txt2)',
    bg: 'transparent',
    bd: 'var(--line)',
    title: '',
  };
  const label = s.label ?? estado;
  return (
    <InfoPopover
      texto={
        <div style={{ borderLeft: `3px solid ${s.fg}`, paddingLeft: 10, overflowWrap: 'anywhere' }}>
          <strong style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>
            {label}
            {valor && ` · ${valor}`}
          </strong>
          {detalle || s.title}
        </div>
      }
      etiquetaEstilo={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '1px 8px',
        borderRadius: 999,
        fontSize: 11.5,
        fontWeight: 700,
        lineHeight: 1.5,
        color: s.fg,
        background: s.bg,
        border: `1px solid ${s.bd}`,
        whiteSpace: 'nowrap',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          background: 'currentColor',
          flexShrink: 0,
        }}
      />
      {label}
    </InfoPopover>
  );
}
