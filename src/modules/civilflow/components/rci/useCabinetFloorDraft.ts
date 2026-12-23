/** Borrador local de la celda Leq (Longitud Equivalente, Leq) de la ruta de gabinetes RCI (Red
 *  Contra Incendio): se confirma al salir o con Enter, Escape lo descarta y lo inválido queda
 *  visible sin guardar. Ej: teclear '10,5' y salir guarda 10.5; '-3' enfoca la celda con aviso. */
import { useRef, useState, type KeyboardEvent } from 'react';
import { validarLeq, valorLeqPersistido, type ErrorLeq } from './cabinetLeq.ts';
import type { FilaGab } from './cabinetTypes.ts';

/** Estado y manejadores de edición de la Leq de todas las celdas de la tabla Ruta. */
export function useCabinetFloorDraft(
  alCambiarError?: (error: ErrorLeq | null) => void,
  onLeqManual?: (fila: FilaGab, cuartoIdx: number | null, valor: number | null) => void,
) {
  /* Borrador local de la celda enfocada: se confirma al salir/Enter (patrón Nivel tipo de Pisos);
   * Escape lo descarta sin tocar lo guardado. Lo inválido queda visible, no se guarda y se refocaliza. */
  const [draft, setDraft] = useState<{ clave: string; val: string } | null>(null);
  const [error, setError] = useState<ErrorLeq | null>(null);
  const baselineRef = useRef(new Map<string, string>());
  const dirtyRef = useRef(new Map<string, string>());
  const cancelRef = useRef(new Set<string>());

  const limpiar = (clave: string): void => {
    dirtyRef.current.delete(clave);
    setDraft((d) => (d?.clave === clave ? null : d));
    if (error?.clave === clave) {
      setError(null);
      alCambiarError?.(null);
    }
  };
  /* Confirmación (blur/Enter): vacío = Auto; válido ≥0 persiste (coma o punto); inválido/negativo
   * no guarda, mantiene la edición y devuelve el foco a la celda con la causa en su title. */
  const confirmar = (
    clave: string,
    f: FilaGab,
    cuartoIdx: number | null,
    crudo: string,
    input: HTMLInputElement,
  ): boolean => {
    if (cancelRef.current.has(clave)) {
      cancelRef.current.delete(clave);
      return false;
    }
    if (!dirtyRef.current.has(clave)) {
      setDraft((d) => (d?.clave === clave ? null : d));
      return true;
    }
    const validado = validarLeq(crudo);
    if (!validado.valida) {
      const msg = validado.msg;
      setError({ clave, msg });
      alCambiarError?.({ clave, msg });
      input.focus();
      return false;
    }
    limpiar(clave);
    onLeqManual?.(f, cuartoIdx, validado.valor);
    return true;
  };

  /** Guarda la base visible al entrar a la celda: sin teclear no se persiste nada (H-03). */
  const onFocus = (clave: string, input: HTMLInputElement): void => {
    if (draft?.clave !== clave) baselineRef.current.set(clave, input.value);
  };

  /** Registra el tecleo en el borrador y marca la celda como sucia solo si difiere de la base. */
  const onChange = (clave: string, f: FilaGab, v: string): void => {
    setDraft({ clave, val: v });
    if (v === (baselineRef.current.get(clave) ?? valorLeqPersistido(f)))
      dirtyRef.current.delete(clave);
    else dirtyRef.current.set(clave, v);
    if (error?.clave === clave) {
      setError(null);
      alCambiarError?.(null);
    }
  };

  /** Confirma al salir de la celda: devuelve true si el borrador quedó resuelto. */
  const onBlur = (
    clave: string,
    f: FilaGab,
    cuartoIdx: number | null,
    input: HTMLInputElement,
  ): boolean => confirmar(clave, f, cuartoIdx, input.value, input);

  /** Enter confirma y saca el foco; Escape deshace solo esta celda antes del blur. */
  const onKeyDown = (
    clave: string,
    f: FilaGab,
    cuartoIdx: number | null,
    e: KeyboardEvent<HTMLInputElement>,
  ): void => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (confirmar(clave, f, cuartoIdx, e.currentTarget.value, e.currentTarget))
        e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      /* Deshacer solo esta celda: se devuelve lo persistido antes del blur. */
      cancelRef.current.add(clave);
      dirtyRef.current.delete(clave);
      setDraft((d) => (d?.clave === clave ? null : d));
      if (error?.clave === clave) {
        setError(null);
        alCambiarError?.(null);
      }
      e.currentTarget.value = valorLeqPersistido(f);
      e.currentTarget.blur();
    }
  };

  return { draft, error, limpiar, onFocus, onChange, onBlur, onKeyDown };
}

export type CabinetFloorDraft = ReturnType<typeof useCabinetFloorDraft>;
