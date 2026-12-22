/** Catálogo de accesorios especiales de ENTRADAS RCI (Red Contra Incendio): filas código/
 *  nombre/modo/valor editables, con alta y borrado. Ej: 'VA' (válvula de alarma) con modo LD
 *  y valor 50 aparece en el panel de accesorios. */
import { useEffect } from 'react';
import { getActiveProyectoId } from '../../services/storageService.ts';
import { publicarCatalogo } from '../../utils/rci/projectAccessoryCatalog.ts';
import { EditTablaBtn, useEditarTabla } from './RCIUI.tsx';
import { celdaEditable } from './RCIEditableCell.tsx';
import { BTN, INC, NOTAC, TDCC, TH_TUBERIA, type EditarRci } from './RCIInputTableStyles.ts';
import { RciInputTableScroll } from './RCIInputTableScroll.tsx';
import type { EspAcc } from '../../lib/rci/tables.ts';
import type { RciState } from '../../lib/rci/types.ts';
import { CODIGOS_RESERVADOS_RCI } from '../../lib/PlanoEngine/renderers/accRciSpecial.ts';
/* ---------------- Catálogo de accesorios especiales ---------------- */

/** Avisos del código en modo edición (no bloquean el guardado): vacío, reservado, duplicado o
 *  mayor de 3 letras (el símbolo del dibujo muestra máx. 3). Ej: ['VA','VA'] → «duplicado». */
function avisosCodigo(a: EspAcc, esp: EspAcc[]): string[] {
  const cod = String(a.cod ?? '')
    .trim()
    .toUpperCase();
  if (!cod) return ['Código vacío'];
  const avisos: string[] = [];
  if (cod.length > 3)
    avisos.push('Código mayor a 3 letras: en el dibujo se verá con las 3 primeras');
  if (CODIGOS_RESERVADOS_RCI.has(cod)) avisos.push('Código reservado: usará el símbolo estándar');
  if (
    esp.filter(
      (r) =>
        String(r.cod ?? '')
          .trim()
          .toUpperCase() === cod,
    ).length > 1
  )
    avisos.push('Código duplicado');
  return avisos;
}

/** Modos de pérdida de un accesorio especial (select del HTML). */
const MODOS_ESP: [string, string][] = [
  ['LD', 'L/D (× Ø interior)'],
  ['Leq', 'Leq fija (m)'],
  ['dp', 'Δp (psi) a Q ref.'],
];

/** Catálogo de accesorios especiales (st.esp): el código aparece en el panel de accesorios de
 *  cada ramal/tramo. Ej: 'VA' (válvula de alarma) con modo LD y valor 50. */
function TablaEsp({ estado, editar }: { estado: RciState; editar: EditarRci }) {
  const [edit, toggleEdit] = useEditarTabla();
  const esp = estado.esp || [];
  const proyecto = getActiveProyectoId();
  useEffect(() => {
    if (proyecto) publicarCatalogo(proyecto, estado.esp);
  }, [proyecto, estado.esp]);
  const setE =
    (i: number, k: keyof EspAcc, esNum = false) =>
    (v: string) =>
      editar((e) => ({
        ...e,
        esp: e.esp.map((r, j) => (j === i ? { ...r, [k]: esNum && v !== '' ? Number(v) : v } : r)),
      }));
  const del = (i: number) => editar((e) => ({ ...e, esp: e.esp.filter((_, j) => j !== i) }));
  const add = () =>
    editar((e) => ({
      ...e,
      esp: [...e.esp, { cod: '', nombre: '', modo: 'Leq', valor: '', qref: '' }],
    }));
  return (
    <section className="card" style={{ width: 'fit-content', maxWidth: '100%' }}>
      <div className="card-h" style={{ padding: '4px 10px' }}>
        <h3
          className="card-t"
          style={{
            fontSize: 15,
            color: 'var(--txt2)',
            display: 'flex',
            alignItems: 'center',
            gap: 7,
          }}
        >
          <img
            src="/iconos/accesorios_especiales.webp"
            alt=""
            loading="lazy"
            style={{ width: 22, height: 22, objectFit: 'contain' }}
          />
          Catálogo de accesorios especiales
        </h3>
        <div style={{ marginLeft: 'auto' }}>
          <EditTablaBtn on={edit} onToggle={toggleEdit} />
        </div>
      </div>
      <div style={{ padding: 6 }}>
        <p style={{ ...NOTAC, margin: '2px 0 8px', maxWidth: 640 }}>
          Los valores por defecto son de referencia (Crane TP-410): reemplácelos con el dato del
          fabricante.
        </p>
        <RciInputTableScroll label="Catálogo de accesorios especiales">
          <table className="tbl" style={{ fontSize: 14, borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th scope="col" style={TH_TUBERIA}>
                  Código
                </th>
                <th scope="col" style={TH_TUBERIA}>
                  Accesorio
                </th>
                <th scope="col" style={TH_TUBERIA}>
                  Cómo se da la pérdida
                </th>
                <th scope="col" style={TH_TUBERIA}>
                  Valor
                </th>
                <th scope="col" style={TH_TUBERIA}>
                  Q ref. (gpm)
                </th>
                <th scope="col" style={TH_TUBERIA} />
              </tr>
            </thead>
            <tbody>
              {esp.map((a, i) => (
                <tr key={i}>
                  <td style={TDCC}>
                    {celdaEditable(
                      edit,
                      <input
                        type="text"
                        maxLength={3}
                        value={String(a.cod ?? '')}
                        aria-label={`Código del accesorio ${i + 1}`}
                        onChange={(e) => setE(i, 'cod')(e.target.value.toUpperCase())}
                        style={{ ...INC, width: 54 }}
                      />,
                    )}
                    {edit &&
                      avisosCodigo(a, esp).map((m) => (
                        <div key={m} style={{ ...NOTAC, color: '#f5a623', margin: 0 }}>
                          {m}
                        </div>
                      ))}
                  </td>
                  <td style={TDCC}>
                    {celdaEditable(
                      edit,
                      <input
                        type="text"
                        value={String(a.nombre ?? '')}
                        aria-label={`Nombre del accesorio ${i + 1}`}
                        onChange={(e) => setE(i, 'nombre')(e.target.value)}
                        style={{ ...INC, width: 230 }}
                      />,
                    )}
                  </td>
                  <td style={TDCC}>
                    {celdaEditable(
                      edit,
                      <select
                        value={a.modo}
                        aria-label={`Modo del accesorio ${i + 1}`}
                        onChange={(e) => setE(i, 'modo')(e.target.value)}
                        style={{ ...INC, width: 180 }}
                      >
                        {MODOS_ESP.map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>,
                    )}
                  </td>
                  <td style={TDCC}>
                    {celdaEditable(
                      edit,
                      <input
                        type="number"
                        step="any"
                        value={String(a.valor ?? '')}
                        aria-label={`Valor del accesorio ${i + 1}`}
                        onChange={(e) => setE(i, 'valor', true)(e.target.value)}
                        style={{ ...INC, width: 50, WebkitAppearance: 'textfield' }}
                      />,
                    )}
                  </td>
                  <td style={TDCC}>
                    {a.modo === 'dp' ? (
                      celdaEditable(
                        edit,
                        <input
                          type="number"
                          step="any"
                          value={String(a.qref ?? '')}
                          aria-label={`Caudal de referencia del accesorio ${i + 1}`}
                          onChange={(e) => setE(i, 'qref', true)(e.target.value)}
                          style={{ ...INC, width: 50, WebkitAppearance: 'textfield' }}
                        />,
                      )
                    ) : (
                      <span style={{ color: 'var(--txt3)' }}>—</span>
                    )}
                  </td>
                  <td style={TDCC}>
                    <button
                      type="button"
                      title="Eliminar"
                      aria-label={`Eliminar accesorio ${i + 1}`}
                      disabled={!edit}
                      onClick={() => del(i)}
                      style={{ ...BTN, fontSize: 14, padding: '0 6px' }}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </RciInputTableScroll>
        <div style={{ marginTop: 4 }}>
          <button type="button" disabled={!edit} onClick={add} style={{ ...BTN, fontSize: 14 }}>
            + Añadir accesorio
          </button>
        </div>
        <p style={NOTAC}>
          L/D: la longitud equivalente es L/D × diámetro interior del tramo. Δp: pérdida del
          fabricante a un caudal de referencia, escalada con (Q/Qref)^1,85. La VRP trae L/D de
          referencia (≈83, de 9 m en 4″ según Victaulic 867-42T-20): editable como los demás.
        </p>
      </div>
    </section>
  );
}
export { TablaEsp };
