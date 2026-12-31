/** Configuración de memorias del Informe: una tarjeta plegable por red con sus tablas
 *  seleccionables una a una; RCI añade sus capítulos agrupados. Contadores, tri-estado y
 *  expandir/contraer. Ej: Sanitaria 3/5 → solo salen esas tres tablas en memoria y vista previa. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { REDES } from '../../constants/uiConfig';
import { agruparTablasEp } from './reportSelection.ts';
import type { CapituloRci } from '../../utils/rci/rciReportChapters.ts';
import type { RciInf } from '../../lib/rci/types.ts';
import { InfoPopover } from '../../../../components/shared/InfoPopover.tsx';

/** Grupos del expediente RCI (orden del HTML): cada capítulo aparece una sola vez. */
const GRUPOS: { titulo: string; ids: string[] }[] = [
  { titulo: 'Generalidades', ids: ['norm', 'crit'] },
  { titulo: 'Diseño hidráulico', ids: ['hid', 'mont', 'perf'] },
  { titulo: 'Equipos', ids: ['bomba'] },
  { titulo: 'Diseño complementario', ids: ['sis', 'ver'] },
  { titulo: 'Anexos técnicos', ids: ['cant', 'fich', 'prue'] },
  { titulo: 'Documentación', ids: ['firma'] },
];

const LABEL: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  fontSize: 12.5,
  cursor: 'pointer',
  userSelect: 'none',
  minWidth: 0,
};
const BTN: React.CSSProperties = {
  fontSize: 11.5,
  padding: '2px 8px',
  cursor: 'pointer',
  border: '1px solid var(--line)',
  borderRadius: 5,
  background: 'var(--bg2)',
  color: 'var(--txt2)',
};

/** Casilla tri-estado (indeterminada si hay selección parcial). */
function Check({
  id,
  checked,
  indeterminada,
  onChange,
  ariaLabel,
}: {
  id?: string;
  checked: boolean;
  indeterminada?: boolean;
  onChange: (v: boolean) => void;
  ariaLabel?: string;
}) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminada;
  }, [indeterminada]);
  return (
    <input
      ref={ref}
      id={id}
      type="checkbox"
      checked={checked}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.checked)}
      style={{ accentColor: 'var(--acc)' }}
    />
  );
}

/** Chip seleccionable (casilla pequeña + píldora) para categorías y tablas de la memoria. */
function Chip({
  checked,
  onChange,
  label,
  title,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  title?: string;
}) {
  return (
    <label
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        maxWidth: '100%',
        padding: '2px 9px',
        borderRadius: 999,
        border: '1px solid var(--line)',
        background: checked ? 'var(--bg)' : 'transparent',
        color: checked ? 'var(--txt)' : 'var(--txt3)',
        fontSize: 12,
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ accentColor: 'var(--acc)', width: 12, height: 12, flexShrink: 0 }}
      />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {title ? <InfoPopover texto={title}>{label}</InfoPopover> : label}
      </span>
    </label>
  );
}

/** Bloque de categoría de «Configuración de memorias» (título en mayúsculas + conteo +
 *  chips). Misma retícula y espaciado para los grupos de RCI y de EPC.
 *  Ej: <GrupoChips titulo="Generalidades" n={2} total={2}>…</GrupoChips>. */
function GrupoChips({
  titulo,
  n,
  total,
  children,
}: {
  titulo: string;
  n: number;
  total: number;
  children: ReactNode;
}) {
  return (
    <div>
      <div
        style={{
          fontSize: 10.5,
          fontWeight: 700,
          color: 'var(--txt3)',
          textTransform: 'uppercase',
          letterSpacing: 0.3,
          marginBottom: 3,
        }}
      >
        {titulo} ({n}/{total})
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{children}</div>
    </div>
  );
}

export function MemoriaConfig({
  rciCapitulos,
  onGuardarRci,
  redes,
  redesTablas,
  excluidasRedes,
  excluidasTablas,
  onToggleRed,
  onToggleTabla,
  onTodo,
}: {
  rciCapitulos: CapituloRci[];
  onGuardarRci?: (patch: Partial<RciInf>) => Promise<boolean>;
  /** Redes activas del proyecto (sin equipos). */
  redes: string[];
  /** Tablas de memoria por red (RCI aparte, por capítulos). */
  redesTablas: { red: string; tablas: { id: string; titulo: string }[] }[];
  excluidasRedes: ReadonlySet<string>;
  excluidasTablas: ReadonlySet<string>;
  onToggleRed: (net: string, incluir: boolean) => void;
  onToggleTabla: (id: string, incluir: boolean) => void;
  onTodo: (incluir: boolean) => void;
}) {
  const [msg, setMsg] = useState<string | null>(null);
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});
  const porId = new Map(rciCapitulos.map((c) => [c.id, c]));
  const todasTablas = redesTablas.flatMap((r) => r.tablas.map((t) => t.id));
  const incluidasRci = rciCapitulos.filter((c) => c.incluido).length;
  const incluidasTablas = todasTablas.filter((id) => !excluidasTablas.has(id)).length;
  const total = rciCapitulos.length + todasTablas.length;
  const marcadas = incluidasRci + incluidasTablas;
  const guardarRci = async (rci: Record<string, boolean>, okTxt: string): Promise<void> => {
    if (!onGuardarRci) return;
    const ok = await onGuardarRci({ secs: { rci } });
    setMsg(ok ? okTxt : 'No se pudo guardar (sin sesión, solo lectura o sin diseño RCI guardado).');
  };
  const toggleCap = (id: string, val: boolean): void => {
    const rci: Record<string, boolean> = {};
    for (const c of rciCapitulos) rci[c.id] = c.id === id ? val : c.incluido;
    void guardarRci(rci, 'Selección de capítulos guardada.');
  };
  /** Todos los capítulos RCI a `val`: «Seleccionar todo» también los incluye o excluye. */
  const todoRci = (val: boolean): Record<string, boolean> =>
    Object.fromEntries(rciCapitulos.map((c) => [c.id, val]));
  const nombreRed = (net: string): string => REDES.find((r) => r.id === net)?.lbl || net;
  /** Icono de la red tal como en «Redes activas», también para subredes (Canal recolectora,
   *  Ventilación, Rejillas) y equipos (Equipo presión, Bomba aguas residuales). */
  const iconoRed = (net: string): string | null => REDES.find((r) => r.id === net)?.icoImg ?? null;
  /** Icono opcional dentro de un encabezado de red. */
  const IconoRed = ({ net }: { net: string }) => {
    const src = iconoRed(net);
    return src ? (
      <img
        src={src}
        alt=""
        width={16}
        height={16}
        style={{ width: 16, height: 16, objectFit: 'contain', flexShrink: 0 }}
        loading="lazy"
      />
    ) : null;
  };
  const abierto = (k: string, def = true): boolean => abiertos[k] ?? def;
  const setAbierto = (k: string, v: boolean): void => setAbiertos((a) => ({ ...a, [k]: v }));

  return (
    <section className="card">
      <div className="card-h">
        <h2 className="card-t">
          <img
            src="/iconos_civilflow/memorias_finales.webp"
            alt=""
            width={20}
            height={20}
            style={{ width: 20, height: 20, verticalAlign: 'middle', marginRight: 4 }}
            loading="lazy"
          />
          Configuración de memorias
        </h2>
        <span
          style={{
            marginLeft: 'auto',
            fontSize: 11,
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: 999,
            border: '1px solid var(--line)',
            color: 'var(--txt2)',
          }}
        >
          {marcadas}/{total}
        </span>
      </div>
      <div className="card-b" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={LABEL} htmlFor="mem-todas">
            <Check
              id="mem-todas"
              checked={marcadas === total && total > 0}
              indeterminada={marcadas > 0 && marcadas < total}
              onChange={(v) => {
                onTodo(v);
                if (rciCapitulos.length) {
                  void guardarRci(todoRci(v), v ? 'Selección completa.' : 'Nada seleccionado.');
                }
              }}
              ariaLabel="Seleccionar todo"
            />
            Seleccionar todo
          </label>
          <button type="button" onClick={() => setAbiertos({})} style={BTN}>
            Expandir todo
          </button>
          <button
            type="button"
            onClick={() =>
              setAbiertos(
                Object.fromEntries([
                  ...redes.map((n) => [n, false] as const),
                  ...GRUPOS.map((g) => [`rci:${g.titulo}`, false] as const),
                ]),
              )
            }
            style={BTN}
          >
            Contraer todo
          </button>
        </div>

        {redes.map((net) => {
          const tablas = redesTablas.find((r) => r.red === net)?.tablas ?? [];
          const nInc = tablas.filter((t) => !excluidasTablas.has(t.id)).length;
          const esRci = net === 'rci' && rciCapitulos.length > 0;
          const esEp = net === 'ep' && tablas.length > 0;
          const incluida = tablas.length ? nInc === tablas.length : !excluidasRedes.has(net);
          const parcial = tablas.length > 0 && nInc > 0 && nInc < tablas.length;
          return (
            <div key={net} style={{ border: '1px solid var(--line)', borderRadius: 6 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '5px 10px',
                  borderBottom: abierto(`${net}`) ? '1px solid var(--line)' : undefined,
                }}
              >
                <Check
                  checked={incluida}
                  indeterminada={parcial}
                  onChange={(v) => onToggleRed(net, v)}
                  ariaLabel={`Incluir ${nombreRed(net)} en la memoria`}
                />
                <button
                  type="button"
                  onClick={() => setAbierto(`${net}`, !abierto(`${net}`))}
                  aria-expanded={abierto(`${net}`)}
                  style={{
                    flex: 1,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    border: 0,
                    background: 'none',
                    color: 'var(--txt)',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 700,
                    textAlign: 'left',
                    padding: 0,
                  }}
                >
                  <span aria-hidden="true" style={{ color: 'var(--txt3)' }}>
                    {abierto(`${net}`) ? '▾' : '▸'}
                  </span>
                  <IconoRed net={net} />
                  {nombreRed(net)}
                </button>
                <span style={{ fontSize: 11, color: 'var(--txt3)' }}>
                  {esRci
                    ? `${incluidasRci}/${rciCapitulos.length} capítulos`
                    : tablas.length
                      ? `${nInc}/${tablas.length} tablas`
                      : 'sin tablas calculadas'}
                </span>
              </div>
              {abierto(`${net}`) ? (
                <div style={{ padding: '6px 10px 8px 26px' }}>
                  {esRci ? (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: 8,
                      }}
                    >
                      {GRUPOS.map((g) => {
                        const caps = g.ids
                          .map((id) => porId.get(id))
                          .filter((c): c is CapituloRci => !!c);
                        if (!caps.length) return null;
                        const n = caps.filter((c) => c.incluido).length;
                        return (
                          <GrupoChips key={g.titulo} titulo={g.titulo} n={n} total={caps.length}>
                            {caps.map((c) => (
                              <Chip
                                key={c.id}
                                checked={c.incluido}
                                onChange={(v) => toggleCap(c.id, v)}
                                label={c.titulo}
                                title={`Incluir capítulo ${c.titulo}`}
                              />
                            ))}
                          </GrupoChips>
                        );
                      })}
                    </div>
                  ) : null}
                  {esEp ? (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: 8,
                      }}
                    >
                      {agruparTablasEp(tablas).map((g) => {
                        const n = g.tablas.filter((t) => !excluidasTablas.has(t.id)).length;
                        return (
                          <GrupoChips
                            key={g.titulo}
                            titulo={g.titulo}
                            n={n}
                            total={g.tablas.length}
                          >
                            {g.tablas.map((t) => (
                              <Chip
                                key={t.id}
                                checked={!excluidasTablas.has(t.id)}
                                onChange={(v) => onToggleTabla(t.id, v)}
                                label={t.titulo}
                                title={`Incluir tabla ${t.titulo}`}
                              />
                            ))}
                          </GrupoChips>
                        );
                      })}
                    </div>
                  ) : null}
                  {!esRci && !esEp ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {tablas.map((t) => (
                        <Chip
                          key={t.id}
                          checked={!excluidasTablas.has(t.id)}
                          onChange={(v) => onToggleTabla(t.id, v)}
                          label={t.titulo}
                          title={`Incluir tabla ${t.titulo}`}
                        />
                      ))}
                    </div>
                  ) : null}
                  {!esRci && !esEp && !tablas.length ? (
                    <span style={{ fontSize: 12, color: 'var(--txt3)' }}>
                      Esta red no aporta tablas a la memoria.
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
        {msg ? (
          <p role="status" style={{ margin: 0, fontSize: 12, color: 'var(--txt2)' }}>
            {msg}
          </p>
        ) : null}
      </div>
    </section>
  );
}
