import { useEffect, useRef } from 'react';
import type { PresupuestoItem } from '../types.ts';

/** APU mínimo que la celda necesita mostrar (código + nombre). */
interface ApuOpcion {
  id: string;
  codigo: string;
  nombre: string;
}

interface Props {
  item: PresupuestoItem;
  apus: ApuOpcion[];
  /** Solo UNA celda está en edición a la vez: la del ítem con este id. */
  activo: boolean;
  onActivar: () => void;
  onCerrar: () => void;
  /** Confirma por id del ítem (no por índice): paginar o filtrar no asigna al ítem equivocado. */
  onCambiar: (apuId: string) => void;
}

/** Celda de APU (Análisis de Precios Unitarios) del presupuesto. En reposo muestra el APU
 *  asignado; al pulsar (o con Enter/Espacio) monta el selector SOLO en esa fila. Antes había
 *  un `<select>` por fila con todo el catálogo: 50 filas × 1.000 APU = 50.000 opciones montadas.
 *  Al cerrar con Escape devuelve el foco al botón de la celda (el usuario seguía editando esa
 *  fila); con Tab o clic fuera NO lo roba: el foco sigue su curso natural. */
export function ApuCell({ item, apus, activo, onActivar, onCerrar, onCambiar }: Props) {
  const apu = apus.find((a) => a.id === item.apu_id);
  const selectRef = useRef<HTMLSelectElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Razón de cierre: SOLO el keydown de Escape lo pone en true; onBlur (clic fuera / Tab)
  // y onChange no lo tocan, y el efecto de abajo lo consume y resetea en ambas ramas.
  // Así el orden en que el navegador dispare blur al desmontar el select no importa.
  const cerroConEscape = useRef(false);

  // Foco por acción del usuario (click/Enter al abrir; Escape al cerrar). `autoFocus` está
  // vetado por jsx-a11y: el foco debe ser consecuencia de la interacción, no del montaje.
  useEffect(() => {
    if (activo) {
      cerroConEscape.current = false;
      selectRef.current?.focus();
      return;
    }
    if (!cerroConEscape.current) return;
    cerroConEscape.current = false;
    // Si la fila salió de la página mientras se cerraba (paginación), buttonRef.current
    // ya es null y el optional-chaining lo ignora sin error: no se enfoca una fila fantasma.
    buttonRef.current?.focus();
  }, [activo]);

  if (activo) {
    return (
      <select
        ref={selectRef}
        className={`cm-sel${item.alerta_sin_apu ? ' cm-sel-alert' : ''}`}
        aria-label="APU"
        value={item.apu_id}
        onChange={(e) => {
          onCambiar(e.target.value);
          onCerrar();
        }}
        onBlur={onCerrar}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            cerroConEscape.current = true;
            onCerrar();
          }
        }}
      >
        <option value="">— sin APU —</option>
        {apus.map((a) => (
          <option key={a.id} value={a.id}>
            {a.codigo} — {a.nombre}
          </option>
        ))}
      </select>
    );
  }
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`cm-sel${item.alerta_sin_apu ? ' cm-sel-alert' : ''}`}
      aria-label={`APU de ${item.descripcion || 'ítem'}`}
      title={apu ? `${apu.codigo} — ${apu.nombre}` : 'Sin APU asignado'}
      onClick={onActivar}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onActivar();
        }
      }}
      style={{ textAlign: 'left', width: '100%', cursor: 'pointer' }}
    >
      {apu ? `${apu.codigo} — ${apu.nombre}` : '— sin APU —'}
    </button>
  );
}
