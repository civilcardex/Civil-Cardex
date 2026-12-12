import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';
import { useCivilManager } from '../context.tsx';
import { fechaCivil, flattenPresupuestos, getTipoProyecto } from '../calc.ts';
import { getPaisData } from '../seedData.ts';
import { genCodeFor } from '../codeGen.ts';
import { askConfirm } from '../shared/ConfirmDialog.tsx';
import { CrudFooter } from '../shared/CrudFooter.tsx';
import { XlAct, XlRowNum, XlScroll, XlWrap } from '../shared/XlTable.tsx';
import { DimEnLectura, TableHeader } from '../shared/EditLock.tsx';
import { useEditable } from '../shared/EditLock.tsx';
import type { EstadoPresupuesto, Presupuesto } from '../types.ts';

const ESTADO_LABEL: Record<EstadoPresupuesto, string> = {
  borrador: 'Borrador',
  en_revision: 'En Revisión',
  cerrado: 'Cerrado',
};

interface Props {
  selId: string | null;
  onSelect: (id: string) => void;
}

/** Árbol de presupuestos (hasta 2 niveles: principal -> sub_proyecto) con alta/borrado y cambio de estado (borrador/en revisión/cerrado). Ej: seleccionar 'Torre Norte' carga sus ítems a la derecha. */
export function ProyectosPanel({ selId, onSelect }: Props) {
  const { state, patch } = useCivilManager();
  const editable = useEditable();
  const flat = flattenPresupuestos(state.presupuestos);

  /** Crea un presupuesto en 'borrador' con el AIU/IVA de la config vigente y snaps vacías: las fotos se capturan al cerrar (H-10), no al crear. */
  function crear() {
    const nuevo: Presupuesto = {
      id: crypto.randomUUID(),
      codigo: genCodeFor(state.presupuestos, 'PPT'),
      nombre: 'Nuevo presupuesto',
      entidad: '',
      contrato: '',
      objeto: '',
      plazo: '',
      fecha_creacion: fechaCivil(),
      ciudad: '',
      departamento: '',
      elaborado_por: '',
      activo: true,
      con_sub_proyectos: false,
      parent_id: null,
      estado: 'borrador',
      fecha_cierre: '',
      observaciones: '',
      items: [],
      aiu_override: {
        activo: false,
        pct_a: state.config.pct_administracion,
        pct_i: state.config.pct_imprevistos,
        pct_u: state.config.pct_utilidad,
        // IVA del país activo (CO 19, PE 18, EC 15, CL 19, AR 21, BO 13).
        iva_pct: getPaisData(state.config.pais, state.config_listas.perfiles_pais).iva_pct,
      },
      /* H-10 (plan 2026-11-27): las snaps se capturan AL CIERRE, no aquí — un borrador
       * recalcula con catálogos vivos (calcMapParaPres ignora las snaps) y capturarlas en
       * la creación congelaba referencias que ya serían viejas al cerrar. */
      factores_snap: [],
      cargos_snap: [],
      apus_snap: [],
      insumos_snap: [],
      equipos_snap: [],
      cuadrillas_snap: [],
      perfil_pais_snap: null,
      herr_pct_snap: state.config.herr_pct,
      usar_fp_en_apu_snap: state.config.usar_fp_en_apu,
    };
    patch({ presupuestos: [...state.presupuestos, nuevo] });
    onSelect(nuevo.id);
  }

  async function eliminar(id: string) {
    const tieneHijos = state.presupuestos.some((p) => p.parent_id === id);
    if (tieneHijos) {
      if (
        !(await askConfirm(
          'Este presupuesto tiene sub-proyectos. ¿Eliminar de todas formas? (los sub-proyectos quedarán huérfanos)',
        ))
      )
        return;
    } else if (!(await askConfirm('¿Eliminar este presupuesto?'))) {
      return;
    }
    patch({ presupuestos: state.presupuestos.filter((p) => p.id !== id) });
  }

  /** Escribe un campo del presupuesto; al pasar a 'cerrado' congela además las snaps (catálogos y perfil vigentes en ese instante) para que editar el catálogo global no mueva lo ya entregado. */
  function upd(id: string, k: keyof Presupuesto, v: string | boolean) {
    patch({
      presupuestos: state.presupuestos.map((p) => {
        if (p.id !== id) return p;
        // Doctrina 'cerrado' = congelado: al pasar a cerrado se REFRESCAN las snaps con los
        // catálogos vigentes (las del crear ya serían viejas). Volviendo a borrador/en
        // revisión el cálculo vuelve a ser vivo (calcMapParaPres ignora las snaps).
        if (k === 'estado' && v === 'cerrado') {
          return {
            ...p,
            estado: 'cerrado',
            fecha_cierre: fechaCivil(),
            factores_snap: state.factoresPrestaciones,
            cargos_snap: state.cargos,
            apus_snap: state.apus,
            insumos_snap: state.insumos,
            equipos_snap: state.equipos,
            cuadrillas_snap: state.cuadrillas,
            perfil_pais_snap:
              state.config_listas.perfiles_pais.find((pp) => pp.codigo === state.config.pais) ??
              p.perfil_pais_snap,
            herr_pct_snap: state.config.herr_pct,
            usar_fp_en_apu_snap: state.config.usar_fp_en_apu,
          };
        }
        return { ...p, [k]: v };
      }),
    });
  }

  return (
    <XlWrap>
      <TableHeader title="Proyectos" icon="proyectos.svg" />
      <DimEnLectura>
        <XlScroll>
          <fieldset disabled={!editable} className="cm-fieldset-flush">
            <table>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">
                    <InfoPopover texto="Código único del presupuesto, generado automáticamente.">
                      Código
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Nombre del proyecto o presupuesto.">Nombre</InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Tipo de presupuesto (obra, estudio, etc.).">
                      Tipo
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Borrador, en cierre o cerrado; controla si se puede editar.">
                      Estado
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Cantidad de ítems del presupuesto.">Ítems</InfoPopover>
                  </th>
                  <th scope="col" aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {flat.length === 0 && (
                  <tr>
                    <td colSpan={7} className="cm-empty-row">
                      Sin presupuestos
                    </td>
                  </tr>
                )}
                {flat.map(({ pres, level }, i) => (
                  <tr
                    key={pres.id}
                    className={`cm-click-row${selId === pres.id ? ' cm-row-activo' : ''}`}
                    tabIndex={0}
                    onClick={() => onSelect(pres.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelect(pres.id);
                      }
                    }}
                  >
                    <XlRowNum n={i + 1} />
                    <td>{pres.codigo}</td>
                    <td className={level ? 'cm-td-indent' : undefined}>
                      {level > 0 ? '↳ ' : ''}
                      {pres.nombre}
                    </td>
                    <td>{getTipoProyecto(pres, state.presupuestos)}</td>
                    <td>
                      <select
                        className="cm-sel"
                        aria-label="Estado"
                        value={pres.estado}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => upd(pres.id, 'estado', e.target.value)}
                      >
                        {Object.entries(ESTADO_LABEL).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>{pres.items.length}</td>
                    <XlAct onDelete={() => eliminar(pres.id)} />
                  </tr>
                ))}
              </tbody>
            </table>
          </fieldset>
        </XlScroll>
      </DimEnLectura>
      <CrudFooter
        onAdd={crear}
        addLabel="Nuevo Presupuesto"
        countLabel="Total:"
        count={state.presupuestos.length}
      />
    </XlWrap>
  );
}
