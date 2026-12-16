import React from 'react';
import { Link } from 'react-router';
import { rutaCatalogo } from '../../../lib/workspaceRoutes.ts';
import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';
import EditButton from './shared/EditButton.tsx';
import { fmt } from '../utils/formatUtils.ts';

/** Cota (profundidad de instalación) de una red, ya resuelta para pintar y confirmar. */
export interface CotaPorRed {
  id: string;
  lbl: string;
  matSel: string;
  prof: number;
  valor: number;
  fixed?: boolean;
  mat?: string;
  opts?: string[];
}

/** Permite revisar las cotas antes de aplicarlas al cálculo. Ej: escribir un valor incompleto no debe sustituir la
 * altura ya confirmada. */
export function DesignLevelFields({
  cotas,
  redes,
  isEditing,
  totalRedesActivas,
  conflictos,
  cotasInvalidas,
  duplicadas,
  profTexts,
  onConfirmarCotas,
  onProfText,
  onMaterialDraft,
}: {
  cotas: CotaPorRed[];
  redes: Set<string>;
  isEditing: boolean;
  totalRedesActivas: number;
  conflictos: Array<[number, string[]]>;
  cotasInvalidas: boolean;
  duplicadas: Map<number, string[]>;
  profTexts: Record<string, string>;
  onConfirmarCotas: () => void;
  onProfText: (id: string, raw: string) => void;
  onMaterialDraft: (id: string, material: string) => void;
}) {
  return (
    <section className="card dp-col-cut" data-tour="datos-materiales">
      <div className="dp-head-pad card-h">
        <h3 className="dp-fs13-flex card-t">
          <img
            src="/iconos_civilflow/parametros_de_diseno/materiales_por_red.webp"
            alt="Materiales por red"
            width={20}
            height={20}
            className="dp-icon-20"
            loading="lazy"
          />
          Materiales por red
        </h3>
        <div className="dp-row-auto">
          <span className="dp-fs12 card-s">{totalRedesActivas} redes activas</span>
          <EditButton edit={isEditing} setEdit={onConfirmarCotas} />
        </div>
      </div>
      {(conflictos.length > 0 || cotasInvalidas) && (
        <p id="cf-depth-error" role="alert" className="cf-form-error cf-depth-error">
          {cotasInvalidas ? 'Ingresa una cota válida en cada red. ' : ''}
          {conflictos
            .map(([cota, nombres]) => `${nombres.join(' y ')} coinciden en ${fmt(cota, 2)} m.`)
            .join(' ')}
        </p>
      )}
      <div className="dp-scroll-xy">
        <table className="dp-fs12 tbl">
          <caption className="sr-only">Materiales y profundidad de instalación por red</caption>
          <thead>
            <tr>
              <th scope="col" className="dp-sel-28">
                <InfoPopover texto="Consecutivo de la red.">#</InfoPopover>
              </th>
              <th scope="col" className="dp-pad-8">
                <InfoPopover texto="Red a la que aplica la configuración.">Red</InfoPopover>
              </th>
              <th scope="col" className="dp-w-90">
                <InfoPopover texto="Material de tubería por defecto de la red.">
                  Tubería
                </InfoPopover>
              </th>
              <th scope="col" className="c dp-w-130">
                <InfoPopover texto="Profundidad de instalación respecto al nivel de piso terminado (m).">
                  Profundidad de instalación
                  <br />
                  con respecto a NPT (m)
                </InfoPopover>
              </th>
            </tr>
          </thead>
          <tbody>
            {cotas.map((r, ix) => {
              const isLast = ix === cotas.length - 1;
              return (
                <tr
                  key={r.id}
                  className={
                    ix % 2 === 0
                      ? 'dp-row-alt' + (isLast ? ' dp-row-last' : '')
                      : 'dp-row-alt2' + (isLast ? ' dp-row-last' : '')
                  }
                >
                  <td className="dp-cm-center">{ix + 1}</td>
                  <td className="dp-pad-3x">
                    <span className="dp-fs12-medium">{r.lbl}</span>
                  </td>
                  <td className="dp-pad-3x">
                    {r.fixed ? (
                      <span className="dp-mat-fixed">
                        {r.id !== 'san'
                          ? r.mat
                          : redes.has('vent')
                            ? redes.has('san')
                              ? 'PVC-S / PVC-V'
                              : 'PVC-V'
                            : r.mat}
                      </span>
                    ) : (
                      <select
                        aria-label={`Material de ${r.lbl}`}
                        disabled={!isEditing}
                        className="dp-ghost dp-fade"
                        value={r.matSel}
                        onChange={(e) => {
                          const material = e.target.value;
                          onMaterialDraft(r.id, material);
                        }}
                      >
                        <option value="" disabled>
                          Selecciona un material
                        </option>
                        {r.opts?.map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="dp-sel-center">
                    <input
                      type="text"
                      disabled={!isEditing}
                      inputMode="decimal"
                      className="ni dp-w65 dp-fade"
                      aria-label={`Profundidad de ${r.lbl}`}
                      aria-invalid={
                        !Number.isFinite(r.valor) ||
                        (duplicadas.get(Number(r.valor.toFixed(2)))?.length ?? 0) > 1
                      }
                      aria-describedby={
                        !Number.isFinite(r.valor) ||
                        (duplicadas.get(Number(r.valor.toFixed(2)))?.length ?? 0) > 1
                          ? 'cf-depth-error'
                          : undefined
                      }
                      data-editing={isEditing ? 'true' : 'false'}
                      value={profTexts[r.id] !== undefined ? profTexts[r.id] : r.prof.toFixed(2)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        onProfText(r.id, raw);
                      }}
                      onFocus={(e) => {
                        e.target.select();
                      }}
                      onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Link to={rutaCatalogo()} className="dp-cta">
        <img
          src="/iconos_civilflow/parametros_de_diseno/catalogo_maestro.webp"
          alt=""
          width={18}
          height={18}
          className="dp-icon-18"
          loading="lazy"
        />
        Catálogo maestro
      </Link>
    </section>
  );
}
