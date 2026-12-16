/** Ayuda normativa de una celda o comprobación: estado visible, cita con edición/numeral y
 *  enlace oficial. El texto sale al pasar el puntero o al enfocar; el botón «i» abre el panel
 *  navegable con teclado. Escape cierra y devuelve el foco al botón.
 *  Ej: NO CUMPLE · RNE IS.010 2.3.f: 2,20 m/s > 1,90 m/s (DN 15). */
import { useEffect, useId, useRef, useState } from 'react';
import type { ChequeoNormativo } from '../../lib/normative/evaluate.ts';

/** Texto de la tooltip según el estado: una referencia nunca se llama cumplimiento local. */
export function textoAyuda(c: ChequeoNormativo): string {
  const medida =
    c.valor !== null && c.limite !== null
      ? `${c.valor} ${c.unidad} ${c.estado === 'CUMPLE' ? '≤' : '≥'} ${c.limite} ${c.unidad}`
      : '';
  switch (c.estado) {
    case 'CUMPLE':
      return `Cumple · ${c.cita}. ${medida} ${c.nota ?? ''}`.trim();
    case 'NO CUMPLE':
      return `No cumple · ${c.cita}. ${medida}`.trim();
    case 'REFERENCIAL':
      return `Para este campo se toma como referencia técnica ${c.cita} para predimensionamiento. Validación reglamentaria local pendiente.`;
    case 'CRITERIO':
      return `${c.cita}: valor provisional / supuesto editable.${c.limite !== null ? ` Límite aplicado ${c.limite} ${c.unidad}.` : ''} ${c.nota ?? ''}`.trim();
    case 'REVISION':
      return `Revisión manual requerida · ${c.cita}. Falta: ${c.faltan.join(', ')}.`;
    case 'PENDIENTE':
      return `Pendiente · ${c.cita}. Falta: ${c.faltan.join(', ')}.`;
    case 'NO APLICA':
      return `No aplica · ${c.cita}. ${c.nota ?? ''}`.trim();
    default:
      return `Sin calcular · ${c.cita}. Falta: ${c.faltan.join(', ')}.`;
  }
}

/** Etiqueta corta del estado, siempre visible en la celda. */
export function etiquetaEstado(c: ChequeoNormativo): string {
  switch (c.estado) {
    case 'CUMPLE':
      return 'Cumple';
    case 'NO CUMPLE':
      return 'No cumple';
    case 'REFERENCIAL':
      return 'Referencial';
    case 'CRITERIO':
      return 'Supuesto';
    case 'REVISION':
      return 'Revisión manual';
    case 'PENDIENTE':
      return 'Pendiente';
    case 'NO APLICA':
      return 'No aplica';
    default:
      return 'Sin calcular';
  }
}

export function NormativeInfo({ check }: { check: ChequeoNormativo }) {
  const id = useId();
  const [hover, setHover] = useState(false);
  const [open, setOpen] = useState(false);
  const botonRef = useRef<HTMLButtonElement>(null);
  const enlaceRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (open) enlaceRef.current?.focus();
  }, [open]);

  const cerrar = (): void => {
    setOpen(false);
    botonRef.current?.focus();
  };

  return (
    <span
      className="ds-norm-info"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, position: 'relative' }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <span aria-live="polite">{etiquetaEstado(check)}</span>
      <button
        ref={botonRef}
        type="button"
        aria-label={`Ayuda normativa de ${check.reglaId}`}
        aria-describedby={hover && !open ? `${id}-tip` : undefined}
        aria-expanded={open}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) cerrar();
        }}
        style={{
          width: 18,
          height: 18,
          borderRadius: '50%',
          border: '1px solid currentColor',
          background: 'transparent',
          color: 'inherit',
          fontSize: 11,
          lineHeight: '16px',
          padding: 0,
          cursor: 'pointer',
        }}
      >
        i
      </button>
      {hover && !open ? (
        <span
          id={`${id}-tip`}
          role="tooltip"
          style={{
            position: 'absolute',
            zIndex: 20,
            bottom: '100%',
            left: 0,
            width: 280,
            padding: 8,
            background: 'var(--bg2)',
            color: 'var(--txt)',
            border: '1px solid var(--line)',
            borderRadius: 6,
            fontSize: 12,
            whiteSpace: 'normal',
          }}
        >
          {textoAyuda(check)}
        </span>
      ) : null}
      {open ? (
        <span
          style={{
            position: 'absolute',
            zIndex: 21,
            bottom: '100%',
            left: 0,
            width: 300,
            padding: 10,
            background: 'var(--bg2)',
            color: 'var(--txt)',
            border: '1px solid var(--line)',
            borderRadius: 6,
            fontSize: 12,
            whiteSpace: 'normal',
          }}
        >
          <span style={{ display: 'block', marginBottom: 6 }}>{textoAyuda(check)}</span>
          {check.url ? (
            <a
              ref={enlaceRef}
              href={check.url}
              target="_blank"
              rel="noreferrer"
              onKeyDown={(e) => {
                if (e.key === 'Escape') cerrar();
              }}
            >
              Abrir fuente oficial
            </a>
          ) : null}
          <button type="button" onClick={cerrar} style={{ display: 'block', marginTop: 6 }}>
            Cerrar
          </button>
        </span>
      ) : null}
    </span>
  );
}
