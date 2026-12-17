import { useState, useRef, useEffect } from 'react';
import { escribirSl, faltaGabineteDibujado, type RciStripLectura } from './rciStripState.ts';
import { type RocCuenta } from './useRciStripSync.ts';
import { solicitarAyuda } from '../../../../components/help/helpContext.ts';

/* ── Franja RCI: mismos fondos/bordes/tipografía que el control de grosor para no romper
   la línea de la barra. ── */
/* Estilos de la franja S/L movidos a controls.css (.rci-strip-*): pills, foco azul RCI,
 * separador degradado — la estética del resto del visor (ped. usuario 2026-12-04). */

/** Franja rci (Red Contra Incendio) del visor: inputs S (m, separación entre rociadores) y L (m,
 * separación entre ramales) más contadores; escriben en la tipología base vía escribirSl al
 * salir del campo o con Enter (acepta coma decimal). Ej: S=3,5 m en riesgo leve se guarda en la
 * base y se propaga a los pisos del nivel tipo; sin tipología, los inputs quedan deshabilitados. */
export function RciSlStrip({ lectura, cuenta }: { lectura: RciStripLectura; cuenta: RocCuenta }) {
  const [borrador, setBorrador] = useState<{ k: 'S' | 'L'; val: string } | null>(null);
  const [error, setError] = useState<{ k: 'S' | 'L'; msg: string } | null>(null);
  /** Marca de «salida ya resuelta» (Enter confirmó o Escape canceló) para que la pérdida de foco
   * automática posterior no confirme dos veces. Ej: Enter confirma S, el campo pierde foco y esa
   * segunda salida se ignora; la marca se limpia al volver a entrar al campo o al cambiar de
   * piso. */
  const salidaRef = useRef<'enter' | 'escape' | null>(null);
  /* Cambiar de piso descarta el borrador inválido pendiente: el aviso pertenece al piso anterior. */
  useEffect(() => {
    setBorrador(null);
    setError(null);
    salidaRef.current = null;
  }, [lectura.planId]);
  const conTipo = !!lectura.tipologia;
  const valorDe = (k: 'S' | 'L'): string => {
    if (borrador && borrador.k === k) return borrador.val;
    const v = lectura.fila[k];
    return v === undefined || v === null || v === '' ? '' : String(v);
  };
  /** Confirma el borrador de S (m, entre rociadores) o L (m, entre ramales) llamando a escribirSl.
   * Resuelve `false` si se rechaza (fuera de rango, copia local o servidor caídos, H-6):
   * el borrador NO se limpia, el error queda visible y Escape cancela volviendo al valor
   * vigente. Solo con `ok:true` (save confirmado) se limpia el input. */
  const comprometer = async (k: 'S' | 'L'): Promise<boolean> => {
    if (!borrador || borrador.k !== k) return true;
    const txt = borrador.val.trim();
    if (txt === '') {
      /* vacío = sin cambio (el placeholder ya muestra la global) */
      setBorrador(null);
      setError(null);
      return true;
    }
    const res = await escribirSl(lectura.planId, k, txt);
    if (!res.ok) {
      setError({ k, msg: res.motivo });
      return false;
    }
    setBorrador(null);
    setError(null);
    /* El EV_RCI_VIVO_SAVED que escribirSl emite relee el espejo en ViewerStage. */
    return true;
  };
  const input = (k: 'S' | 'L') => {
    const etiqueta =
      k === 'S' ? 'S (m): separación entre rociadores' : 'L (m): separación entre ramales';
    const titleTip = conTipo
      ? `Tipología: ${lectura.nombreTipologia} — edita la base y propaga a los pisos del nivel tipo`
      : 'Piso sin tipología (¿riesgo «Sin rociadores»?): asígnele criterios en la pestaña RCI';
    const errK = error && error.k === k ? error.msg : null;
    return (
      <input
        type="text"
        inputMode="decimal"
        value={valorDe(k)}
        placeholder={k === 'S' ? lectura.globalS : lectura.globalL}
        aria-label={`${etiqueta} — ${conTipo ? lectura.nombreTipologia : 'sin tipología'}`}
        title={errK ? `${titleTip} · ${errK}` : titleTip}
        disabled={!conTipo}
        onFocus={() => {
          salidaRef.current = null;
        }}
        onChange={(e) => {
          setBorrador({ k, val: e.target.value });
          setError(null);
        }}
        onBlur={() => {
          if (salidaRef.current) {
            salidaRef.current = null;
            return;
          }
          /* Sin re-enfocar al fallar (trampa de teclado, WCAG 2.1.2): el error queda
           * visible y el usuario sale del campo cuando quiera; el borrador no se guardó. */
          void comprometer(k);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            /* Capturar el input ANTES del await: el evento sintético (currentTarget null)
               ya no existe cuando la promesa resuelve. */
            const input = e.currentTarget;
            void comprometer(k).then((ok) => {
              if (ok) {
                salidaRef.current = 'enter';
                input.blur();
              }
            });
          } else if (e.key === 'Escape') {
            salidaRef.current = 'escape';
            setBorrador(null);
            setError(null);
            e.currentTarget.blur();
          }
        }}
        className={errK ? 'rci-strip-input rci-strip-err' : 'rci-strip-input'}
      />
    );
  };
  return (
    <>
      <div className="rci-strip-group">
        <span className="rci-strip-label">S (m)</span>
        {input('S')}
        <div className="rci-strip-sep" aria-hidden="true" />
        <span className="rci-strip-label">L (m)</span>
        {input('L')}
        {/* Aviso VISIBLE del rango (no solo el borde rojo/tooltip): el valor no se guarda
            hasta que entre en el rango del riesgo o se cancele con Escape. */}
        {error ? (
          <span role="alert" className="rci-strip-msg-err">
            {error.msg}
          </span>
        ) : null}
      </div>
      {lectura.tipologia ? (
        <div className="rci-strip-badge" title={`Tipología: ${lectura.nombreTipologia}`}>
          Requeridos <b>{lectura.tipologia.roc.Nreq}</b>
        </div>
      ) : null}
      <div className="rci-strip-badge">
        Dibujados <b>{cuenta.dibujados}</b> · En flujo <b>{cuenta.enFlujo}</b>
      </div>
      {faltaGabineteDibujado(lectura.fila, cuenta.gabDibujado) ? (
        // Deep-link a la ayuda del Visor (grupo de herramientas, título exacto de cf:visor):
        // solicita la apertura; la navbar la abre al cablear usePeticionAyuda (pendiente de integración).
        <button
          type="button"
          className="rci-strip-badge rci-strip-warn"
          title="Este piso tiene salida definida en Pisos del edificio, pero no hay gabinete dibujado en este plano. Dibújelo con la herramienta Gabinete (tecla J)."
          onClick={() => solicitarAyuda('Herramientas (barra izquierda)')}
        >
          ⚠ Falta dibujar el gabinete
        </button>
      ) : null}
    </>
  );
}
