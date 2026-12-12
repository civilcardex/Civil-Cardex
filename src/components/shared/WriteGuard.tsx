import {
  createContext,
  useCallback,
  useContext,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react';

/** ¿La cuenta puede editar lo que la rodea? Fuera de un WriteGuard es true (una tabla sin
 *  candado no cambia de comportamiento). Ej: un lector recibe false dentro del workspace y
 *  sus botones de edición quedan bloqueados. */
const EditableCtx = createContext(true);

export function usePuedeEditar(): boolean {
  return useContext(EditableCtx);
}

/** Lo que un lector puede seguir usando: navegación, acordeones, controles marcados como
 *  consulta (`data-lectura`) y enlaces. */
const PERMITIDOS = 'nav, summary, [aria-expanded], [data-lectura], a[href], input[type="search"]';

/** Controles que MUTAN algo con un clic; los campos de texto se dejan enfocar (copiar). */
const CONTROLES_BLOQUEADOS =
  'button, [role="button"], select, input:not([type="text"]):not([type="search"]):not([type="email"]):not([type="url"]):not([type="tel"]):not([type="password"]):not([type="number"])';

/** Teclas que solo mueven el foco o el cursor: nunca se bloquean en un campo. */
const TECLAS_NAVEGACION = new Set([
  'Tab',
  'Escape',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

const AVISO = 'Solo lectura: esta acción requiere permiso de edición.';

function permitido(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(PERMITIDOS) !== null;
}

function campoDe(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement)) return null;
  const campo = target.closest('input, textarea, select, [contenteditable="true"]');
  return campo instanceof HTMLElement ? campo : null;
}

interface Props {
  /** false = solo lectura: bloquea edición y anuncia el estado; true = todo pasa. */
  puedeEditar: boolean;
  children: ReactNode;
}

/** Candado de solo lectura por contenedor (defensa en profundidad; la BD (Base de Datos) es el candado real): en captura bloquea clics, escritura, envíos y pegar/soltar.
 *  Deja pasar navegación, acordeones y `data-lectura`. Ej: un lector consulta/exporta, pero «Guardar» no dispara. */
export default function WriteGuard({ puedeEditar, children }: Props) {
  const [aviso, setAviso] = useState('');
  const anunciar = useCallback(() => setAviso(AVISO), []);

  const bloquear = (evento: { preventDefault: () => void; stopPropagation: () => void }) => {
    evento.preventDefault();
    evento.stopPropagation();
    anunciar();
  };

  const onClick = (evento: MouseEvent) => {
    if (puedeEditar || permitido(evento.target)) return;
    const el = evento.target as Element | null;
    if (el?.closest(CONTROLES_BLOQUEADOS) || el?.closest('label')) bloquear(evento);
  };

  /** Bloquea la escritura por teclado del lector salvo navegación y copiar (Ctrl/Cmd+C o Ctrl/Cmd+A) en campos.
   *  Enter/espacio sobre un control enfocado equivale a clic y se bloquea; en un select las flechas cambian el valor y no son navegación segura. Ej: lector pulsa «a» en un input → aviso de solo lectura. */
  const onKeyDown = (evento: KeyboardEvent) => {
    if (puedeEditar || permitido(evento.target)) return;
    const campo = campoDe(evento.target);
    if (!campo) {
      // Enter/espacio sobre un control enfocado equivale a un clic.
      if (evento.key === 'Enter' || evento.key === ' ') bloquear(evento);
      return;
    }
    // En un <select> las flechas CAMBIAN el valor: solo Tab/Escape son navegación segura.
    if (TECLAS_NAVEGACION.has(evento.key) && campo.tagName !== 'SELECT') return;
    if (evento.key === 'Tab' || evento.key === 'Escape') return;
    // Copiar/seleccionar todo es lectura, no edición.
    if ((evento.ctrlKey || evento.metaKey) && ['c', 'a'].includes(evento.key.toLowerCase())) {
      return;
    }
    bloquear(evento);
  };

  const onBeforeInput = (evento: {
    target: EventTarget | null;
    preventDefault: () => void;
    stopPropagation: () => void;
  }) => {
    if (puedeEditar || permitido(evento.target)) return;
    if (campoDe(evento.target)) bloquear(evento);
  };

  const onSubmit = (evento: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (!puedeEditar) bloquear(evento);
  };

  return (
    <div
      style={{ display: 'contents' }}
      onClickCapture={onClick}
      onKeyDownCapture={onKeyDown}
      onBeforeInputCapture={onBeforeInput}
      onPasteCapture={onBeforeInput}
      onCutCapture={onBeforeInput}
      onDropCapture={onBeforeInput}
      onSubmitCapture={onSubmit}
    >
      <EditableCtx.Provider value={puedeEditar}>
        {!puedeEditar && (
          <p role="status" className="sr-only">
            {aviso || 'Solo lectura'}
          </p>
        )}
        {children}
      </EditableCtx.Provider>
    </div>
  );
}
