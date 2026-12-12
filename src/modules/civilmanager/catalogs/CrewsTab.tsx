import { useMemo, useState } from 'react';
import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';
import { useCivilManager } from '../context.tsx';
import { calcCuadrillaCost, fmtMoneda } from '../calc.ts';
import { genCodeFor } from '../codeGen.ts';
import { CrudFooter } from '../shared/CrudFooter.tsx';
import { NumInput } from '../shared/NumInput.tsx';
import { askConfirm } from '../shared/ConfirmDialog.tsx';
import { ActionIcon } from '../shared/icons.tsx';
import { XlRowNum, XlScroll, XlWrap } from '../shared/XlTable.tsx';
import { DimEnLectura, EditableSection, TableHeader, useEditable } from '../shared/EditLock.tsx';
import type { Cuadrilla, CuadrillaIntegrante } from '../types.ts';

/** Provider propio + cuerpo en hijo: useEditable en este body resolvería el provider
 *  del padre (siempre true), no el de esta pestaña. */
export function CuadrillasTab() {
  return (
    <EditableSection dim={false}>
      <CuadrillasCuerpo />
    </EditableSection>
  );
}

/** Cuerpo de Cuadrillas: lista a la izquierda y, al seleccionar una, edita sus integrantes (cargo × cantidad) mostrando costo/día y costo/hora vía calcCuadrillaCost + fmtMoneda. Ej: 1 oficial + 2 ayudantes → costo/día de la cuadrilla completa. */
function CuadrillasCuerpo() {
  const { state, patch, cargosCalc, esHora } = useCivilManager();
  const editable = useEditable();
  const [selIdx, setSelIdx] = useState<number | null>(state.cuadrillas.length ? 0 : null);
  const [search, setSearch] = useState('');

  const cargoMap = useMemo(() => new Map(cargosCalc.map((c) => [c.id, c])), [cargosCalc]);

  const filtered = search
    ? state.cuadrillas.filter((c) =>
        (c.codigo + c.descripcion).toLowerCase().includes(search.toLowerCase()),
      )
    : state.cuadrillas;

  function setCuadrillas(next: Cuadrilla[]) {
    patch({ cuadrillas: next });
  }

  function addCuadrilla() {
    const nueva: Cuadrilla = {
      id: crypto.randomUUID(),
      codigo: genCodeFor(state.cuadrillas, 'CU'),
      descripcion: 'Nueva cuadrilla',
      integrantes: [],
    };
    setCuadrillas([...state.cuadrillas, nueva]);
    setSelIdx(state.cuadrillas.length);
  }

  async function delCuadrilla(id: string) {
    if (!(await askConfirm('¿Eliminar esta cuadrilla?'))) return;
    const idx = state.cuadrillas.findIndex((c) => c.id === id);
    setCuadrillas(state.cuadrillas.filter((c) => c.id !== id));
    if (selIdx === idx) setSelIdx(null);
  }

  const sel = selIdx !== null ? filtered[selIdx] : null;
  const selRealIdx = sel ? state.cuadrillas.findIndex((c) => c.id === sel.id) : -1;

  function updSel(patchObj: Partial<Cuadrilla>) {
    if (selRealIdx < 0) return;
    const next = [...state.cuadrillas];
    next[selRealIdx] = { ...next[selRealIdx], ...patchObj };
    setCuadrillas(next);
  }

  function addIntegrante() {
    if (!sel || !cargosCalc.length) return;
    const nuevo: CuadrillaIntegrante = {
      id: crypto.randomUUID(),
      cargo_id: cargosCalc[0].id,
      cantidad: 1,
    };
    updSel({ integrantes: [...sel.integrantes, nuevo] });
  }

  function updIntegrante(i: number, k: keyof CuadrillaIntegrante, v: string | number) {
    if (!sel) return;
    const next = [...sel.integrantes];
    next[i] = { ...next[i], [k]: v };
    updSel({ integrantes: next });
  }

  function delIntegrante(i: number) {
    if (!sel) return;
    updSel({ integrantes: sel.integrantes.filter((_, j) => j !== i) });
  }

  const cost = sel
    ? calcCuadrillaCost(sel, cargoMap, state.config.dias_mes, state.config.horas_mes, esHora)
    : null;

  return (
    <div className="cm-split">
      {/* Sidebar izquierda: altura = contenido (sin scroll propio — orig. usuario). */}
      <XlWrap className="cm-xl-self-start">
        <TableHeader title="Cuadrillas" icon="cuadrillas_tabla" />
        <DimEnLectura>
          <XlScroll className="cm-xl-scroll-none">
            <table>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">
                    <InfoPopover texto="Código único de la cuadrilla (CU-xxx), generado automáticamente.">
                      Código
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Nombre de la cuadrilla.">Descripción</InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Cuántos cargos componen la cuadrilla.">
                      Integrantes
                    </InfoPopover>
                  </th>
                  <th scope="col" aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="cm-empty-row">
                      Sin cuadrillas
                    </td>
                  </tr>
                )}
                {filtered.map((c, i) => (
                  <tr
                    key={c.id}
                    onClick={() => setSelIdx(i)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelIdx(i);
                      }
                    }}
                    className={`cm-click-row${selIdx === i ? ' cm-row-selected' : ''}`}
                  >
                    <XlRowNum n={i + 1} />
                    <td>{c.codigo}</td>
                    <td>{c.descripcion}</td>
                    <td>{c.integrantes.length}</td>
                    {/* Solo eliminar: seleccionar ya es clic en la fila (orig. usuario). */}
                    <td className="cm-col-act">
                      <button
                        type="button"
                        className="cm-btn-icon"
                        onClick={() => delCuadrilla(c.id)}
                        aria-label="Eliminar cuadrilla"
                        disabled={!editable}
                      >
                        <ActionIcon name="delete" label="Eliminar cuadrilla" color="var(--err)" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </XlScroll>
        </DimEnLectura>
        <CrudFooter
          onAdd={addCuadrilla}
          addLabel="Nueva Cuadrilla"
          search={{ value: search, onChange: setSearch, placeholder: 'Buscar…' }}
          countLabel="Total:"
          count={filtered.length}
        />
      </XlWrap>

      {sel && (
        <XlWrap className="cm-xl-flex1">
          <TableHeader title="Integrantes de la cuadrilla" icon="integrantes_cuadrilla" />
          <fieldset disabled={!editable} className="cm-fieldset-flush">
            <DimEnLectura>
              <div className="cm-toolbar-row">
                <input
                  className="cm-ni cm-ni-w240"
                  value={sel.descripcion}
                  onChange={(e) => updSel({ descripcion: e.target.value })}
                  aria-label="Nombre de la cuadrilla"
                />
                <span className="cm-flex-1" />
                <span className="cm-muted-11">
                  Costo/día: <b>{fmtMoneda(cost?.costoDia ?? 0)}</b> · Costo/hora:{' '}
                  <b>{fmtMoneda(cost?.costoHora ?? 0)}</b>
                </span>
              </div>
              <XlScroll>
                <table>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">
                        <InfoPopover texto="Rol del integrante; su costo/hora viene del catálogo de colaboradores.">
                          Cargo
                        </InfoPopover>
                      </th>
                      <th scope="col">
                        <InfoPopover texto="Número de personas de ese cargo en la cuadrilla.">
                          Cantidad
                        </InfoPopover>
                      </th>
                      <th scope="col" aria-label="Acciones" />
                    </tr>
                  </thead>
                  <tbody>
                    {sel.integrantes.length === 0 && (
                      <tr>
                        <td colSpan={4} className="cm-empty-row">
                          Sin integrantes
                        </td>
                      </tr>
                    )}
                    {sel.integrantes.map((int, i) => (
                      <tr key={int.id}>
                        <XlRowNum n={i + 1} />
                        <td>
                          <select
                            className="cm-sel"
                            value={int.cargo_id}
                            onChange={(e) => updIntegrante(i, 'cargo_id', e.target.value)}
                            aria-label="Cargo"
                          >
                            {cargosCalc.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.descripcion}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <NumInput
                            value={int.cantidad}
                            decimals={2}
                            onChange={(v) => updIntegrante(i, 'cantidad', v)}
                          />
                        </td>
                        <td className="cm-col-act">
                          <button
                            type="button"
                            className="cm-btn-icon"
                            onClick={() => delIntegrante(i)}
                            aria-label="Eliminar integrante"
                          >
                            <ActionIcon
                              name="delete"
                              label="Eliminar integrante"
                              color="var(--err)"
                            />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </XlScroll>
            </DimEnLectura>
            <CrudFooter
              onAdd={addIntegrante}
              addLabel="Agregar Integrante"
              countLabel="Integrantes:"
              count={sel.integrantes.length}
            />
          </fieldset>
        </XlWrap>
      )}
    </div>
  );
}
