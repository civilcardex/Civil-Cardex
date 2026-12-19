/** Bloque de tablas de la hidráulica del piso activo: sub Ramales, Tramos, Nudos y Detalle
 *  rociador a rociador. Solo presentación: los dos modos de edición (ramales/tramos) y el
 *  guardado del dibujo (guardarDibujoRci) quedan en RCIHydraulics.tsx, dueño único; esta
 *  pieza recibe los flags y callbacks ya coordinados y nunca guarda por su cuenta.
 *  Ej: con subActiva 'ramales' pinta «Ramales del piso» con su Hbar de material y cota. */
import { useState } from 'react';
import { EditTablaBtn, SecRci, StripRci, type RciCtx } from './RCIUI.tsx';
import { celdaEditable } from './RCIEditableCell.tsx';
import { MATERIALES, type FilaRamalRci, type FilaTramoRci } from '../../utils/rci/RCIRowsModel.ts';
import { fmt } from '../../utils/rci/RCIRowsModel2.ts';
import { PanelNudosRci, PanelDetalleRci, VACIO } from './RCIHydraulicNodes.tsx';
import { TipologyHeader } from './RCITypologyHeader.tsx';
import RciRamalesTable from './RCIRamalesTable.tsx';
import RciTramosTable from './RCITramosTable.tsx';
import { num } from '../../lib/rci/hydraulics.ts';
import { fmtEntradaNum } from '../../lib/rci/fmtEs.ts';
import type { Criterios, Red, RedResult } from '../../lib/rci/types.ts';
import { BTN_INL } from '../shared/buttonStyles';
import { HB, HBIN, Hbar } from './HydraulicHeader.tsx';
import type { FijosFila } from './fixedHydraulicRows.ts';

/** Props del bloque de tablas: datos ya calculados + flags/callbacks del dueño (RCIHydraulics).
 *  editRam/editTram llegan separados tal cual: editar una tabla no activa la otra. */
export function HydraulicFloorTables({
  ctx,
  subActiva,
  planId,
  editRam,
  toggleEditRam,
  editTram,
  toggleEditTram,
  matRamales,
  C,
  sinSistema,
  sistemaRamales,
  zRamTxt,
  rams,
  rd,
  setRamal,
  okN,
  roc,
  strip,
  trams,
  fijosT,
  red,
  setTramo,
  setZNudo,
  setRedK,
  setTramoAcc,
  raiz,
  raizMontante,
  nudosLista,
  altDeriv,
  zRaizTxt,
  onVerVrp,
}: {
  ctx: RciCtx;
  subActiva: string;
  planId: string | null;
  editRam: boolean;
  toggleEditRam: () => void;
  editTram: boolean;
  toggleEditTram: () => void;
  matRamales: string;
  C: number | null;
  sinSistema: boolean;
  sistemaRamales: string;
  zRamTxt: string;
  rams: FilaRamalRci[];
  rd: RedResult | null;
  setRamal: (fila: FilaRamalRci, k: string) => (v: string) => void;
  okN: boolean;
  roc: Pick<Criterios, 'Nreq' | 'Nramal' | 'Llargo'>;
  strip: { Q: number; P: number } | null;
  trams: FilaTramoRci[];
  fijosT: Map<string, FijosFila>;
  red: Red | undefined;
  setTramo: (i: number, k: 'dn' | 'mat') => (v: string) => void;
  setZNudo: (nodo: string) => (v: string) => void;
  setRedK: (k: 'mat' | 'zRam' | 'raiz') => (v: string) => void;
  setTramoAcc: (i: number, cambios: Record<string, string>) => void;
  raiz: string;
  raizMontante: string;
  nudosLista: string[];
  altDeriv: number;
  zRaizTxt: string;
  onVerVrp: () => void;
}) {
  const { estado } = ctx;
  /* Cota de derivación: cruda con foco y a 2 decimales en pantalla al salir; el blur no
   * reescribe lo guardado (conserva la precisión tecleada) y en consulta no escribe nada.
   * El texto inválido queda como borrador local visible hasta salir, sin persistir. */
  const [focoZRaiz, setFocoZRaiz] = useState(false);
  const [borradorRaiz, setBorradorRaiz] = useState<string | null>(null);
  /* Guarda la cota tecleada solo si hereda (vacío) o es numérica válida con coma o punto
   * (num()); lo demás es borrador local y nunca llega al padre. En consulta no escribe. */
  const escribirRaiz = (val: string): void => {
    if (!editTram) return;
    const n = num(val);
    if (val === '' || (n !== null && Number.isFinite(n))) {
      setBorradorRaiz(null);
      setZNudo(raiz)(val);
    } else {
      setBorradorRaiz(val);
    }
  };

  return (
    <>
      {subActiva === 'ramales' ? (
        <SecRci
          id="hidraulica"
          titulo="Ramales del piso"
          nota={<TipologyHeader ctx={ctx} modo="header" />}
          icono="/iconos/ramales_piso.webp"
          extra={<EditTablaBtn on={editRam} onToggle={toggleEditRam} />}
        >
          <Hbar
            nota={
              <>
                Ordenalos desde el más remoto; un solo diámetro por ramal.
                <br />
                En el orden del dibujo, de la punta al nudo; el agua circula en sentido contrario.
              </>
            }
          >
            <label style={HB}>
              <span>Material de los ramales</span>
              {celdaEditable(
                editRam,
                <select
                  value={matRamales}
                  onChange={(e) => setRedK('mat')(e.target.value)}
                  style={{ ...HBIN, width: 170 }}
                  aria-label="Material de los ramales"
                >
                  {MATERIALES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>,
              )}
            </label>
            <div style={HB}>
              <span>Coeficiente Hazen-Williams</span>
              <b
                style={{ fontSize: 13, color: 'var(--txt)' }}
                title={`C de Hazen-Williams de ${matRamales} con la columna «Sistema» del piso: ${
                  sinSistema
                    ? 'sin dato (se aplica el criterio de sistema húmedo)'
                    : sistemaRamales.toLowerCase()
                } — el mismo del cálculo (solo lectura)`}
              >
                C = {C ?? 'Sin C en el catálogo'}
              </b>
            </div>
            <label style={HB}>
              <span>Cota de los ramales (m sobre el NPT)</span>
              {celdaEditable(
                editRam,
                <input
                  type="number"
                  step="any"
                  value={zRamTxt}
                  placeholder="0"
                  onChange={(e) => setRedK('zRam')(e.target.value)}
                  style={HBIN}
                  aria-label="Cota de los ramales"
                />,
              )}
            </label>
          </Hbar>
          <RciRamalesTable
            rams={rams}
            rd={rd}
            editRam={editRam}
            setRamal={setRamal}
            zRamTxt={zRamTxt}
            okN={okN}
            roc={roc}
            sistema={sistemaRamales}
            catEsp={estado.esp}
          />
          <StripRci q={strip ? strip.Q : null} p={strip ? strip.P : null} />
        </SecRci>
      ) : null}
      {subActiva === 'tramos' ? (
        <SecRci
          id="tramos"
          titulo="Tramos del piso"
          icono="/iconos/tramos_piso.webp"
          extra={<EditTablaBtn on={editTram} onToggle={toggleEditTram} />}
        >
          <Hbar
            nota={
              <>
                En el orden del dibujo, de lo más remoto a la derivación; el agua circula en sentido
                contrario.
                <br />
                Una cota por nudo; en gris, la cota de los ramales.
              </>
            }
          >
            <label style={HB}>
              <span>Derivación del montante</span>
              {celdaEditable(
                editTram,
                <select
                  value={raiz}
                  onChange={(e) => setRedK('raiz')(e.target.value)}
                  style={HBIN}
                  aria-label="Derivación del montante"
                >
                  {nudosLista.map((nn) => {
                    /* Rótulo según el dibujo (ped. usuario): cada nudo se lee por su nombre
                     * definido (A, B, C, D del plano); la raíz automática sin nombre propio se
                     * rotula por el código del montante (MRCI1), no por su clave interna (E).
                     * Al elegir otro nudo a mano, el rótulo sigue siendo ESE nudo (D), no el
                     * montante: la marca «(derivación)» sigue a la selección. */
                    const esRaiz = nn === raiz;
                    const codMont =
                      estado.montantes?.find((m) => String(m.id || '').startsWith(`${planId}|`))
                        ?.nombre ||
                      estado.montantes?.[0]?.nombre ||
                      '';
                    const regNodo = red?.nodos?.[nn];
                    const nombrePropio =
                      regNodo?.def === true && regNodo.nombre ? String(regNodo.nombre) : '';
                    /* La punta del montante se identifica SIEMPRE por su código (MRCI1),
                     * seleccionada o no: es la derivación por defecto del piso. */
                    const esMontante = raizMontante !== '' && nn === raizMontante;
                    const rotulo = esMontante
                      ? `${codMont || nombrePropio || nn}${esRaiz ? ' (derivación)' : ''}`
                      : esRaiz
                        ? `${nombrePropio || codMont || 'Montante'} (derivación)`
                        : nombrePropio || nn;
                    return (
                      <option key={nn} value={nn}>
                        {rotulo}
                      </option>
                    );
                  })}
                </select>,
              )}
            </label>
            <label style={HB}>
              <span>Cota de la derivación (m sobre el NPT)</span>
              {celdaEditable(
                editTram,
                <input
                  type="text"
                  inputMode="decimal"
                  value={
                    borradorRaiz !== null
                      ? borradorRaiz
                      : focoZRaiz
                        ? zRaizTxt
                        : fmtEntradaNum(zRaizTxt)
                  }
                  placeholder={fmt(altDeriv)}
                  onFocus={() => {
                    if (!editTram) return;
                    setFocoZRaiz(true);
                    setBorradorRaiz(null);
                  }}
                  onChange={(e) => escribirRaiz(e.target.value)}
                  /* Sin escritura al salir: lo válido ya se guardó al teclear y lo inválido
                   * se descarta; enfocar y salir (o consultar, con el blur forzado de
                   * celdaEditable) no reescribe la cota ni le quita precisión. */
                  onBlur={() => {
                    setFocoZRaiz(false);
                    setBorradorRaiz(null);
                  }}
                  style={HBIN}
                  aria-label="Cota de la derivación"
                />,
              )}
            </label>
            <button type="button" onClick={onVerVrp} style={BTN_INL}>
              Ver instalación típica de la derivación
            </button>
          </Hbar>
          <RciTramosTable
            trams={trams}
            fijosT={fijosT}
            red={red}
            editTram={editTram}
            setTramo={setTramo}
            setZNudo={setZNudo}
            zRamTxt={zRamTxt}
            raiz={raiz}
            altDeriv={altDeriv}
            sistema={sistemaRamales}
            catEsp={estado.esp}
            setTramoAcc={setTramoAcc}
          />
          {/* Aviso «A garantizar en la derivación»: también en Tramos, como en el HTML (ped. usuario). */}
          <StripRci q={strip ? strip.Q : null} p={strip ? strip.P : null} />
        </SecRci>
      ) : null}
      {/* «Red y tipología» y «Fin del piso»: tal cual el HTML v1.7.79 — la psec existe y el
       *  build las deja VACÍAS (buildHidraulica: hRed/alimCard = ""). Sin contenido inventado. */}
      {/* Tabs SIEMPRE visibles (ped. usuario): sin red calculada muestran su vacío —
       *  el usuario ve POR QUÉ no hay nudos, no una sección en blanco. */}
      {subActiva === 'nudos' ? (
        rd ? (
          <PanelNudosRci rd={rd} nodosRed={red?.nodos} />
        ) : (
          <div style={VACIO}>Red sin calcular: la derivación no cerró (vea Ramales/Tramos).</div>
        )
      ) : null}
      {subActiva === 'detalle' ? (
        rd ? (
          <PanelDetalleRci rd={rd} nodosRed={red?.nodos} />
        ) : (
          <div style={VACIO}>Red sin calcular: no hay ruta rociador a rociador que detallar.</div>
        )
      ) : null}
    </>
  );
}
