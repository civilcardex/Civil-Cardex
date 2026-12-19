import { useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { fmt, fmtMoneda, parseNumInput } from '../calc.ts';

/** Texto sin foco del input cuando no hay formato pedido: normaliza la coma decimal a punto; con `format`, agrupa miles estilo en-US. */
function numVal(v: unknown, format?: boolean): string {
  const s = String(v ?? '').replace(/,/g, '.');
  if (s === '' || s === '.' || s === '-') return s;
  const n = parseFloat(s);
  if (isNaN(n)) return s;
  return format ? n.toLocaleString('en-US') : String(v);
}

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: number | string;
  onChange: (v: number) => void;
  decimals?: number;
  format?: boolean;
  /** Muestra el símbolo de la moneda activa (campos de dinero). */
  moneda?: boolean;
  placeholder?: string;
  /** Mensaje de validación ajeno al tecleo en curso (H-04): borda el campo y se anuncia con
   *  role="alert" hasta que el llamador lo quita. Ej: «Escribe 850000 o 850.000,00». */
  error?: string | null;
}

/** Input numérico de los catálogos: acepta coma o punto decimal y notifica el número SOLO cuando la edición queda completa (al salir del campo o con Enter), nunca un prefijo a medias. Con format/moneda muestra separador de miles y símbolo al estar sin foco. Ej: teclear 1,5 y salir → onChange(1.5); «1.234» ambiguo no aplica nada. */
export function NumInput({
  value,
  onChange,
  decimals,
  format,
  moneda,
  placeholder,
  error,
  onKeyDown,
  ...rest
}: Props) {
  const [raw, setRaw] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // H-04: id de error único por instancia (varias instancias en el mismo formulario no
  // pueden compartir `id`: aria-describedby apuntaría al mensaje equivocado).
  const errorId = useId().replace(/:/g, '') + '-num-error';
  const invalid = (raw !== null && raw !== '' && parseNumInput(raw) === null) || Boolean(error);
  useLayoutEffect(() => {
    if (focused && input.current === document.activeElement) input.current?.select();
  }, [focused]);

  const isEmpty =
    !focused &&
    raw === null &&
    (value === 0 || value === null || value === undefined || value === '');
  const displayVal =
    raw !== null
      ? raw
      : focused
        ? String(value)
        : format
          ? moneda
            ? fmtMoneda(Number(value), typeof decimals === 'number' ? decimals : 2)
            : fmt(Number(value), typeof decimals === 'number' ? decimals : 2)
          : typeof decimals === 'number'
            ? Number(value).toFixed(decimals)
            : numVal(value, true);
  // Rechazo VISIBLE tras salir del campo: lo tecleado se conserva con el aviso.
  const rechazo = !focused && raw !== null && raw !== '' && parseNumInput(raw) === null;
  const errorVisible = error ?? (rechazo ? 'Valor no válido.' : null);

  /** Confirma la edición COMPLETA (blur/Enter), nunca un prefijo: mientras se teclea
   *  «1.234» el modelo no recibe «1.23», que quedaba aplicado al rechazarse el texto final. */
  function commit(nv: string | null): boolean {
    if (nv === null || nv.trim() === '') return true; // nada que confirmar
    const n = parseNumInput(nv);
    if (n === null) return false;
    onChange(n);
    return true;
  }
  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    setRaw(e.target.value);
  }
  function handleBlur() {
    setRaw(commit(raw) ? null : raw);
    setFocused(false);
  }
  function handleFocus() {
    setFocused(true);
  }
  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    /* R-06: se confirma el texto vigente ANTES de avanzar. Si es ambiguo, la tecla no se
     * propaga (el consumidor no cierra la fila) y el aviso del campo queda visible. */
    if (e.key === 'Enter' && !e.shiftKey && raw !== null) {
      if (!commit(raw)) {
        e.preventDefault();
        return;
      }
      setRaw(null);
    }
    /* H-01: Escape descarta el borrador tecleado antes de propagar, para que el texto
     * inválido no quede visible cuando el consumidor cierra la fila. */
    if (e.key === 'Escape') setRaw(null);
    onKeyDown?.(e);
  }

  const campo = (
    <input
      ref={input}
      className="cm-ni"
      inputMode="decimal"
      aria-invalid={invalid || undefined}
      aria-describedby={errorVisible ? errorId : undefined}
      {...rest}
      /* Borde rojo del rechazo (H-04): antes el importe ambiguo se descartaba sin señal.
       *  Va DESPUÉS del spread: gana al style del llamador solo cuando hay error. */
      style={{
        ...(rest.style as React.CSSProperties | undefined),
        ...(invalid
          ? {
              borderColor: 'var(--err, #F04545)',
              outline: '1px solid var(--err, #F04545)',
            }
          : null),
      }}
      value={isEmpty && !error ? '' : displayVal}
      onChange={handleChange}
      onBlur={handleBlur}
      onFocus={handleFocus}
      onKeyDown={handleKeyDown}
    />
  );

  return (
    <div className="cm-num-wrap">
      {campo}
      {isEmpty && !error && placeholder ? (
        <span className="cm-ni-placeholder">{placeholder}</span>
      ) : null}
      {errorVisible ? (
        <span id={errorId} role="alert" className="cm-num-error">
          {errorVisible}
        </span>
      ) : null}
    </div>
  );
}
