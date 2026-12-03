import { pisoLbl } from '../../../constants';
import type { PlanItem } from '../../../context/PlansContext.tsx';
import {
  filasDePlanos,
  type FilaPlano,
  type PlanFallido,
} from '../../../services/planMetaUnion.ts';
import { escalaDePapel, esArchivoPdf } from '../../../utils/planScale.ts';
import { PlanosTab_S13, PlanosTab_S14, PlanosTab_verBtn } from '../PlansTab.styles.ts';

/**
 * Lista los planos cargados con su piso, calibración y avisos de origen compartido. Los planos
 * cuya descarga falló se pintan EN SU POSICIÓN con REINTENTAR (H-05): jamás desaparecen por
 * una restauración parcial. Ej: 3 planos cargados -> 3 filas con Ver / Calibrar / Eliminar.
 */
export interface ListaCargadosProps {
  planos: PlanItem[];
  selectedPlanId: number | null;
  /** Orígenes (px) que comparten más de una lámina. */
  origenesCompartidos: Set<string>;
  /** Restauración desde la nube: ids en vuelo y metas fallidas (con motivo). */
  planRestore?: { cargando: number[]; fallidos: PlanFallido[] };
  /** Orden canónico de las metas del proyecto: posición estable de cada fila. */
  ordenCanonico?: number[];
  onSelect: (planId: number) => void;
  onCalibrar: (planId: number) => void;
  onEliminar: (planId: number) => void;
  /** Reintenta solo el plano fallido. */
  onReintentar?: (planId: number) => void;
}

/** Panel de planos cargados. Ej: plano sin calibrar -> botón Calibrar visible. */
export function ListaCargados(props: ListaCargadosProps) {
  const {
    planos,
    selectedPlanId,
    origenesCompartidos,
    onSelect,
    onCalibrar,
    onEliminar,
    planRestore,
    ordenCanonico,
    onReintentar,
  } = props;
  const filas: FilaPlano<PlanItem>[] = filasDePlanos(
    planos,
    planRestore?.fallidos ?? [],
    ordenCanonico ?? [],
  );
  const titleReintento = (f: PlanFallido) =>
    f.motivo === 'guardado'
      ? 'El PDF se descargó pero no se pudo guardar en este dispositivo. Reintentar solo este plano.'
      : 'El PDF no se pudo descargar de la nube. Reintentar solo este plano.';
  const labelMotivo = (f: PlanFallido) =>
    f.motivo === 'guardado' ? 'No se pudo guardar' : 'No se pudo descargar';
  return (
    <div
      data-tour="planos-cargados"
      style={{
        flex: '1 1 50%',
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div style={PlanosTab_S13}>
        <img
          src="/iconos_civilflow/carga_planos/cargados.webp"
          alt="Cargados"
          width={24}
          height={24}
          style={{ width: 24, height: 24, verticalAlign: 'middle' }}
          loading="lazy"
        />
        Cargados {filas.length > 0 && `(${filas.length})`}
      </div>
      {filas.length === 0 ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div
            style={{
              padding: '24px 0',
              textAlign: 'center',
              color: 'var(--txt3)',
              fontSize: 12,
            }}
          >
            <div style={{ fontSize: 24, marginBottom: 4 }}>{'\u{1F4CB}'}</div>
            Aún no hay planos cargados
          </div>
        </div>
      ) : (
        <ul style={{ flex: 1, overflowY: 'auto', listStyle: 'none', margin: 0, padding: 0 }}>
          {filas.map((fila) => {
            const fallido = fila.clase === 'fallido' ? fila.meta : null;
            const plan = fila.clase === 'cargado' ? fila.plan : null;
            const id = fallido ? fallido.id : plan!.id;
            const nivel = fallido ? fallido.nivel : (plan?.nivel ?? null);
            const enVuelo = planRestore?.cargando.includes(id) ?? false;
            return (
              <li
                key={id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 10px',
                  borderBottom: '1px solid var(--line)',
                  background: selectedPlanId === id ? 'rgba(27,110,243,.08)' : 'transparent',
                  transition: 'background .1s',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 500,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {fallido ? fallido.name : plan!.name}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      color: 'var(--txt3)',
                      display: 'flex',
                      gap: 5,
                      alignItems: 'center',
                      flexWrap: 'wrap',
                    }}
                  >
                    {nivel !== null && <span>{pisoLbl(nivel)}</span>}
                    {fallido && (
                      <span
                        style={{ color: 'var(--err)', fontSize: 11, fontWeight: 600 }}
                        title={titleReintento(fallido)}
                      >
                        {labelMotivo(fallido)}
                      </span>
                    )}
                    {!fallido &&
                      plan?.origen &&
                      origenesCompartidos.has(`${plan.origen.x_px}|${plan.origen.y_px}`) && (
                        <span
                          style={{ color: '#F5A623', fontSize: 11, fontWeight: 600 }}
                          title="Esta lámina comparte el origen px con otra: si las hojas no están exactamente alineadas, re-marque el origen (REDEFINIR ORIGEN) en el mismo punto físico del AutoCAD para que copias e isometría queden verticales entre pisos."
                        >
                          ⚠ Origen compartido
                        </span>
                      )}
                    {!fallido && plan?.scale ? (
                      <>
                        <span style={{ color: 'var(--line)' }}>|</span>
                        {plan.definedScale ? (
                          <span>Diseño 1:{Math.round(plan.definedScale * 100)}</span>
                        ) : null}
                        {plan.definedScale ? <span style={{ color: 'var(--line)' }}>|</span> : null}
                        <span style={{ color: 'var(--txt2)' }}>
                          Calibrada 1:
                          {Math.round(
                            plan.origen
                              ? escalaDePapel(plan.scale, esArchivoPdf(plan.file))
                              : plan.scale,
                          )}
                        </span>
                      </>
                    ) : null}
                    {enVuelo && (
                      <span style={{ color: 'var(--txt3)', fontSize: 11 }}>Cargando…</span>
                    )}
                    {fallido && onReintentar && (
                      <button
                        type="button"
                        disabled={enVuelo}
                        onClick={() => onReintentar(id)}
                        style={{
                          ...PlanosTab_verBtn,
                          flexShrink: 0,
                          color: 'var(--err)',
                          opacity: enVuelo ? 0.5 : 1,
                          cursor: enVuelo ? 'default' : 'pointer',
                        }}
                        title={titleReintento(fallido)}
                      >
                        REINTENTAR
                      </button>
                    )}
                  </div>
                </div>
                {!fallido && (
                  <>
                    <button
                      type="button"
                      onClick={() => onCalibrar(id)}
                      style={{
                        ...PlanosTab_verBtn,
                        whiteSpace: 'pre-line',
                        lineHeight: 1.15,
                        textAlign: 'center',
                        flexShrink: 0,
                      }}
                      title="Re-definir el origen de esta lámina (el plano ya está calibrado)"
                    >
                      {'REDEFINIR\nORIGEN'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelect(id)}
                      style={{
                        ...PlanosTab_verBtn,
                        background:
                          selectedPlanId === id ? 'rgba(0, 220, 229, 0.12)' : 'var(--bg3)',
                        color: selectedPlanId === id ? '#00dce5' : 'var(--txt2)',
                        flexShrink: 0,
                      }}
                      title="Vista previa"
                    >
                      VER
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => onEliminar(id)}
                  style={PlanosTab_S14}
                  title="Eliminar"
                >
                  ELIMINAR
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
