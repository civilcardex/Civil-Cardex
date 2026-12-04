/** Editor de accesorios y aparato en los EXTREMOS de un ramal (selects Inicio/Fin): valida sifón, llave terminal y polaridad de codos sube/baja antes de escribir. Ej: un sifón en el extremo que recibe flujo se rechaza con alerta. */
import {
  syncExtremeAccessoryToHidroData,
  syncExtremeAparatoToCounts,
  contarSifonesDe,
} from '../../utils/syncExtremeAccessory.ts';
import { getAccessoryOptions } from '../../utils/accessoryOptions.ts';
import { DIAM_BY_MAT } from '../../constants';
import { matShortKey } from '../../constants';
import { diamPulgFromLabel } from '../../utils/diamInchesFromLabel.ts';
import { inchPartOfDiametro } from '../../lib/PlanoEngine/drawingUtils.ts';
import { matchDiamOption } from '../../utils/diamOptionMatch.ts';
import { codoPolarityOk, codoNivelPermitidoEn } from '../../lib/PlanoEngine/PlanoEngineDrawing.ts';
import {
  rociadorFluye,
  fijarFluyeRociador,
  valorRociadorNuevo,
  renumeraRociadores,
} from '../../lib/PlanoEngine/RCIAutoDraw.ts';
import { hasTeeAtPoint } from '../../lib/PlanoEngine/ventElbowTeeFix';
import type PlanoEngine from '../../lib/PlanoEngine/PlanoEngine.ts';
import type { PlanoRamal } from '../../lib/PlanoEngine/PlanoState.ts';
import type { SyncPlanInput } from '../../utils/drawingSync.ts';
import type { PlanItem } from '../../context/PlansContext.tsx';
const ExtremeAccessoryEditor_S1: React.CSSProperties = {
  width: '100%',
  padding: '4px 6px',
  background: '#1e2024',
  border: '1px solid #3a494a',
  borderRadius: 3,
  color: '#e2e2e8',
  fontSize: 12,
  fontFamily: "'Geist',monospace",
  cursor: 'pointer',
};
const ExtremeAccessoryEditor_S4: React.CSSProperties = {
  width: '100%',
  padding: '4px 6px',
  background: '#1e2024',
  border: '1px solid #3a494a',
  borderRadius: 3,
  color: '#e2e2e8',
  fontSize: 12,
  fontFamily: "'Geist',monospace",
  cursor: 'pointer',
};

interface ExtremeAccessoryEditorProps {
  selElement: PlanoRamal;
  engineRef: React.MutableRefObject<PlanoEngine | null>;
  setSelElement: (el: PlanoRamal | null) => void;
  activeNet: string;
  plans?: PlanItem[];
}

export default function ExtremeAccessoryEditor({
  selElement,
  engineRef,
  setSelElement,
  activeNet,
  plans,
}: ExtremeAccessoryEditorProps) {
  const accOptions = getAccessoryOptions(activeNet).map((o) => ({
    ...o,
    label: o.label.toUpperCase(),
  }));
  const matShort = matShortKey(selElement.material || '');
  const diamList =
    (selElement.net === 'san' && DIAM_BY_MAT['PVC-S']) || DIAM_BY_MAT[matShort] || [];

  const onAccChange =
    (field: 'accesorioInicio' | 'accesorioFin') => (e: React.ChangeEvent<HTMLSelectElement>) => {
      const val = e.target.value;
      if (engineRef.current) {
        const eng = engineRef.current;
        if (val === 'sifon' && selElement.net === 'san') {
          if (field === 'accesorioFin') {
            eng.triggerAlert('Revisar ubicación del sifón', 'El sifón no puede recibir flujo.');
            return;
          }
        }
        if (
          (val === 'llaveTerminal' || val === 'teeLlaveTerminal') &&
          field === 'accesorioInicio'
        ) {
          eng.triggerAlert(
            'Revisar ubicación llave terminal',
            'La llave terminal debe recibir el flujo.',
          );
          return;
        }
        // Ítems 12/13: la polaridad del codo de montante (sube/baja) debe ser coherente con la
        // dirección de flujo del ramal en el extremo — sube solo ENTREGA (cola de la flecha al
        // extremo: el flujo SALE de P hacia el codo), baja solo RECIBE (cabeza de la flecha al
        // extremo: el flujo LLEGA a P desde el codo).
        if (
          val === 'codoSube' ||
          val === 'codoBaja' ||
          val === 'codo90rmSube' ||
          val === 'codo90rmBaja'
        ) {
          const idx = field === 'accesorioInicio' ? 0 : selElement.pts.length - 1;
          const pt = selElement.pts[idx];
          // Ítem 5: codos de nivel prohibidos en intersecciones entre ramales (tee)
          if (pt && eng && !codoNivelPermitidoEn(eng, selElement.id, pt)) {
            eng.triggerAlert(
              'Codo de nivel no permitido aquí',
              'Los codos sube/baja solo pueden ubicarse entre el cuerpo del ramal y sus extremos, no en intersecciones entre ramales.',
            );
            return;
          }
          // ponytail: vent codo that became T has no flow polarity — skip
          if (pt && selElement.net === 'vent' && hasTeeAtPoint(eng, pt, selElement.net)) {
            // skip polarity check for vent T
          } else if (pt && !codoPolarityOk(selElement, pt, val, 0.5)) {
            const isSube = val === 'codoSube' || val === 'codo90rmSube';
            eng.triggerAlert(
              'Polaridad de codo incorrecta',
              isSube
                ? 'El codo 90° sube exige que la cola de la flecha apunte a este extremo (el flujo debe salir de aquí hacia el codo). Invierte la dirección del ramal o usa "baja".'
                : 'El codo 90° baja exige que la cabeza de la flecha apunte a este extremo (el flujo debe llegar aquí desde el codo). Invierte la dirección del ramal o usa "sube".',
            );
            return;
          }
        }
        const oldVal = selElement[field] || '';
        /* RCI: rociador nuevo = «No fluye» — también cuando reemplaza OTRO accesorio (codo →
           rociador). Al cambiar de tipo un rociador existente se conserva su estado. */
        const valor =
          selElement.net === 'rci' && !/rociador/i.test(oldVal) ? valorRociadorNuevo(val) : val;
        /* Sin gate por «falta S» (ped. usuario 2026-12-03): el rociador se coloca; la distancia
           a muro y la separación se verifican al «Cerrar dibujo». */
        const updates: Record<string, unknown> = { [field]: valor };
        const fieldDiam: 'diametroInicio' | 'diametroFin' =
          field === 'accesorioInicio' ? 'diametroInicio' : 'diametroFin';
        // Al asignar accesorio: sifón siempre 2", resto hereda o 2"
        if (valor && !oldVal) {
          if (valor === 'sifon') updates[fieldDiam] = '2"';
          else {
            const resolvedFromRamal = matchDiamOption(diamList, selElement.diametro);
            updates[fieldDiam] = resolvedFromRamal || '2" — 50 mm';
          }
        }
        // Ítem 3: propagar el diámetro del accesorio al ramal si este estaba vacío.
        if (valor && !selElement.diametro) {
          const accDiam = updates[fieldDiam] as string | undefined;
          if (accDiam) updates.diametro = accDiam;
        }
        // Codo → codo ventilación no debe borrar aparato (bug #6)
        const removedApp = '';
        engineRef.current.updateSelected(updates);
        setSelElement({ ...selElement, ...updates });
        engineRef.current.render();
        // El sync de conteos debe correr ANTES del reconcile (_markDirty → calcHydroAccessories
        // / calcSanitaryAccessories), que reconstruye hidroData/aparatos desde los campos del
        // ramal: si corre después, el bump +1 se suma sobre el valor ya reconciliado y el
        // accesorio queda duplicado (p. ej. una reducción contada dos veces en el resumen).
        // Sin gate de plans: con el contexto aún cargando el accesorio quedaba sin conteo y
        // había que asignarlo dos veces (ver midRamalAccessorySelector).
        if (valor !== oldVal) {
          const effPlans =
            plans ??
            (engineRef.current._loadedPlanId != null
              ? [{ id: engineRef.current._loadedPlanId, status: 'confirmed' } as SyncPlanInput]
              : []);
          // Auto-sif SET por glifos vivos tras la escritura (idempotente — el bump ciego
          // acumulaba sifones fantasma al re-seleccionar).
          const vivo = engineRef.current.ramales.find((r) => r.id === selElement.id) ?? selElement;
          syncExtremeAccessoryToHidroData(
            selElement.id,
            field,
            oldVal,
            valor,
            effPlans,
            contarSifonesDe(vivo),
          );
        }
        engineRef.current._markDirty();
        if (removedApp && plans) {
          syncExtremeAparatoToCounts(selElement.id, removedApp, '', plans);
        }
      }
    };

  const onDiamChange =
    (fieldDiam: 'diametroInicio' | 'diametroFin') => (e: React.ChangeEvent<HTMLSelectElement>) => {
      const val = e.target.value;
      if (!engineRef.current) return;
      // Leer el diámetro del ramal fresco del engine — el snapshot selElement puede estar
      // stale si el cambio vino de otro componente (TramoEditor vs menú contextual).
      const fresh = engineRef.current.ramales.find((x) => x.id === selElement.id);
      const ramalDiam = fresh?.diametro || selElement.diametro || '';
      if (val && ramalDiam) {
        if (
          diamPulgFromLabel(inchPartOfDiametro(val)) >
          diamPulgFromLabel(inchPartOfDiametro(ramalDiam))
        ) {
          engineRef.current.triggerAlert(
            'Diámetro no permitido',
            'El diámetro del accesorio no puede ser mayor al diámetro del ramal.',
          );
          return;
        }
      }
      engineRef.current.updateSelected({ [fieldDiam]: val });
      setSelElement({ ...selElement, [fieldDiam]: val });
      engineRef.current.render();
      engineRef.current._markDirty();
    };

  /** Opciones «Fluye» del panel de tablet: el consecutivo ROC-N no cambia al marcar/desmarcar. */
  const onFluyeChange =
    (field: 'accesorioInicio' | 'accesorioFin') => (e: React.ChangeEvent<HTMLInputElement>) => {
      const eng = engineRef.current;
      if (!eng) return;
      const vivo = eng.ramales.find((r) => r.id === selElement.id);
      const actual = (vivo?.[field] || selElement[field] || '') as string;
      const nuevo = fijarFluyeRociador(actual, e.target.checked);
      eng.updateElementById(selElement.id, { [field]: nuevo });
      renumeraRociadores(eng);
      eng.render();
      eng._markDirty();
      setSelElement({ ...selElement, [field]: nuevo });
    };
  const baseSinFlag = (raw: string | undefined): string =>
    String(raw || '')
      .replace(/NF(?=#|$)/, '')
      .split('#')[0];
  const diamOptions = diamList.map((d) => ({ n: d.n, label: d.n }));
  const diamValue = (raw: string | undefined) => matchDiamOption(diamList, raw);

  return (
    <div
      style={{
        padding: '10px 12px 8px',
        borderBottom: '1px solid #3a494a',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div
        style={{
          fontSize: 12,
          color: '#9BA8AA',
          fontFamily: "'Geist',monospace",
          textTransform: 'uppercase',
          letterSpacing: 1,
          paddingBottom: 2,
        }}
      >
        Extremos del ramal
      </div>

      {/* INICIO */}
      <div>
        <div
          style={{
            fontSize: 12,
            color: '#9BA8AA',
            fontFamily: "'Geist',monospace",
            marginBottom: 5,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
            fontWeight: 600,
          }}
        >
          INICIO
        </div>
        <div style={{ fontSize: 12, color: '#9BA8AA', marginBottom: 2 }}>Seleccionar Accesorio</div>
        <div style={{ marginBottom: 4 }}>
          <select
            value={baseSinFlag(selElement.accesorioInicio)}
            aria-label="Accesorio inicio"
            onChange={onAccChange('accesorioInicio')}
            style={ExtremeAccessoryEditor_S1}
          >
            <option value="">Ninguno</option>
            {accOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        {activeNet === 'rci' && /rociador/i.test(selElement.accesorioInicio || '') && (
          <label className="dcm-fluye" style={{ fontSize: 11 }}>
            <input
              type="checkbox"
              checked={rociadorFluye(selElement.accesorioInicio)}
              onChange={onFluyeChange('accesorioInicio')}
            />
            Fluye en el cálculo
          </label>
        )}
        {selElement.accesorioInicio && diamOptions.length > 0 && (
          <div style={{ marginBottom: 4 }}>
            <div style={{ fontSize: 12, color: '#9BA8AA', marginBottom: 2 }}>
              Diámetro del accesorio
            </div>
            <select
              value={diamValue(selElement.diametroInicio) || diamValue(selElement.diametro) || ''}
              aria-label="Diámetro inicio"
              onChange={onDiamChange('diametroInicio')}
              style={ExtremeAccessoryEditor_S1}
            >
              <option value="">Ninguno</option>
              {diamOptions.map((o) => (
                <option key={o.n} value={o.n}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* FIN */}
      <div style={{ marginTop: 4 }}>
        <div
          style={{
            fontSize: 12,
            color: '#9BA8AA',
            fontFamily: "'Geist',monospace",
            marginBottom: 5,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
            fontWeight: 600,
          }}
        >
          FIN
        </div>
        <div style={{ fontSize: 12, color: '#9BA8AA', marginBottom: 2 }}>Seleccionar Accesorio</div>
        <div style={{ marginBottom: 4 }}>
          <select
            value={baseSinFlag(selElement.accesorioFin)}
            aria-label="Accesorio fin"
            onChange={onAccChange('accesorioFin')}
            style={ExtremeAccessoryEditor_S4}
          >
            <option value="">Ninguno</option>
            {accOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        {activeNet === 'rci' && /rociador/i.test(selElement.accesorioFin || '') && (
          <label className="dcm-fluye" style={{ fontSize: 11 }}>
            <input
              type="checkbox"
              checked={rociadorFluye(selElement.accesorioFin)}
              onChange={onFluyeChange('accesorioFin')}
            />
            Fluye en el cálculo
          </label>
        )}
        {selElement.accesorioFin && diamOptions.length > 0 && (
          <div style={{ marginBottom: 4 }}>
            <div style={{ fontSize: 12, color: '#9BA8AA', marginBottom: 2 }}>
              Diámetro del accesorio
            </div>
            <select
              value={diamValue(selElement.diametroFin) || diamValue(selElement.diametro) || ''}
              aria-label="Diámetro fin"
              onChange={onDiamChange('diametroFin')}
              style={ExtremeAccessoryEditor_S4}
            >
              <option value="">Ninguno</option>
              {diamOptions.map((o) => (
                <option key={o.n} value={o.n}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
    </div>
  );
}
