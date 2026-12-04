/** Ayuda en globo sobre la API NATIVA Popover: el globo vive en la capa superior del navegador,
 *  así el scroll del contenedor (tablas con overflow) no lo recorta. Abre con ratón (mouseenter,
 *  cierra al salir), teclado (foco abre, Escape cierra) y toque (tap fuera cierra — light
 *  dismiss). Ej: <InfoPopover texto="Clase I: producto no combustible en cajas de cartón.">
 *  Clase de mercancía</InfoPopover>. */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';

/** Gracia (ms) al salir del disparador antes de cerrar: da tiempo a cruzar los ~6 px hacia el
 *  globo; si el puntero entra al globo, el cierre se cancela (los paneles con tablas se leen
 *  con calma). Salir del globo cierra igual. */
const PLAZO_CRUCE_MS = 200;

/** Núcleo del disparador: botón + globo popover enlazados por useId, con posicionamiento fixed
 *  al abrirse (bajo el botón; si abajo no cabe un panel alto, encima), sin salirse de la
 *  ventana. */
function GloboAyuda({
  texto,
  claseBtn,
  claseGloboExtra = '',
  estiloBtn,
  children,
}: {
  /** Contenido del globo: texto plano o un ReactNode rico (tablas, listas). */
  texto: ReactNode;
  /** Clase del botón: 'tip-label' (la etiqueta de texto plano es el disparador). */
  claseBtn: string;
  /** Clase modificadora del globo (ej: 'tip-globo-wide' para paneles ricos). */
  claseGloboExtra?: string;
  /** Ajustes para que el botón iguale la etiqueta que reemplaza. */
  estiloBtn?: CSSProperties;
  /** El texto del disparador (children JSX: la etiqueta envuelta). */
  children: ReactNode;
}) {
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const globo = useRef<HTMLDivElement>(null);
  /* aria-expanded en vivo: la verdad es el evento toggle del popover (sin estado duplicado). */
  const [abierto, setAbierto] = useState(false);
  const cierrePlazo = useRef<number | null>(null);
  /* Sin «anchor positioning» en todos los navegadores: al abrirse se coloca bajo el botón,
     sin salirse de la ventana (el evento toggle avisa del estado abierto/cerrado). */
  useEffect(() => {
    const g = globo.current;
    if (!g) return;
    const colocar = (): void => {
      const b = btn.current?.getBoundingClientRect();
      if (!b) return;
      const ancho = g.offsetWidth;
      const alto = g.offsetHeight;
      g.style.left = `${Math.max(8, Math.min(b.left + b.width / 2 - ancho / 2, window.innerWidth - ancho - 8))}px`;
      let top = b.bottom + 6;
      if (top + alto > window.innerHeight - 8 && b.top - alto - 6 >= 8) top = b.top - alto - 6;
      g.style.top = `${top}px`;
    };
    const alAlternar = (): void => setAbierto(g.matches(':popover-open'));
    g.addEventListener('toggle', colocar);
    g.addEventListener('toggle', alAlternar);
    return () => {
      g.removeEventListener('toggle', colocar);
      g.removeEventListener('toggle', alAlternar);
    };
  }, []);
  const cierra = (): void => {
    const g = globo.current;
    if (g && typeof g.hidePopover === 'function' && g.matches(':popover-open')) g.hidePopover();
  };
  const cancelaCierre = (): void => {
    if (cierrePlazo.current !== null) {
      window.clearTimeout(cierrePlazo.current);
      cierrePlazo.current = null;
    }
  };
  const programaCierre = (): void => {
    cancelaCierre();
    cierrePlazo.current = window.setTimeout(() => {
      cierrePlazo.current = null;
      cierra();
    }, PLAZO_CRUCE_MS);
  };
  /* Navegadores sin la API Popover: el globo queda oculto por CSS y no se lanza nada. */
  const abre = (): void => {
    cancelaCierre();
    const g = globo.current;
    if (g && typeof g.showPopover === 'function' && !g.matches(':popover-open')) g.showPopover();
  };
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={claseBtn}
        style={estiloBtn}
        aria-expanded={abierto}
        aria-describedby={id}
        popoverTarget={id}
        popoverTargetAction="show"
        onMouseEnter={abre}
        onMouseLeave={programaCierre}
        onFocus={abre}
        onBlur={cierra}
      >
        {children}
      </button>
      <div
        ref={globo}
        id={id}
        popover="auto"
        role="tooltip"
        className={`rci-tip-globo${claseGloboExtra ? ` ${claseGloboExtra}` : ''}`}
        onMouseEnter={cancelaCierre}
        onMouseLeave={programaCierre}
      >
        {texto}
      </div>
    </>
  );
}

/** CASO 2 — la etiqueta EXISTENTE se vuelve el disparador: botón de texto plano (fondo
 *  transparente, sin borde, misma fuente/color del contexto, cursor help y subrayado punteado
 *  como pista discreta). SIN símbolo «?» extra. Ej:
 *  <InfoPopover texto="Se guarda en MAYÚSCULA. El primer piso que lo define es el ★.">
 *    Nivel tipo</InfoPopover>. */
export function InfoPopover({
  texto,
  children,
  etiquetaEstilo,
  ancha = false,
}: {
  texto: ReactNode;
  children: ReactNode;
  /** Estilos para que el botón iguale la etiqueta que reemplaza (ej: la del modal de zonas). */
  etiquetaEstilo?: CSSProperties;
  /** Globo ancho para contenido rico (tablas): clase tip-globo-wide, min(480px, 92vw). */
  ancha?: boolean;
}) {
  return (
    <GloboAyuda
      texto={texto}
      claseBtn="tip-label"
      claseGloboExtra={ancha ? 'tip-globo-wide' : ''}
      estiloBtn={etiquetaEstilo}
    >
      {children}
    </GloboAyuda>
  );
}
