/** Tabla de TRAMOS del piso (sub Hidráulica RCI, Red Contra Incendio): recorrido De→A, tubería,
 *  cotas por nudo editables y resultados (Ø usado, caudales, pérdidas, presiones, estado). Ej:
 *  <RciTramosTable trams={trams} ... />. */
import { useState, type CSSProperties } from 'react';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';
import { RciAccessoriesModal, type AccChanges } from './RCIAccessoriesModal.tsx';
import { anchoValor, celdaEditable } from './RCIEditableCell.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { TH10 } from '../../styles/sharedTableStyles.ts';
import { MATERIALES, brazoAccessories } from '../../utils/rci/RCIRowsModel.ts';
import { diamOpcionesDe } from '../../utils/rci/diamOptions.ts';
import type { FilaTramoRci } from '../../utils/rci/RCIRowsModel.ts';
import { TDC, CELDA } from './RCIEditableCell.tsx';
import { fmt } from '../../utils/rci/RCIRowsModel2.ts';
import { fmtEs, fmtEntradaNum } from '../../lib/rci/fmtEs.ts';
import { num } from '../../lib/rci/hydraulics.ts';
import type { EspAcc, Red } from '../../lib/rci/types.ts';

const CELDA_COTA: CSSProperties = { padding: '1px 2px' };

/** Texto de la celda Accesorios del tramo: DOS LÍNEAS de solo lectura — la lista de partes
 *  («1 codo 90° · 1 tee») y debajo la longitud equivalente total. Espejo de la celda
 *  «Accesorios del brazo» de Ramales del piso (ped. usuario). */
const ACC_TXT: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 1,
  width: '100%',
  color: 'var(--txt2)',
  fontSize: 10,
  lineHeight: 1.2,
  padding: '2px 5px',
  textAlign: 'left',
};

/** Props de la tabla de tramos: los handlers escriben en el estado del padre vía ctx.editar
 *  (setZNudo crea la entrada del nudo si aún no existe). */
export function RciTramosTable({
  trams,
  fijosT,
  red,
  editTram,
  setTramo,
  setZNudo,
  zRamTxt,
  raiz,
  altDeriv,
  sistema,
  catEsp,
  setTramoAcc,
}: {
  /** Filas ya calculadas (filasTramos del padre). */
  trams: FilaTramoRci[];
  /** Candados de dibujo por id de tramo: dn/mat true = celda gris de solo lectura. */
  fijosT: Map<string, { dn: boolean; mat: boolean }>;
  /** Red mezclada del piso (de ahí salen las cotas digitadas por nudo). */
  red: Red | undefined;
  editTram: boolean;
  setTramo: (i: number, k: 'dn' | 'mat') => (v: string) => void;
  setZNudo: (nodo: string) => (v: string) => void;
  /** Cota de los ramales (placeholder de las cotas de nudo). */
  zRamTxt: string;
  /** Nudo raíz de la red (la derivación del montante — su placeholder es altDeriv). */
  raiz: string;
  /** Altura de la derivación por defecto (placeholder del nudo raíz). */
  altDeriv: number;
  /** Sistema (Húmedo/Seco) para la tabla NFPA de Leq de la columna Accesorios. */
  sistema?: string;
  /** Catálogo de especiales del piso para la Leq de la columna Accesorios. */
  catEsp?: EspAcc[];
  /** Guarda los accesorios digitados del modal (índice de fila + cambios); ausente = solo lectura. */
  setTramoAcc?: (i: number, cambios: AccChanges) => void;
}) {
  const [accIdx, setAccIdx] = useState<number | null>(null);
  /* Cota con foco: cruda mientras se teclea; al salir se pinta a 2 decimales pero no se
   * reescribe lo guardado (conserva la precisión tecleada, ej. «3.456»). El texto inválido
   * queda como borrador local visible hasta salir, sin persistir. */
  const [focoCota, setFocoCota] = useState<string | null>(null);
  const [borradorCota, setBorradorCota] = useState<{ nodo: string; texto: string } | null>(null);
  const filaModal = accIdx !== null ? trams[accIdx] : undefined;
  const resModal = filaModal ? brazoAccessories(filaModal, sistema ?? '', catEsp) : null;
  const usarDibujoTramo = (): void => {
    if (accIdx === null || !setTramoAcc) return;
    setTramoAcc(accIdx, {
      c45: '',
      c90: '',
      clr: '',
      tee: '',
      mar: '',
      comp: '',
      ret: '',
      esp: '',
      leqOtros: '',
      accManual: 'false',
    });
    setAccIdx(null);
  };
  /* Guarda la cota tecleada solo si hereda (vacío) o es numérica válida con coma o punto
   * (num()); lo demás es borrador local y nunca llega al padre. En consulta no escribe. */
  const escribirCota = (nodo: string, val: string): void => {
    if (!editTram) return;
    const n = num(val);
    if (val === '' || (n !== null && Number.isFinite(n))) {
      setBorradorCota(null);
      setZNudo(nodo)(val);
    } else {
      setBorradorCota({ nodo, texto: val });
    }
  };
  const alEnfocarCota = (nodo: string): void => {
    if (!editTram) return;
    setFocoCota(nodo);
    setBorradorCota(null);
  };
  /* Salir solo limpia foco/borrador, sin escritura: lo válido ya se guardó al teclear y lo
   * inválido se descarta. Así enfocar y salir —o consultar, donde celdaEditable fuerza el
   * blur— no reescribe la cota ni pierde precisión (nada de fmtEs al blur). */
  const alSalirCota = (): void => {
    setFocoCota(null);
    setBorradorCota(null);
  };
  return (
    <>
      <TableScroll label="Tabla de tramos del piso">
        <table
          className="tbl tbl-sep"
          style={{
            fontSize: 12,
            borderCollapse: 'collapse',
          }}
        >
          <caption className="visually-hidden">Tramos del piso</caption>
          <thead>
            {/* Grupos del HTML (tr.grp): Recorrido / Tubería / Accesorios y cotas / Resultados. */}
            <tr>
              <th scope="col" colSpan={3} style={TH10}>
                Recorrido
              </th>
              <th scope="col" colSpan={3} style={TH10}>
                Tubería
              </th>
              <th scope="col" colSpan={3} style={TH10}>
                Accesorios y cotas
              </th>
              <th scope="col" colSpan={10} style={TH10}>
                Resultados
              </th>
            </tr>
            <tr>
              <th scope="col" style={TH10}>
                Tramo
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Texto de inicio definido por el usuario en el dibujo (ini del trazo); sin definir se muestra '—'. La letra del nudo interno va en el cálculo.">
                  Inicio
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Texto de fin definido por el usuario en el dibujo (fin del trazo); sin definir se muestra '—'. La letra del nudo interno va en el cálculo.">
                  Fin
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Material del tramo. Gris = lo trae el dibujo">
                  Material
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Diámetro. Auto: lo elige el motor por velocidad">Ø</InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Longitud total con desglose: planta + bajada a la derivación (del dibujo)">
                  L (m)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Accesorios dibujados en el tramo y su longitud equivalente (Leq) en metros, igual que «Accesorios del brazo» en Ramales del piso">
                  Accesorios
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Altura del nudo inicial sobre el NPT. Una cota por nudo: si el nudo aparece en otra fila, cambia en las dos. Vacío = la cota de los ramales">
                  Cota inicio (m)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Altura del nudo final sobre el NPT. En la derivación: altura de la derivación del montante">
                  Cota fin (m)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Diámetro con el que se calculó">Ø usado</InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Caudal de los ramales que este tramo alimenta en su nudo de inicio (equilibrado: Q = K·√P)">
                  Q propio (gpm)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Caudal de los tramos que este tramo alimenta (los anteriores en el orden del dibujo)">
                  Q de otros (gpm)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Q propio + Q de otros">Q total (gpm)</InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Pérdida por fricción y accesorios">Pérdidas (psi)</InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Presión por desnivel">Pe (psi)</InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Presión al inicio del tramo">P inicio (psi)</InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Presión al final del tramo (P inicio + pérdidas + Pe)">
                  P fin (psi)
                </InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Velocidad del agua">V (m/s)</InfoPopover>
              </th>
              <th scope="col" style={TH10}>
                <InfoPopover texto="Cálculo completo y dentro de límites">Estado</InfoPopover>
              </th>
            </tr>
          </thead>
          <tbody>
            {trams.map((f, i) => {
              const fij = fijosT.get(f.id) || { dn: false, mat: false };
              const dnSel = f.dn && f.dn !== 'auto' ? f.dn : 'auto';
              const dnOps = diamOpcionesDe(f.mat);
              if (!dnOps.includes(dnSel)) dnOps.push(dnSel);
              return (
                <tr key={f.id || i}>
                  <td
                    className="c"
                    style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}
                  >
                    {f.nombre}
                  </td>
                  <td
                    className="c"
                    style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}
                  >
                    {f.iniDibujo || '—'}
                  </td>
                  <td
                    className="c"
                    style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}
                  >
                    {f.finDibujo || '—'}
                  </td>
                  <td className="c" style={{ padding: '1px 2px' }}>
                    {/* Material editable igual que en Ramales: lo digitado manda sobre el dibujo. */}
                    {celdaEditable(
                      editTram,
                      <select
                        value={f.mat}
                        onChange={(e) => setTramo(i, 'mat')(e.target.value)}
                        title={fij.mat ? 'Material del dibujo (editable)' : undefined}
                        aria-label={`Material del tramo ${f.nombre}`}
                        style={{ ...CELDA, width: anchoValor(f.mat) }}
                      >
                        <option value="">—</option>
                        {MATERIALES.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>,
                    )}
                  </td>
                  <td className="c" style={{ padding: '1px 2px' }}>
                    {/* Ø editable con Auto igual que en Ramales (ped. usuario): el candado del
                     *  dibujo solo avisaba; editar escribe también el trazo. */}
                    {celdaEditable(
                      editTram,
                      <select
                        value={dnSel}
                        onChange={(e) => setTramo(i, 'dn')(e.target.value)}
                        title={
                          fij.dn
                            ? 'Diámetro del dibujo (editable; «Auto» lo resuelve el motor)'
                            : undefined
                        }
                        aria-label={`Diámetro del tramo ${f.nombre}`}
                        /* «Auto» necesita ~10ch (texto + flecha del select): con 6ch se veía «Aut» (ped. usuario). */
                        style={{ ...CELDA, width: dnSel === 'auto' ? '10ch' : anchoValor(dnSel) }}
                      >
                        {dnOps.map((o) => (
                          <option key={o} value={o}>
                            {o === 'auto' ? 'Auto' : o}
                          </option>
                        ))}
                      </select>,
                    )}
                  </td>
                  <td
                    className="c"
                    style={{ ...TDC, background: 'var(--bg3)', color: 'var(--txt3)' }}
                    title="Planta + bajada (del dibujo)"
                  >
                    {fmtEs(f.L)}
                    {f.desgBajada !== null && f.desgBajada > 0 ? (
                      <span style={{ display: 'block', fontSize: 11, color: 'var(--txt3)' }}>
                        {fmtEs(f.desgPlanta)} planta + {fmtEs(f.desgBajada)} bajada
                      </span>
                    ) : null}
                  </td>
                  <td className="c" style={{ padding: '1px 2px' }}>
                    {(() => {
                      /* teePaso (ped. usuario): la tee de la unión compartida se cuenta por
                       * ramal — brazoAccessories ya la trae en partes y en la Leq. */
                      const res = brazoAccessories(f, sistema ?? '', catEsp);
                      const texto = res.partes
                        .map((p) => `${Number.isInteger(p.n) ? p.n : fmtEs(p.n)} ${p.nombre}`)
                        .join(' · ');
                      const interior = res.vacio ? null : (
                        <>
                          {texto ? <span>{texto}</span> : null}
                          <span style={{ color: '#fff', fontWeight: 700 }}>
                            {res.total !== null
                              ? `Leq ${fmtEs(res.total)} m`
                              : 'Leq con el Ø usado'}
                          </span>
                        </>
                      );
                      if (!editTram || !setTramoAcc)
                        return interior ? <div style={ACC_TXT}>{interior}</div> : null;
                      return (
                        <button
                          type="button"
                          onClick={() => setAccIdx(i)}
                          aria-label={`Accesorios del tramo ${f.nombre}`}
                          title="Agregar o modificar los accesorios del tramo"
                          style={{
                            ...ACC_TXT,
                            flexDirection: 'row',
                            alignItems: 'center',
                            cursor: 'pointer',
                            background: 'transparent',
                            border: 0,
                            font: 'inherit',
                            width: '100%',
                          }}
                        >
                          {interior ? (
                            <>
                              <span
                                style={{
                                  flex: 1,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 1,
                                }}
                              >
                                {interior}
                              </span>
                              <span
                                aria-hidden="true"
                                title="Agregar accesorio"
                                style={{
                                  fontSize: 16,
                                  fontWeight: 700,
                                  color: 'var(--acc)',
                                  marginLeft: 6,
                                }}
                              >
                                +
                              </span>
                            </>
                          ) : (
                            <span style={{ color: 'var(--acc)' }}>Agregar accesorios</span>
                          )}
                        </button>
                      );
                    })()}
                  </td>
                  <td className="c" style={CELDA_COTA}>
                    {celdaEditable(
                      editTram,
                      <input
                        type="text"
                        inputMode="decimal"
                        value={
                          borradorCota?.nodo === f.de
                            ? borradorCota.texto
                            : focoCota === f.de
                              ? zDeNudo(red, f.de)
                              : fmtEntradaNum(zDeNudo(red, f.de))
                        }
                        placeholder={zRamTxt || '0'}
                        onFocus={() => alEnfocarCota(f.de)}
                        onChange={(e) => escribirCota(f.de, e.target.value)}
                        onBlur={alSalirCota}
                        aria-label={`Cota del nudo ${f.de}`}
                        style={{ ...CELDA, width: 56 }}
                      />,
                    )}
                  </td>
                  <td className="c" style={CELDA_COTA}>
                    {celdaEditable(
                      editTram,
                      <input
                        type="text"
                        inputMode="decimal"
                        value={
                          borradorCota?.nodo === f.a
                            ? borradorCota.texto
                            : focoCota === f.a
                              ? zDeNudo(red, f.a)
                              : fmtEntradaNum(zDeNudo(red, f.a))
                        }
                        placeholder={f.a === raiz ? fmt(altDeriv) : zRamTxt || '0'}
                        onFocus={() => alEnfocarCota(f.a)}
                        onChange={(e) => escribirCota(f.a, e.target.value)}
                        onBlur={alSalirCota}
                        aria-label={`Cota del nudo ${f.a}`}
                        style={{ ...CELDA, width: 56 }}
                      />,
                    )}
                  </td>
                  <td className="c" style={TDC}>
                    {f.dnUsado || '—'}
                  </td>
                  <td className="c" style={TDC}>
                    {fmtEs(f.Qpropio)}
                  </td>
                  <td className="c" style={TDC}>
                    {f.Qotros !== null && f.Qotros !== 0 ? fmtEs(f.Qotros) : '—'}
                  </td>
                  <td className="c" style={{ ...TDC, fontWeight: 600 }}>
                    {fmtEs(f.Q)}
                  </td>
                  <td className="c" style={TDC}>
                    {fmtEs(f.Pf)}
                  </td>
                  <td className="c" style={TDC}>
                    {fmtEs(f.Pe)}
                  </td>
                  <td className="c" style={TDC}>
                    {fmtEs(f.Pini)}
                  </td>
                  <td className="c" style={{ ...TDC, fontWeight: 600 }}>
                    {fmtEs(f.Pfin)}
                  </td>
                  <td className="c" style={TDC}>
                    {fmtEs(f.V)}
                  </td>
                  <td
                    className="c"
                    style={{
                      ...TDC,
                      color: f.ok ? 'var(--succ, #5DBB83)' : 'var(--err, #F04545)',
                      fontWeight: 700,
                    }}
                  >
                    {f.ok ? 'OK' : 'revisar'}
                  </td>
                </tr>
              );
            })}
            {trams.length === 0 && (
              <tr>
                <td colSpan={19} style={TDC}>
                  Sin tramos extraídos.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableScroll>
      {filaModal && accIdx !== null ? (
        <RciAccessoriesModal
          titulo={`Accesorios del tramo ${filaModal.iniDibujo || filaModal.de} → ${filaModal.finDibujo || filaModal.a}`}
          vivo={[
            { label: 'Leq', valor: resModal?.total != null ? `${fmtEs(resModal.total)} m` : '—' },
            { label: 'Pf', valor: filaModal.Pf !== null ? `${fmtEs(filaModal.Pf)} psi` : '—' },
            { label: 'Q', valor: filaModal.Q !== null ? `${fmtEs(filaModal.Q)} gpm` : '—' },
            {
              label: 'P fin',
              valor: filaModal.Pfin !== null ? `${fmtEs(filaModal.Pfin)} psi` : '—',
            },
          ]}
          fila={filaModal}
          sistema={sistema ?? ''}
          catEsp={catEsp}
          onGuardar={(cambios) => setTramoAcc?.(accIdx, { ...cambios, accManual: 'true' })}
          onUsarDibujo={setTramoAcc ? usarDibujoTramo : undefined}
          onCerrar={() => setAccIdx(null)}
        />
      ) : null}
    </>
  );
}

/** Cota digitada de un nudo (vacío = placeholder). */
function zDeNudo(red: Red | undefined, nudo: string): string {
  const n = red?.nodos?.[nudo];
  return n && n.z !== undefined && n.z !== null && n.z !== '' ? String(n.z) : '';
}

export default RciTramosTable;
