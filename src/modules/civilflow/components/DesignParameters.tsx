/** Página de parámetros de diseño por red (Base de Datos del área de trabajo): presiones de
 *  servicio, presiones de prueba y catálogos que alimentan las tablas de cada red.
 *  Ej: subir la presión mínima de rci (Red Contra Incendio) endurece el chequeo de todos sus tramos. */
import { useState } from 'react';
import { InfoPopover } from '../../../components/shared/InfoPopover.tsx';
import { useProject } from '../context/ProjectContext.tsx';
import { useApparatus, type ApsItem } from '../context/ApparatusContext.tsx';
import { NORM_COL, REDES_MAT, CAT_APS, APARATOS_DEF } from '../constants';
import { materialInicialRed } from '../constants/defaults.ts';
import { GasCatalogCard } from './designParameters/GasCatalogCard.tsx';
import { DesignLevelFields } from './DesignLevelFields.tsx';
import { fmt } from '../utils/formatUtils.ts';
import { resolverUcBase } from '../utils/componentHelpers.tsx';
import { LazyDecimalInput } from './shared/LazyDecimalInput.tsx';
import EditButton from './shared/EditButton.tsx';
import { getActiveProyectoId } from '../services/storageService.ts';
import { saveMaterialDeRed } from '../services/projectDataService.ts';

interface NumericInputProps {
  value: number;
  onCommit: (v: number) => void;
  decimals?: number;
  width?: number;
  disabled?: boolean;
  color?: string;
  inputStyle?: Record<string, unknown>;
  onFocus?: (e: React.FocusEvent<HTMLInputElement>) => void;
  ariaLabel?: string;
}

function NumericInput({
  value,
  onCommit,
  decimals = 2,
  width = 52,
  disabled,
  color,
  inputStyle,
  onFocus,
  ariaLabel,
}: NumericInputProps) {
  if (disabled) {
    return (
      <span className="dp-disabled" style={{ width }}>
        {fmt(value || 0, decimals)}
      </span>
    );
  }

  return (
    <LazyDecimalInput
      value={fmt(value, decimals)}
      onCommit={(raw) => {
        /* Plan aparatos 2026-11-30: texto inválido se RECHAZA sin commit (la celda vuelve
         * a su valor anterior) — no se convierte en 0 (un 0 es un dato válido y distinto). */
        const n = parseFloat(raw);
        if (Number.isFinite(n) && n >= 0) onCommit(n);
      }}
      ariaLabel={ariaLabel || (decimals === 0 ? 'Valor entero' : 'Valor numérico')}
      className="ni"
      style={{
        width,
        padding: '2px 4px',
        fontSize: 12,
        textAlign: 'center',
        color: color || 'var(--txt)',
        ...((inputStyle as React.CSSProperties) || {}),
      }}
      onFocus={onFocus}
      selectOnFocus
      commitOnEnter
    />
  );
}

export default function BaseDatos({ redes }: { redes: Set<string> }) {
  const { proy, setP, pisos, profs, setProfs } = useProject();
  const { aps, setAps } = useApparatus();
  const [profTexts, setProfTexts] = useState<Record<string, string>>({});
  const [materialDraft, setMaterialDraft] = useState<Record<string, string>>({});

  const activeRedes = REDES_MAT.filter(
    (r) => redes.has(r.id) || (r.id === 'san' && redes.has('vent')),
  );
  const merged = activeRedes.map((r) => ({
    ...r,
    // Ventilación comparte material/profundidad con sanitaria (decisión usuario): una fila
    // «Sanitaria/Ventilación» — el set de material abajo escribe ambas claves.
    lbl: r.id === 'san' ? 'Sanitaria/Ventilación' : r.lbl,
    matSel:
      materialDraft[r.id] ??
      materialInicialRed(r.id, String(proy[`mat_${r.id}` as keyof typeof proy] ?? '')),
    prof: profs.find((p) => p.id === r.id)?.prof ?? r.prof,
  }));

  const cotas = merged.map((r) => {
    const raw = profTexts[r.id]?.trim().replace(',', '.') ?? String(r.prof);
    return { ...r, valor: /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) ? Number(raw) : NaN };
  });
  const duplicadas = new Map<number, string[]>();
  for (const c of cotas) {
    if (!Number.isFinite(c.valor)) continue;
    const cota = Number(c.valor.toFixed(2));
    duplicadas.set(cota, [...(duplicadas.get(cota) ?? []), c.lbl]);
  }
  const conflictos = [...duplicadas].filter(([, nombres]) => nombres.length > 1);
  const cotasInvalidas = cotas.some((c) => !Number.isFinite(c.valor));
  const confirmarCotas = () => {
    if (!isEditingMateriales) {
      setIsEditingMateriales(true);
      return;
    }
    if (cotasInvalidas || conflictos.length) return;
    const proyectoId = getActiveProyectoId();
    for (const [red, material] of Object.entries(materialDraft)) {
      setP(`mat_${red}`, material);
      if (proyectoId && pisos.length === 0) void saveMaterialDeRed(proyectoId, red, material);
    }
    if (Object.keys(profTexts).length) {
      setProfs((prev) => {
        const next = new Map(prev.map((p) => [p.id, p]));
        for (const c of cotas) {
          if (profTexts[c.id] === undefined) continue;
          next.set(c.id, {
            red: c.lbl,
            col: (NORM_COL as Record<string, string>)[c.id] || 'var(--txt2)',
            norma: '',
            nota: '',
            ...next.get(c.id),
            id: c.id,
            prof: Number(c.valor.toFixed(2)),
          });
        }
        return [...next.values()];
      });
    }
    setProfTexts({});
    setMaterialDraft({});
    setIsEditingMateriales(false);
  };

  const udDefMap = new Map(APARATOS_DEF.map((d) => [d.id, d.ud]));
  const ACC_IDS = new Set(['codo90rm', 'yeeSimple', 'yeeDoble']);
  // Mismo catálogo resuelto que usan el cálculo y las memorias (base de fábrica + overrides del
  // proyecto): lo que se muestra aquí es exactamente lo que se calcula.
  const ucBaseMap = new Map(
    resolverUcBase(
      CAT_APS.map((c) => c.id),
      aps,
    ).map((a) => [a.id, a]),
  );
  const apsMerged = CAT_APS.map((c) => {
    const cur = aps.find((a) => a.id === c.id);
    const isAcc = ACC_IDS.has(c.id);
    const defUd = udDefMap.get(c.id) ?? 0;
    const baseAf = ucBaseMap.get(c.id)?.uc_af ?? c.af;
    const baseAc = ucBaseMap.get(c.id)?.uc_ac ?? c.ac;
    return {
      ...c,
      // cur existe → su valor real (aunque sea 0); si no, el base. `||` aquí escondería un
      // 0 editado y mostraría el valor de catálogo, pareciendo que "no se guardó".
      ucaf: isAcc ? 0 : baseAf,
      ucac: isAcc ? 0 : baseAc,
      // Sin cur, mostrar el UD del catálogo base (def.ud) — el cálculo usa ese valor, así que
      // el display debe coincidir; mostrar 0 aquí decía "el inodoro no tiene UD" cuando el
      // cálculo sí las contaba.
      ud: cur ? cur.ud : defUd,
      // Bloqueo por catálogo de fábrica, no por el valor editado: un 0 del usuario debe poder
      // volver a editarse (antes se quedaría bloqueado por su propio 0).
      _blkAf: isAcc || (c.af || 0) === 0,
      _blkAc: isAcc || (c.ac || 0) === 0,
      _blkUd: cur ? cur._blkUd : defUd === 0,
    };
  });
  const apsMap = Object.fromEntries(apsMerged.map((a) => [a.id, a]));

  const setApsVal = (id: string, key: string, v: number) => {
    setAps((prev) => {
      const ix = prev.findIndex((a) => a.id === id);
      if (ix < 0) {
        const def = apsMap[id];
        const defUd = udDefMap.get(id) ?? 0;
        return [
          ...prev,
          {
            id,
            s: def.s,
            n: def.n,
            g: 'h',
            ucaf: def.ucaf,
            ucac: def.ucac,
            // El item nuevo hereda el UD del catálogo base — antes se creaba con ud:0 y el
            // snapshot (borra-e-inserta) persistía el catálogo entero con UDs borradas (bug
            // "RS3 no propaga UCs": inodoro valía 0). El valor editado de `key` aplica después.
            ud: defUd,
            pmin: 0,
            pmax: 0,
            qg: 0,
            ctrl: def.ctrl,
            // _blkUd es obligatorio para el insert (blk_ud NOT NULL en aparatos_usuario):
            // sin él, saveAparatosUsuario falla con constraint violation y la BD queda vacía.
            _blkUd: defUd === 0,
            [key]: v,
          } as unknown as ApsItem,
        ];
      }
      return prev.map((a) => (a.id === id ? { ...a, [key]: v } : a));
    });
  };

  const [isEditingMateriales, setIsEditingMateriales] = useState(false);
  const [isEditingAparatos, setIsEditingAparatos] = useState(false);

  return (
    <div className="dp-col-10 fu bd-section" data-tour="cf-tab-datos">
      <div className="dp-grid-3">
        <DesignLevelFields
          cotas={cotas}
          redes={redes}
          isEditing={isEditingMateriales}
          totalRedesActivas={activeRedes.length}
          conflictos={conflictos}
          cotasInvalidas={cotasInvalidas}
          duplicadas={duplicadas}
          profTexts={profTexts}
          onConfirmarCotas={confirmarCotas}
          onProfText={(id, raw) => setProfTexts((prev) => ({ ...prev, [id]: raw }))}
          onMaterialDraft={(id, material) =>
            setMaterialDraft((prev) => ({ ...prev, [id]: material }))
          }
        />

        <section className="card dp-col-cut0" data-tour="datos-aparatos">
          <div className="dp-head-pad card-h">
            <h3 className="dp-fs13-flex card-t">
              <img
                src="/iconos_civilflow/parametros_de_diseno/catalogo_aparatos_sanitarios.webp"
                alt="Catálogo de aparatos sanitarios"
                width={20}
                height={20}
                className="dp-icon-20"
                loading="lazy"
              />
              Catálogo de aparatos sanitarios
            </h3>
            <div className="dp-row-auto">
              <EditButton edit={isEditingAparatos} setEdit={setIsEditingAparatos} />
            </div>
          </div>
          <div className="dp-scroll-xy">
            <table className="dp-fs12 tbl">
              <thead>
                <tr>
                  <th scope="col" className="dp-pad-8">
                    <InfoPopover texto="Aparato sanitario del proyecto.">Aparato</InfoPopover>
                  </th>
                  <th scope="col" className="dp-w-60">
                    <InfoPopover texto="Sigla con la que se identifica el aparato.">
                      Sigla
                    </InfoPopover>
                  </th>
                  <th scope="col" className="dp-w-80">
                    <InfoPopover texto="Tipo de control del aparato (llave, fluxómetro).">
                      Tipo de Control
                    </InfoPopover>
                  </th>
                  <th scope="col" className="c dp-input-blue">
                    <InfoPopover texto="Unidades de consumo en agua fría.">UC AF</InfoPopover>
                  </th>
                  <th scope="col" className="c dp-input-red">
                    <InfoPopover texto="Unidades de consumo en agua caliente.">UC AC</InfoPopover>
                  </th>
                  <th scope="col" className="c dp-input-amber">
                    <InfoPopover texto="Unidades de descarga en la red sanitaria.">
                      UD RS
                    </InfoPopover>
                  </th>
                </tr>
              </thead>
              <tbody>
                {apsMerged.map((a, ix) => {
                  const isLavavajillas = a.id === 'lavav';
                  return (
                    <tr
                      key={a.id}
                      className={
                        ix % 2 === 0
                          ? 'dp-row-alt' + (isLavavajillas ? ' dp-row-last' : '')
                          : 'dp-row-alt2' + (isLavavajillas ? ' dp-row-last' : '')
                      }
                    >
                      <td className="dp-pad-3x-500">{a.n}</td>
                      <td className="dp-pad-6">
                        <span className="dp-mono-pad0">{a.s.toUpperCase()}</span>
                      </td>
                      <td className="dp-fs12-dim">{a.ctrl}</td>
                      <td className="dp-sel-center">
                        <NumericInput
                          value={a.ucaf}
                          color="var(--acc2)"
                          decimals={1}
                          disabled={!isEditingAparatos || a._blkAf}
                          ariaLabel={`UC AF ${a.n}`}
                          onCommit={(v) => setApsVal(a.id, 'ucaf', v)}
                        />
                      </td>
                      <td className="dp-sel-center">
                        <NumericInput
                          value={a.ucac}
                          color="#F04545"
                          decimals={1}
                          disabled={!isEditingAparatos || a._blkAc}
                          ariaLabel={`UC AC ${a.n}`}
                          onCommit={(v) => setApsVal(a.id, 'ucac', v)}
                        />
                      </td>
                      <td className="dp-sel-center">
                        <NumericInput
                          value={a.ud ?? 0}
                          color="var(--san)"
                          decimals={0}
                          disabled={!isEditingAparatos || a._blkUd}
                          ariaLabel={`UD ${a.n}`}
                          onCommit={(v) => setApsVal(a.id, 'ud', v)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <GasCatalogCard />
      </div>
    </div>
  );
}
