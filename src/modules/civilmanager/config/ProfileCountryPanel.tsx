import { useCivilManager } from '../context.tsx';
import { useState } from 'react';
import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';
import { supabase } from '../../../lib/supabase.ts';
import {
  assertWorkspaceWriteAccess,
  notifyWorkspaceWriteRejected,
} from '../../../lib/subscriptions/writeAccess.ts';
import { NumInput } from '../shared/NumInput.tsx';
import { XlRowNum, XlScroll, XlWrap } from '../shared/XlTable.tsx';
import { DimEnLectura, TableHeader } from '../shared/EditLock.tsx';
import { useEditable } from '../shared/EditLock.tsx';
import { showToast } from '../shared/Toast.tsx';
import { FP_POR_PAIS, perfilesPaisDefault } from '../seedData.ts';
import type { CivilManagerState, FactorPrestacional, PerfilPais } from '../types.ts';

/** ¿El usuario EDITÓ a mano sus FP (Factores Prestacionales)? Compara contra TODAS las semillas por país: si matchea alguna, son semilla (sin editar); si no, son suyos. */
function fpEditados(state: CivilManagerState): boolean {
  const actual = state.factoresPrestaciones
    .map((f) => `${f.codigo}|${f.nombre}|${f.factor}|${f.tipo}`)
    .sort()
    .join('||');
  const semillas = Object.values(FP_POR_PAIS).map((lista) =>
    lista
      .map((f) => `${f.codigo}|${f.nombre}|${f.factor}|${f.tipo}`)
      .sort()
      .join('||'),
  );
  return !semillas.includes(actual);
}

/** Reemplaza los FP por los semilla del país (ids nuevos, igual que en el arranque). */
function fpDePais(codigo: string): FactorPrestacional[] {
  return (FP_POR_PAIS[codigo] ?? FP_POR_PAIS.CO).map((f) => ({ ...f, id: crypto.randomUUID() }));
}

/** Panel de perfiles por país: salario mínimo, IVA, moneda, días/horas del mes y si se cotiza por hora. Ej: Colombia mes/30 días; jornal sobre 25 días. "Usar" copia salario/moneda/jornadas/IVA y, si los FP siguen semilla (sin editar a mano), siembra los FP del país. */
export function PerfilPaisPanel() {
  const { state, patch } = useCivilManager();
  const [fijandoPais, setFijandoPais] = useState(false);
  const [confirmandoEconomia, setConfirmandoEconomia] = useState(false);
  const [errorConfirmacion, setErrorConfirmacion] = useState<string | null>(null);
  const editable = useEditable();
  const items = state.config_listas.perfiles_pais;
  // Vista alfabética; conserva el índice real para upd(i) sobre el estado sin ordenar.
  const vista = items
    .map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.nombre.localeCompare(b.p.nombre, 'es'));

  function upd(i: number, k: keyof PerfilPais, v: string | number) {
    const n = [...items];
    n[i] = { ...n[i], [k]: v };
    patch({ config_listas: { ...state.config_listas, perfiles_pais: n } });
  }

  /** Activa el perfil elegido en todo el módulo (país, salario, moneda, IVA, jornadas); los FP (Factores Prestacionales) se resiembran solo si el usuario no los editó a mano. */
  function usar(p: PerfilPais) {
    const editados = fpEditados(state);
    patch({
      config: {
        ...state.config,
        pais: p.codigo,
        salario_base: p.smmlv,
        moneda: p.moneda,
        iva_pct: p.iva_pct,
        dias_mes: p.dias_mes,
        horas_mes: p.horas_mes,
        unidad: p.unidad,
      },
      // FP sin editar a mano → semilla del país nuevo; editados → conservados con aviso.
      ...(editados ? {} : { factoresPrestaciones: fpDePais(p.codigo) }),
    });
    if (editados) {
      showToast('FP actuales conservados (editados a mano)');
    }
  }

  /** Fija el país elegido como país DEL PROYECTO en la BD (RPC (llamada a procedimiento remoto de Supabase) `cm_asignar_pais_proyecto`), no solo en la config local: sin proyecto abierto no hay nada que fijar. */
  async function fijarPaisDelProyecto(): Promise<void> {
    const proyectoId = localStorage.getItem('cm_proyecto_activo_id');
    if (!proyectoId) {
      showToast('Abre un proyecto antes de fijar su país.');
      return;
    }
    const scope = { modulo: 'manage', proyectoId } as const;
    setFijandoPais(true);
    try {
      assertWorkspaceWriteAccess(scope);
      const { error } = await supabase.rpc('cm_asignar_pais_proyecto', {
        p_proyecto_id: proyectoId,
        p_pais_codigo: state.config.pais,
      });
      if (error) notifyWorkspaceWriteRejected(scope, error);
      showToast(
        error ? `No se fijó el país: ${error.message}` : `País del proyecto: ${state.config.pais}`,
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'No se pudo fijar el país.');
    } finally {
      setFijandoPais(false);
    }
  }

  /** Confirma ante la BD (Base de Datos) que el propietario revisó país/moneda/salario/IVA/jornadas: solo en éxito limpia `economiaRevision` en local; si la BD rechaza, el aviso queda visible con el motivo. */
  async function confirmarEconomia(): Promise<void> {
    setErrorConfirmacion(null);
    setConfirmandoEconomia(true);
    try {
      const proyectoId = localStorage.getItem('cm_proyecto_activo_id');
      if (!proyectoId) {
        setErrorConfirmacion('Abre un proyecto antes de confirmar sus parámetros.');
        return;
      }
      const scope = { modulo: 'manage', proyectoId } as const;
      assertWorkspaceWriteAccess(scope);
      const { error } = await supabase.rpc('cm_confirmar_economia', {
        p_proyecto_id: proyectoId,
      });
      if (error) {
        notifyWorkspaceWriteRejected(scope, error);
        setErrorConfirmacion(
          error.message === 'no_autorizado_o_economia_pendiente'
            ? 'El propietario debe guardar el país y los parámetros económicos del proyecto antes de confirmar.'
            : 'No se pudieron confirmar los parámetros. Vuelve a intentarlo.',
        );
        return;
      }
      patch({ economiaRevision: false });
      showToast('Parámetros económicos confirmados');
    } catch {
      setErrorConfirmacion('No se pudieron confirmar los parámetros. Vuelve a intentarlo.');
    } finally {
      setConfirmandoEconomia(false);
    }
  }

  return (
    <XlWrap>
      <TableHeader title="Perfiles de país" icon="perfiles_de_pais" />
      {state.economiaRevision && (
        <div
          className="cm-economy-review"
          style={{
            border: '1px solid var(--warn)',
            borderRadius: 8,
            padding: 12,
            display: 'grid',
            gap: 8,
          }}
        >
          <span role="status">
            Este proyecto conserva parámetros económicos históricos que deben revisarse. Comprueba
            país, moneda, salario, impuesto y jornadas antes de confirmar el presupuesto.
          </span>
          <button
            type="button"
            className="cm-btn cm-economy-review-action"
            onClick={() => void confirmarEconomia()}
            disabled={confirmandoEconomia}
          >
            {confirmandoEconomia ? 'Confirmando…' : 'Confirmar parámetros revisados'}
          </button>
          {errorConfirmacion && <span role="alert">{errorConfirmacion}</span>}
        </div>
      )}
      <button type="button" onClick={() => void fijarPaisDelProyecto()} disabled={fijandoPais}>
        {fijandoPais ? 'Fijando…' : `Fijar país del proyecto (${state.config.pais})`}
      </button>
      <DimEnLectura>
        <XlScroll>
          <fieldset disabled={!editable} className="cm-fieldset-flush">
            <table>
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">
                    <InfoPopover texto="Código ISO del país (CO, PE…).">Código</InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Nombre del país.">País</InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Moneda oficial para mostrar valores.">Moneda</InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Salario mínimo mensual legal vigente (año de referencia).">
                      SMMLV
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Tasa general del impuesto al valor agregado (IVA/IGV) del país.">
                      IVA %
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Días laborales por mes; divide el salario en jornales.">
                      Días/mes
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Horas laborales por mes; base del costo hora.">
                      Horas/mes
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="Si el salario se define por mes o por hora (jornal).">
                      Unidad salario
                    </InfoPopover>
                  </th>
                  <th scope="col">
                    <InfoPopover texto="País en uso; Usar cambia salario, moneda, IVA y jornadas de todo el módulo (y siembra los FP del país si no los editaste a mano).">
                      Activo
                    </InfoPopover>
                  </th>
                </tr>
              </thead>
              <tbody>
                {vista.map(({ p, i }, d) => {
                  const activo = p.codigo === state.config.pais;
                  return (
                    <tr key={p.codigo} className={activo ? 'cm-row-activo' : undefined}>
                      {/* # consecutivo en la VISTA (alfabética); el índice real (i) es solo
                          para upd() sobre el estado sin ordenar. */}
                      <XlRowNum n={d + 1} />
                      <td>{p.codigo}</td>
                      <td>{p.nombre}</td>
                      <td>{p.moneda}</td>
                      <td>
                        <NumInput
                          value={p.smmlv}
                          format
                          moneda
                          onChange={(v) => upd(i, 'smmlv', v)}
                        />
                      </td>
                      <td>
                        <NumInput
                          value={p.iva_pct}
                          decimals={0}
                          onChange={(v) => upd(i, 'iva_pct', v)}
                        />
                      </td>
                      <td>
                        <NumInput
                          value={p.dias_mes}
                          decimals={0}
                          onChange={(v) => upd(i, 'dias_mes', v)}
                        />
                      </td>
                      <td>
                        <NumInput
                          value={p.horas_mes}
                          decimals={0}
                          onChange={(v) => upd(i, 'horas_mes', v)}
                        />
                      </td>
                      <td className="cm-td-center">
                        <select
                          className="cm-sel cm-sel-center"
                          aria-label="Unidad"
                          value={p.unidad}
                          onChange={(e) => upd(i, 'unidad', e.target.value as 'mes' | 'hora')}
                        >
                          <option value="mes">Mes</option>
                          <option value="hora">Hora</option>
                        </select>
                      </td>
                      <td className="cm-td-center">
                        <button
                          type="button"
                          className={`cm-btn ${activo ? 'cm-btn-primary' : ''}`}
                          onClick={() => usar(p)}
                        >
                          {activo ? 'Activo' : 'Usar'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </fieldset>
        </XlScroll>
      </DimEnLectura>
      <p className="cm-txt2 cm-field-help">
        Vigencia de los valores semilla: {perfilesPaisDefault()[0]?.vigencia ?? '—'} — salarios
        mínimos e IVA se actualizan cada año; edita la fila si tu año fiscal trae nuevos valores.
      </p>
    </XlWrap>
  );
}
