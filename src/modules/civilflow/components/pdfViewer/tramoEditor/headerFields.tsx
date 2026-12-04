// Campos de cabecera por tipo de tramo: bajante, rejillas, área, texto y ramal.
// Extraídos verbatim de variants.
import { bajanteLabel } from '../../../utils/accessoryAbbreviations.ts';
import type {
  PlanoBajante,
  PlanoArea,
  PlanoRamal,
  PlanoTextAnnotation,
} from '../../../lib/PlanoEngine/PlanoState.ts';
import { useTramoEditorContext, INPUT_50_STYLE, INPUT_STYLE, READONLY_STYLE } from './context.ts';
import { numeroRociador } from '../../../lib/PlanoEngine/RCIAutoDraw.ts';

/** Texto que se VE en Inicio/Final: si hay rociador en el extremo manda su ROC-N consecutivo
 *  (ped. usuario 2026-11-27, antes ganaba lo digitado); sin rociador, el texto digitado.
 *  El ROC-N es solo visual: nunca se guarda en ini/fin. */
function vistaExtremo(valor: string | undefined, accesorio: string | undefined): string {
  return numeroRociador(accesorio) || String(valor || '').trim();
}

/** Convierte lo que el usuario escribe sobre un ROC-N mostrado en texto puramente digitado.
 *  El texto se guarda SIEMPRE en mayúsculas (ped. usuario 2026-12-04): Inicio/Final son
 *  códigos (A, B, BAN1) y la comparación con el ROC-N no distingue caja. */
function textoUsuario(raw: string, derivada: string | null): string {
  const v = String(raw || '').toUpperCase();
  if (!derivada) return v;
  const der = derivada.toUpperCase();
  if (v === der) return ''; // no cambió el valor autogenerado
  if (der.startsWith(v)) return ''; // lo está borrando
  if (v.startsWith(der)) return v.slice(der.length); // escribió a continuación
  return v;
}

/** Cabecera del editor de tramos para un BAJANTE (columna vertical de drenaje): solo el campo
 *  de código, aplicado al elemento seleccionado del motor (ej: BAN1-P1). */
export function BajanteHeaderFields() {
  const { selElement: rawSelElement, engineRef, setSelElement } = useTramoEditorContext();
  if (!rawSelElement) return null;
  const selElement = rawSelElement as PlanoBajante;
  return (
    <div>
      <div
        style={{
          fontSize: 12,
          color: '#8AB4D6',
          fontFamily: "'Geist',monospace",
          marginBottom: 2,
          textTransform: 'uppercase',
          letterSpacing: 0.3,
        }}
      >
        Código
      </div>
      <input
        value={selElement.code || ''}
        placeholder="Código bajante"
        aria-label="Código"
        onChange={(e) => {
          if (engineRef.current) {
            const v = e.target.value;
            engineRef.current.updateSelected({ code: v });
            setSelElement({ ...selElement, code: v });
          }
        }}
        style={INPUT_50_STYLE}
      />
    </div>
  );
}

/** Sección única del RECTÁNGULO DE FUEGO (área de la red rci, ped. usuario): toggle definir/
 *  quitar + área calculada. Escribe PlanoArea.esRectFuego con updateSelected (persiste gratis).
 *  Ej: definir un área de 15 m² la deja con borde rojo discontinuo en el dibujo. */
export function RectFuegoFields() {
  const { selElement: rawSelElement, engineRef, setSelElement } = useTramoEditorContext();
  if (!rawSelElement) return null;
  const selElement = rawSelElement as PlanoArea;
  const eng = engineRef.current;
  const marca = selElement.esRectFuego === true;
  const toggle = (): void => {
    if (!eng) return;
    eng.updateSelected({ esRectFuego: !marca });
    eng.render();
    eng._markDirty();
    setSelElement({ ...selElement, esRectFuego: !marca } as never);
  };
  return (
    <div style={{ borderTop: '1px solid #3a494a', padding: '8px 14px 10px' }}>
      <div
        style={{
          fontSize: 12,
          color: '#9BA8AA',
          fontFamily: "'Geist',monospace",
          textTransform: 'uppercase',
          letterSpacing: 1,
          marginBottom: 6,
        }}
      >
        Rectángulo de fuego
      </div>
      <div
        style={{
          fontSize: 11,
          color: '#849495',
          fontFamily: "'Geist',monospace",
          marginBottom: 6,
        }}
      >
        Área: {(selElement.areaM2 ?? 0).toFixed(2)} m² {marca ? '· definido' : ''}
      </div>
      <button
        type="button"
        onClick={toggle}
        className={marca ? 'dcm-quitar-definicion' : undefined}
        style={{
          border: marca ? '1px solid var(--line)' : '1.5px solid var(--rci, #f87171)',
          background: marca ? 'var(--bg3)' : 'transparent',
          color: marca ? 'var(--txt2)' : 'var(--rci, #f87171)',
          borderRadius: 6,
          padding: '6px 12px',
          fontSize: 12,
          fontWeight: 600,
          cursor: 'pointer',
          width: '100%',
          minBlockSize: 36,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 7,
          boxShadow: 'none',
        }}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <rect
            x="2"
            y="2"
            width="12"
            height="12"
            fill={marca ? 'rgba(255,255,255,.18)' : 'none'}
            stroke="currentColor"
            strokeWidth="1.6"
            strokeDasharray={marca ? undefined : '3 2'}
          />
        </svg>
        {marca ? 'Quitar definición' : 'Definir como rectángulo de fuego'}
      </button>
    </div>
  );
}

/** Sección del módulo Rejillas de ventilación (NTC (Norma Tecnica Colombiana) 3631) para áreas de sector dibujadas con la pestaña Gas (Gas): la Etiqueta del área es el nombre del Sector y
 * aquí se define su altura libre (m) — ambos alimentan las columnas Sector/Área/Alto de la tabla Tipologías. */
export function RejillasSectorFields() {
  const { selElement: rawSelElement, engineRef } = useTramoEditorContext();
  if (!rawSelElement) return null;
  const selElement = rawSelElement as PlanoArea;
  const altura = selElement.alturaM ?? 2.4;
  return (
    <div style={{ borderTop: '1px solid #3a494a', paddingTop: 8 }}>
      <div
        style={{
          fontSize: 12,
          color: '#9BA8AA',
          fontFamily: "'Geist',monospace",
          textTransform: 'uppercase',
          letterSpacing: 1,
          marginBottom: 6,
        }}
      >
        Sector · Rejillas (NTC 3631)
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <div>
          <div
            style={{
              fontSize: 11,
              color: '#849495',
              fontFamily: "'Geist',monospace",
              marginBottom: 3,
            }}
          >
            Sector (etiqueta)
          </div>
          <div
            style={{
              fontSize: 12,
              color: '#b9caca',
              fontFamily: "'Geist',monospace",
              padding: '4px 0',
            }}
          >
            {selElement.label || '—'}
          </div>
        </div>
        <div>
          <div
            style={{
              fontSize: 11,
              color: '#849495',
              fontFamily: "'Geist',monospace",
              marginBottom: 3,
            }}
          >
            Altura libre (m)
          </div>
          <input
            type="number"
            step="0.01"
            min="0"
            defaultValue={altura}
            key={`${selElement.id}_${altura}`}
            aria-label="Altura libre del sector (m)"
            onBlur={(e) => {
              const v = Math.max(0, parseFloat(e.target.value) || 0);
              engineRef.current?.updateSelected({ alturaM: v });
              engineRef.current?.render();
            }}
            style={{
              width: '100%',
              background: '#0d1117',
              border: '1px solid #3a494a',
              borderRadius: 4,
              color: '#e6edf3',
              fontFamily: "'Geist',monospace",
              fontSize: 12,
              padding: '4px 6px',
              textAlign: 'center',
            }}
          />
        </div>
      </div>
      <div
        style={{ fontSize: 10.5, color: '#849495', fontFamily: "'Geist',monospace", marginTop: 5 }}
      >
        El área ({selElement.areaM2} m²) y los gasodomésticos asignados alimentan la tabla
        Tipologías de Rejillas de ventilación.
      </div>
    </div>
  );
}

/** Cabecera para un área dibujada: etiqueta, área calculada (m², solo lectura) y el desplegable
 *  "Asociar Bajante" — oculto en sectores de Rejillas de ventilación porque el sector no drena
 *  a un bajante, ventilá por rejillas. */
export function AreaHeaderFields() {
  const { selElement: rawSelElement, engineRef, setSelElement } = useTramoEditorContext();
  if (!rawSelElement) return null;
  const selElement = rawSelElement as PlanoArea;
  // Área de sector del módulo Rejillas (NTC 3631): sin sección Asociar Bajante —
  // el sector no drena a un bajante, ventilá por rejillas.
  const esRejillas = selElement.net === 'gas';
  return (
    <div>
      <div>
        <div
          style={{
            fontSize: 12,
            color: '#8AB4D6',
            fontFamily: "'Geist',monospace",
            marginBottom: 2,
            textTransform: 'uppercase',
            letterSpacing: 0.3,
          }}
        >
          Etiqueta
        </div>
        <input
          value={selElement.label || ''}
          placeholder="Etiqueta área"
          aria-label="Etiqueta"
          onChange={(e) => {
            if (engineRef.current) {
              const v = e.target.value;
              engineRef.current.updateSelected({ label: v });
              setSelElement({ ...selElement, label: v });
            }
          }}
          style={INPUT_STYLE}
        />
      </div>
      <div>
        <div
          style={{
            fontSize: 12,
            color: '#8AB4D6',
            fontFamily: "'Geist',monospace",
            marginBottom: 2,
            textTransform: 'uppercase',
            letterSpacing: 0.3,
          }}
        >
          Área calculada
        </div>
        <div style={READONLY_STYLE}>{selElement.areaM2 ? `${selElement.areaM2} m²` : '—'}</div>
      </div>
      {!esRejillas && (
        <div>
          <div
            style={{
              fontSize: 12,
              color: '#8AB4D6',
              fontFamily: "'Geist',monospace",
              marginBottom: 2,
              textTransform: 'uppercase',
              letterSpacing: 0.3,
            }}
          >
            Asociar Bajante
          </div>
          <select
            aria-label="Asociar bajante"
            value={
              (engineRef.current?.bajantes || []).find((b) => b.area_m2 === selElement.areaM2)
                ?.id || ''
            }
            onChange={(e) => {
              const bajanteId = e.target.value;
              (engineRef.current?.bajantes || []).forEach((b) => {
                if (b.area_m2 === selElement.areaM2) {
                  engineRef.current?.updateElementById(b.id, { area_m2: 0 });
                }
              });
              if (bajanteId) {
                engineRef.current?.updateElementById(bajanteId, { area_m2: selElement.areaM2 });
              }
              if (engineRef.current) engineRef.current._markDirty();
              setSelElement({ ...selElement });
            }}
            style={INPUT_STYLE}
          >
            <option value="">— Sin bajante —</option>
            {(engineRef.current?.bajantes || [])
              .filter((b) => b.net === selElement.net && b.tipo !== 'canal')
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {bajanteLabel(b, engineRef.current?.nivelActual?.label)}
                </option>
              ))}
          </select>
        </div>
      )}
    </div>
  );
}

/** Cabecera para una anotación de texto del plano: solo la edición de su contenido
 *  (ej: una nota suelta "Q = 2.5 L/s"). */
export function TextHeaderFields() {
  const { selElement: rawSelElement, engineRef, setSelElement } = useTramoEditorContext();
  if (!rawSelElement) return null;
  const selElement = rawSelElement as PlanoTextAnnotation;
  return (
    <div>
      <div
        style={{
          fontSize: 12,
          color: '#8AB4D6',
          fontFamily: "'Geist',monospace",
          marginBottom: 2,
          textTransform: 'uppercase',
          letterSpacing: 0.3,
        }}
      >
        Texto
      </div>
      <input
        value={selElement.text || ''}
        placeholder="Texto"
        aria-label="Texto adicional"
        onChange={(e) => {
          if (engineRef.current) {
            const v = e.target.value;
            engineRef.current.updateSelected({ text: v });
            setSelElement({ ...selElement, text: v });
          }
        }}
        style={INPUT_STYLE}
      />
    </div>
  );
}

/** Cabecera para un ramal (tramo que une dos elementos): nombre —con sufijo de piso automático,
 *  ej: RAC1-P2—, conexión de inicio y de fin (códigos de los elementos que une). */
export function RamalHeaderFields() {
  const { selElement: rawSelElement, engineRef, setSelElement } = useTramoEditorContext();
  if (!rawSelElement) return null;
  const selElement = rawSelElement as PlanoRamal;

  const displayLabelWithPiso = (label: string | null | undefined, pisoLabel: string) => {
    if (!label) return '';
    if (label.includes('-')) return label;
    if (!pisoLabel) return label;
    const n = engineRef.current?.nivelActual?.n;
    let corto: string | null = null;
    if (typeof n === 'number') {
      if (n < 0) corto = `S${Math.abs(n)}`;
      else if (n === 99) corto = 'C';
      else corto = `P${n}`;
    }
    if (!corto) {
      const match = /(\d+)$/.exec(pisoLabel);
      if (match) {
        const num = parseInt(match[1], 10);
        const prefixMatch = /^(\D+)/.exec(pisoLabel);
        const prefix = prefixMatch ? prefixMatch[1].trim().toLowerCase() : '';
        if (prefix.startsWith('s') || prefix.startsWith('só') || prefix.includes('sot'))
          corto = `S${num}`;
        else if (prefix.startsWith('c')) corto = 'C';
        else corto = `P${num}`;
      }
    }
    return corto ? `${label}-${corto}` : `${label}-${pisoLabel}`;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr', gap: 3 }}>
        <div>
          <div
            style={{
              fontSize: 12,
              color: '#8AB4D6',
              fontFamily: "'Geist',monospace",
              marginBottom: 2,
              textTransform: 'uppercase',
              letterSpacing: 0.3,
            }}
          >
            Nombre
          </div>
          <input
            value={displayLabelWithPiso(
              selElement.label,
              engineRef.current?.nivelActual?.label ?? '',
            )}
            placeholder="Tramo"
            aria-label="Nombre del tramo"
            onChange={(e) => {
              if (engineRef.current) {
                const v = e.target.value;
                engineRef.current.updateSelected({ label: v });
                setSelElement({ ...selElement, label: v });
              }
            }}
            style={INPUT_STYLE}
          />
        </div>
        <div>
          <div
            style={{
              fontSize: 12,
              color: '#8AB4D6',
              fontFamily: "'Geist',monospace",
              marginBottom: 2,
              textTransform: 'uppercase',
              letterSpacing: 0.3,
            }}
          >
            Inicio
          </div>
          <input
            /* Con rociador el ROC-N es la identidad del extremo: se muestra de solo lectura. */
            value={vistaExtremo(selElement.ini, selElement.accesorioInicio)}
            placeholder="- inicial -"
            aria-label="Conexión de inicio"
            readOnly={Boolean(numeroRociador(selElement.accesorioInicio))}
            title={
              numeroRociador(selElement.accesorioInicio)
                ? 'Consecutivo automático del rociador (no editable)'
                : undefined
            }
            onChange={(e) => {
              if (engineRef.current) {
                const v = textoUsuario(e.target.value, numeroRociador(selElement.accesorioInicio));
                engineRef.current.updateSelected({ ini: v });
                setSelElement({ ...selElement, ini: v });
              }
            }}
            style={{ ...INPUT_STYLE, textTransform: 'uppercase' }}
          />
        </div>
        <div>
          <div
            style={{
              fontSize: 12,
              color: '#8AB4D6',
              fontFamily: "'Geist',monospace",
              marginBottom: 2,
              textTransform: 'uppercase',
              letterSpacing: 0.3,
            }}
          >
            Final
          </div>
          <input
            /* Ídem: ROC-N del rociador de fin, de solo lectura cuando existe. */
            value={vistaExtremo(selElement.fin, selElement.accesorioFin)}
            placeholder="- final -"
            aria-label="Conexión de fin"
            readOnly={Boolean(numeroRociador(selElement.accesorioFin))}
            title={
              numeroRociador(selElement.accesorioFin)
                ? 'Consecutivo automático del rociador (no editable)'
                : undefined
            }
            onChange={(e) => {
              if (engineRef.current) {
                const v = textoUsuario(e.target.value, numeroRociador(selElement.accesorioFin));
                engineRef.current.updateSelected({ fin: v });
                setSelElement({ ...selElement, fin: v });
              }
            }}
            style={{ ...INPUT_STYLE, textTransform: 'uppercase' }}
          />
        </div>
      </div>
    </div>
  );
}
