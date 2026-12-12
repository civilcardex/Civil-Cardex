import { cloneElement, isValidElement, useId } from 'react';
import { useCivilManager } from '../context.tsx';
import { DimEnLectura, TableHeader, useEditable } from '../shared/EditLock.tsx';
import { NumInput } from '../shared/NumInput.tsx';
import type { CivilManagerConfig } from '../types.ts';

/** Etiqueta + control + ayuda de un parámetro, con su `id` enlazado al control para accesibilidad. */
function Field({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const control = isValidElement(children)
    ? cloneElement(children as React.ReactElement<{ id?: string }>, { id })
    : children;
  return (
    <div className="cm-field-col">
      <label htmlFor={id} className="cm-field-label">
        {label}
      </label>
      {control}
      {help && <span className="cm-field-help">{help}</span>}
    </div>
  );
}

/** Panel 'Parámetros APU' (Análisis de Precios Unitarios): salario base, % de AIU (Administración, Imprevistos, Utilidad), herramienta menor y días/horas del mes — los números que gobiernan todos los cálculos. */
export function ParametrosApuPanel() {
  const { state, patch } = useCivilManager();
  const editable = useEditable();
  const { config } = state;
  const c = config.comentarios_apu;

  function upd<K extends keyof CivilManagerConfig>(k: K, v: CivilManagerConfig[K]) {
    patch({ config: { ...config, [k]: v } });
  }

  return (
    <div>
      <TableHeader title="Parámetros APU" icon="parametros_apu" />
      <DimEnLectura>
        <fieldset className="cm-xl-wrap cm-fieldset-grid" disabled={!editable}>
          <Field label="Salario base" help={c.tipo_salario}>
            <NumInput
              value={config.salario_base}
              format
              moneda
              onChange={(v) => upd('salario_base', v)}
            />
          </Field>
          <Field
            label="IVA %"
            help="Tasa del impuesto al valor agregado del país activo — se aplica solo sobre la utilidad (estilo colombiano de contratos AIU)."
          >
            <NumInput value={config.iva_pct} decimals={0} onChange={(v) => upd('iva_pct', v)} />
          </Field>
          <Field label="Días/mes">
            <NumInput value={config.dias_mes} decimals={0} onChange={(v) => upd('dias_mes', v)} />
          </Field>
          <Field label="Horas/mes">
            <NumInput value={config.horas_mes} decimals={0} onChange={(v) => upd('horas_mes', v)} />
          </Field>
          <Field label="Herramienta menor %" help={c.herramienta_menor}>
            <NumInput value={config.herr_pct} decimals={2} onChange={(v) => upd('herr_pct', v)} />
          </Field>
          <Field label="Administración %" help={c.administracion}>
            <NumInput
              value={config.pct_administracion}
              decimals={2}
              onChange={(v) => upd('pct_administracion', v)}
            />
          </Field>
          <Field label="Imprevistos %" help={c.imprevistos}>
            <NumInput
              value={config.pct_imprevistos}
              decimals={2}
              onChange={(v) => upd('pct_imprevistos', v)}
            />
          </Field>
          <Field label="Utilidad %" help={c.utilidad}>
            <NumInput
              value={config.pct_utilidad}
              decimals={2}
              onChange={(v) => upd('pct_utilidad', v)}
            />
          </Field>
          <Field
            label="Usar F.P. en cada APU"
            help={config.usar_fp_en_apu ? undefined : c.costo_personal_fp}
          >
            <select
              className="cm-sel"
              value={config.usar_fp_en_apu ? 'si' : 'no'}
              onChange={(e) => upd('usar_fp_en_apu', e.target.value === 'si')}
            >
              <option value="no">No — incrustado en costo personal</option>
              <option value="si">Sí — se calcula al final</option>
            </select>
          </Field>
          <Field label="Aplicar AIU por APU" help={c.usar_en_cada_apu}>
            <select
              className="cm-sel"
              value={config.usar_en_cada_apu ? 'si' : 'no'}
              onChange={(e) => upd('usar_en_cada_apu', e.target.value === 'si')}
            >
              <option value="si">En cada APU</option>
              <option value="no">Al final del presupuesto</option>
            </select>
          </Field>
          <Field label="Valor resumido" help={c.vr_resumido}>
            <select
              className="cm-sel"
              value={config.vr_resumido ? 'si' : 'no'}
              onChange={(e) => upd('vr_resumido', e.target.value === 'si')}
            >
              <option value="no">Discriminar AIU</option>
              <option value="si">No discriminar</option>
            </select>
          </Field>
        </fieldset>
      </DimEnLectura>
    </div>
  );
}
