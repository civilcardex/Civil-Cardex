import { useMemo, useState } from 'react';
import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';
import { useCivilManager } from '../context.tsx';
import { fechaCivil, fmtMoneda } from '../calc.ts';
import { genCodeFor } from '../codeGen.ts';
import { askConfirm } from '../shared/ConfirmDialog.tsx';
import { showToast } from '../shared/Toast.tsx';
import { CrudFooter } from '../shared/CrudFooter.tsx';
import { DimEnLectura, EditableSection, TableHeader, useEditable } from '../shared/EditLock.tsx';

import { ActionIcon } from '../shared/icons.tsx';
import { XlAct, XlRowNum, XlScroll, XlWrap } from '../shared/XlTable.tsx';
import { ApuEditor } from './ApuEditor';
import { exportApuExcel, exportApuPdf } from './apuExport.ts';
import type { Apu } from '../types.ts';

/** Tab de catálogo APU (Análisis de Precios Unitarios): lista de análisis con buscar/agregar/borrar y export Excel/PDF por fila. Ej: 'Excavación m³' con su costo_unitario calculado en vivo. */
export function ApuCatalog() {
  const { state, patch, cargosCalc, esHora, apuCalcMap, apusBasicoCalc } = useCivilManager();
  const editable = useEditable();
  const [selId, setSelId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    if (!search) return state.apus;
    const s = search.toLowerCase();
    return state.apus.filter(
      (a) =>
        a.codigo.toLowerCase().includes(s) ||
        a.nombre.toLowerCase().includes(s) ||
        a.categoria.toLowerCase().includes(s),
    );
  }, [state.apus, search]);

  const sel = selId ? (state.apus.find((a) => a.id === selId) ?? null) : null;

  function addApu() {
    const nuevo: Apu = {
      id: crypto.randomUUID(),
      codigo: genCodeFor(state.apus, 'APU'),
      nombre: 'Nuevo APU',
      categoria: state.categorias_apu[0]?.categoria ?? '',
      unidad: state.config_listas.unidades[0]?.abreviatura ?? 'un',
      fecha_creacion: fechaCivil(),
      es_basico: false,
      recursos_mo: [],
      recursos_eq: [],
      recursos_ins: [],
      recursos_transporte: [],
    };
    patch({ apus: [...state.apus, nuevo] });
    setSelId(nuevo.id);
  }

  function updateApu(id: string, p: Partial<Apu>) {
    patch({ apus: state.apus.map((a) => (a.id === id ? { ...a, ...p } : a)) });
  }

  /** Borra el APU solo si nadie lo referencia: bloquea si está en ítems de presupuestos o como básico de un insumo 'Preparado en obra' (borrarlo dejaría esos costos en cero). */
  async function delApu(id: string) {
    const usadoEnPresupuestos = state.presupuestos.some((p) =>
      p.items.some((it) => it.apu_id === id),
    );
    const usadoComoBasico = state.insumos.some((x) => x.apu_basico_id === id);
    if (usadoEnPresupuestos || usadoComoBasico) {
      showToast('No se puede eliminar: el APU está referenciado en presupuestos o insumos', {
        type: 'err',
      });
      return;
    }
    if (!(await askConfirm('¿Eliminar este APU?'))) return;
    patch({ apus: state.apus.filter((a) => a.id !== id) });
    if (selId === id) setSelId(null);
  }

  function exportCtx() {
    return {
      cargosCalc,
      equipos: state.equipos,
      insumos: state.insumos,
      usarFP: state.config.usar_fp_en_apu,
      esHora,
      apuCalcMap,
      abMap: new Map(apusBasicoCalc.map((a) => [a.id, a])),
    };
  }

  return (
    <EditableSection dim={false}>
      <XlWrap>
        <TableHeader title="Análisis de precios unitarios" icon="analisis_precios_unitarios" />
        <DimEnLectura>
          <XlScroll>
            <table>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">
                    <InfoPopover texto="Código único del APU (APU-xxx), generado automáticamente.">
                      Código
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Nombre de la actividad o partida del APU.">
                      Nombre
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Categoría del APU (lista editable en Configuración).">
                      Categoría
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Unidad de obra del APU (m2, m3, ml…).">Unidad</InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Costo directo calculado: mano de obra + equipo + insumos + transporte + herramienta menor (FP aparte si la config lo manda así).">
                      Costo Unitario
                    </InfoPopover>
                  </th>
                  <th scope="col" aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="cm-empty-row">
                      Sin APU
                    </td>
                  </tr>
                )}
                {filtered.map((a, i) => (
                  <tr
                    key={a.id}
                    className={`cm-click-row${selId === a.id ? ' cm-row-activo' : ''}`}
                    tabIndex={0}
                    onClick={() => setSelId(a.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelId(a.id);
                      }
                    }}
                  >
                    <XlRowNum n={i + 1} />
                    <td>{a.codigo}</td>
                    <td>{a.nombre}</td>
                    <td>{a.categoria}</td>
                    <td>{a.unidad}</td>
                    <td>{fmtMoneda(apuCalcMap.get(a.id)?.totalDirecto ?? 0)}</td>
                    <XlAct onDelete={() => delApu(a.id)} />
                  </tr>
                ))}
              </tbody>
            </table>
          </XlScroll>
          <CrudFooter
            onAdd={addApu}
            addLabel="Nuevo APU"
            search={{ value: search, onChange: setSearch, placeholder: 'Buscar…' }}
            countLabel="Total:"
            count={filtered.length}
          />
        </DimEnLectura>
      </XlWrap>

      {sel && (
        <DimEnLectura>
          <div>
            <div className="cm-export-row">
              <button
                type="button"
                data-lectura="true"
                className="cm-btn cm-btn-warn"
                onClick={() => exportApuExcel(sel, exportCtx())}
              >
                <ActionIcon name="download" label="" /> Exportar Excel
              </button>
              <button
                type="button"
                data-lectura="true"
                className="cm-btn cm-btn-warn"
                onClick={() => exportApuPdf(sel, exportCtx())}
              >
                <ActionIcon name="picture_as_pdf" label="" /> Exportar PDF
              </button>
            </div>
            <fieldset disabled={!editable} className="cm-fieldset-flush">
              <ApuEditor apu={sel} onUpdate={(p) => updateApu(sel.id, p)} />
            </fieldset>
          </div>
        </DimEnLectura>
      )}
    </EditableSection>
  );
}
