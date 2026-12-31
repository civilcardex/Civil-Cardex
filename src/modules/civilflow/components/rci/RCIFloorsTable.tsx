/** Tabla «Pisos del edificio» de Tipologías RCI (Red Contra Incendio): pisos del plano con EDITAR
 *  en el header y ayudas de columna en popover. Ej: <TablaPisos ctx={ctx} filas={filas} ... />. */
import { useRef, useState, type ReactElement } from 'react';
import { EditTablaBtn, SecRci, useEditarTabla } from './RCIUI.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import type { FilaTipologia } from '../../utils/rci/RCIRowsModel.ts';
import { FLOOR_COLUMN_COUNT, FLOOR_TYPE_COLUMN, RciFloorHeader } from './RCIFloorHeader.tsx';
import { RciFloorRow } from './RciFloorRow.tsx';
import type { RciFloorCellError } from './RCIFloorDesignCells.tsx';
import { RCIStorageZonesModal } from './RCIStorageZonesModal.tsx';
import type { RciCtx } from './RCIUI.tsx';
import { HZ } from '../../lib/rci/tables.ts';
import { num } from '../../lib/rci/hydraulics.ts';
import { fmtEs, fmtEntradaNum } from '../../lib/rci/fmtEs.ts';
import type { PisoRow, RciState } from '../../lib/rci/types.ts';
import { indexarZonasPorPiso, pisoDeZona } from '../../lib/rci/storageZones.ts';
import { ModalShell } from '../../../../components/shared/ModalShell.tsx';
import { BTN_PRIM } from '../shared/buttonStyles.ts';
import { esRepDeTipo, normalizarTipo, repDeTipo } from '../../utils/rci/rciTypes.ts';

interface AvisoCopiarTipologia {
  piso: string;
  tipo: string;
  base: string;
}

/** Aviso para replicar el piso base al asignar una tipología existente a otro piso.
 *  Ej: Piso 2 -> «A» (base Piso 1) devuelve { piso: 'Piso 2', tipo: 'A', base: 'Piso 1' }. */
function avisoCopiarParaPiso(
  estado: RciState,
  f: FilaTipologia,
  tipoRaw: string,
): AvisoCopiarTipologia | null {
  const nuevo = normalizarTipo(tipoRaw);
  const filaActual = estado.pisos.rows[f.i];
  const actual = normalizarTipo(filaActual?.pisoTipo ?? f.pisoTipo);
  if (!nuevo || nuevo === actual) return null;
  const repPrevio = repDeTipo(estado, nuevo);
  const filaBase = estado.pisos.rows.find(
    (p) => p.nombre === repPrevio && normalizarTipo(p.pisoTipo) === nuevo,
  );
  if (!filaBase || filaBase === filaActual) return null;
  return {
    piso: f.nombre || `Piso ${f.i + 1}`,
    tipo: nuevo,
    base: filaBase.nombre || 'piso base',
  };
}

/** Campos obligatorios de cada piso (ped. usuario): TODOS los editables de la tabla menos
 *  Zonas (y menos nombre/NPT, que llegan del plano). El botón «Listo» no guarda si falta
 *  alguno; las celdas vacías se marcan en rojo al editar. */
const CAMPOS_OBLIGATORIOS_PISO: { k: keyof FilaTipologia; label: string }[] = [
  { k: 'uso', label: 'Uso' },
  { k: 'almacen', label: 'Almacenamiento' },
  { k: 'riesgo', label: 'Riesgo' },
  { k: 'sistema', label: 'Sistema' },
  { k: 'htecho', label: 'H techo (m)' },
  { k: 'constr', label: 'Techo' },
  { k: 'techoIncl', label: 'Pend.' },
  { k: 'ocultoComb', label: 'Ocultos' },
  { k: 'qr', label: 'QR' },
  { k: 'K', label: 'K' },
  { k: 'Pmin', label: 'Pmin (psi)' },
  { k: 'S', label: 'S (m)' },
  { k: 'L', label: 'L (m)' },
  { k: 'salida', label: 'Salidas' },
  { k: 'vreg', label: 'V.reg' },
  { k: 'vrp', label: 'VRP' },
];
function TablaPisos({
  filas,
  nota,
  tipos = [],
  asignar,
  renombrar,
  setPiso,
  globalEstado,
  ctx,
}: {
  filas: FilaTipologia[];
  /** Nota del header: cuántos pisos y tipologías hay. */
  nota: string;
  /** Niveles tipo existentes con su ★ y número de pisos: opciones de Asignación. */
  tipos: { tipo: string; rep: string; count: number }[];
  /** Asigna un nivel tipo (copia criterios del ★) o lo quita con ''. */
  asignar: (i: number, tipo: string) => void;
  /** Renombra el tipo en todos sus pisos; devuelve un mensaje si el nombre ya existe. */
  renombrar: (viejo: string, nuevo: string) => string | null;
  setPiso: (i: number, k: keyof PisoRow) => (v: string) => void;
  /** Estado completo del proyecto (para los placeholders de la global). */
  globalEstado?: RciState | null;
  /** Contexto RCI (Red Contra Incendio): el modal de zonas edita clas.zonasAlmacenamiento vía ctx.editar. */
  ctx: RciCtx;
}) {
  const [edit, toggleEdit] = useEditarTabla();
  /* Modal de zonas: índice del piso abierto (o reasignación de huérfanas). */
  const [zonasPiso, setZonasPiso] = useState<number | null>(null);
  const [reasignar, setReasignar] = useState(false);
  /* Aviso al vincular un piso a una tipología existente (no base). */
  const [avisoCopia, setAvisoCopia] = useState<AvisoCopiarTipologia | null>(null);
  /* Chequeo de RANGOS en S/L (mismo gesto que GrupoTabla: inválido se ve rojo pero NO se
   * guarda; al salir del input la celda vuelve al valor persistido). Límites por RIESGO del
   * piso: S 1,8–S máx (mínimo entre rociadores) · L solo L máx (el mínimo de 1,8 m se mide
   * entre centros reales en el plano, no entre ramales; NFPA 13, igual que Verificaciones). */
  const [borrador, setBorrador] = useState<{ i: number; k: string; val: string } | null>(null);
  /* Celda S/L con foco: mientras se teclea se muestra el texto crudo; al salir, coma a 2 decimales. */
  const [focoCel, setFocoCel] = useState<string | null>(null);
  /* Último tecleo VÁLIDO por celda en la sesión de foco: el blur solo normaliza si hubo edición. */
  const editadaRef = useRef<Record<string, string>>({});
  const [err, setErr] = useState<RciFloorCellError | null>(null);
  /* Nivel tipo: borrador local con commit en blur/Enter. Escribir carácter a carácter crearía
     y renombraría tipos intermedios («A» → «AB») propagando el cambio a todos los pisos. */
  const [tipoDraft, setTipoDraft] = useState<{ i: number; val: string } | null>(null);
  /* Enter dispara commit y blur en la misma pulsación: la firma evita aplicar dos veces. */
  const tipoCommitRef = useRef<string | null>(null);
  /* Vacío por defecto. En cuanto una fila trae tipo, TODAS deben traerlo — validación SOLO
     VISUAL: la celda se puede borrar y reescribir libremente. */
  const conPlanta = filas.some((f) => String(f.pisoTipo ?? '').trim() !== '');
  const sinPlanta = conPlanta ? filas.filter((f) => !String(f.pisoTipo ?? '').trim()) : [];
  /* «Listo» con puerta (ped. usuario): con algún campo obligatorio vacío (Zonas no cuenta)
   * NO se sale de la edición — aviso con el detalle por piso y se sigue editando. */
  const alListo = (): void => {
    if (!edit) {
      toggleEdit();
      return;
    }
    const faltan: string[] = [];
    let iFalta = -1;
    for (const f of filas) {
      const labels = CAMPOS_OBLIGATORIOS_PISO.filter((c) => String(f[c.k] ?? '').trim() === '').map(
        (c) => c.label,
      );
      if (sinPlanta.some((x) => x.i === f.i)) labels.push('Nivel tipo');
      if (labels.length) {
        if (iFalta < 0) iFalta = f.i;
        faltan.push(`${f.nombre || `Piso ${f.i + 1}`}: ${labels.join(', ')}`);
      }
    }
    if (faltan.length) {
      setErr({
        i: iFalta,
        k: '__listo',
        msg: `No se puede guardar — faltan campos obligatorios (Zonas no cuenta): ${faltan.join(' · ')}`,
      });
      return;
    }
    setErr(null);
    toggleEdit();
  };
  const aplicarAsignacion = (f: FilaTipologia, tipoRaw: string): void => {
    setErr(null);
    const aviso = avisoCopiarParaPiso(ctx.estado, f, tipoRaw);
    asignar(f.i, tipoRaw);
    if (aviso) setAvisoCopia(aviso);
  };
  const commitTipo = (f: FilaTipologia, v: string): void => {
    setTipoDraft(null);
    if (!edit) return; /* H-03: el blur-en-foco de OFF no confirma nada. */
    const nuevo = v.trim().toUpperCase();
    const firma = `${f.i}:${nuevo}`;
    if (tipoCommitRef.current === firma) return;
    tipoCommitRef.current = firma;
    const actual = String(f.pisoTipo ?? '')
      .trim()
      .toUpperCase();
    if (nuevo === actual) return;
    setErr(null);
    /* Editar el nombre en el ★ renombra el tipo en TODOS sus pisos (incluidas variantes). */
    if (actual && esRepDeTipo(ctx.estado, f.i) && nuevo) {
      const mensaje = renombrar(actual, nuevo);
      if (mensaje) setErr({ i: f.i, k: 'pisoTipo', msg: mensaje });
      return;
    }
    aplicarAsignacion(f, nuevo);
  };
  const hzDe = (riesgo: string): (typeof HZ)[string] => HZ[riesgo] || HZ['Riesgo leve'];
  /* Almacenamiento POR PISO: la restricción de G2 aplica solo a los pisos con «Sí». */
  const conAlmacenDe = (f: FilaTipologia): boolean => String(f.almacen) === 'Sí';
  /* Fichas de zonas por piso (contador de la celda) y huérfanas (piso que ya no existe). */
  const zonas = ctx.estado.clas.zonasAlmacenamiento ?? [];
  const clavesVivas = new Set(filas.map(pisoDeZona).filter(Boolean));
  const { porPiso, huerfanas } = indexarZonasPorPiso(clavesVivas, zonas);
  const zonasDe = (f: FilaTipologia) => porPiso.get(pisoDeZona(f)) ?? [];
  /** Valor GLOBAL del proyecto para un campo (placeholder de K/Pmin/S/L cuando la fila está vacía). */
  const sProy = (k: 'K' | 'Pmin' | 'S' | 'L' | 'Dmuro'): string => {
    const v = globalEstado?.roc?.[k];
    return v === undefined || v === null || v === '' ? '' : String(v);
  };
  const rangoDe = (k: 'S' | 'L', riesgo: string): { min?: number; max?: number } => {
    const hz = hzDe(riesgo);
    return k === 'S' ? { min: 1.8, max: hz.s } : { max: hz.l };
  };
  const txtRango = (rg: { min?: number; max?: number }): string => {
    const partes: string[] = [];
    if (rg.min !== undefined) partes.push(`mínimo ${rg.min}`);
    else partes.push('mayor que 0');
    if (rg.max !== undefined) partes.push(`máximo ${rg.max}`);
    return partes.join(' y ');
  };
  /** Cambio de S/L con rango: valida y solo persiste lo válido (vacío = obligatorio, no se
   *  guarda; DMR en esta tabla no aplica). Ej: S=6 en riesgo leve (máx 4,6) → rojo y sin guardar. */
  const onChangeNum = (f: FilaTipologia, k: 'S' | 'L', v: string): void => {
    if (!edit) return;
    const clave = `${f.i}:${k}`;
    if (v === '') {
      delete editadaRef.current[clave];
      setBorrador({ i: f.i, k, val: v });
      setErr({
        i: f.i,
        k,
        msg: `Campo obligatorio: digite ${k === 'S' ? 'la separación entre rociadores (S)' : 'la separación entre ramales (L)'} del piso.`,
      });
      return;
    }
    const rg = rangoDe(k, f.riesgo);
    const n = num(v);
    const fuera =
      n === null ||
      !Number.isFinite(n) ||
      n <= 0 ||
      (rg.min !== undefined && n < rg.min) ||
      (rg.max !== undefined && n > rg.max);
    if (fuera) {
      delete editadaRef.current[clave];
      setBorrador({ i: f.i, k, val: v });
      setErr({ i: f.i, k, msg: `Fuera de rango: ${txtRango(rg)} — no se guarda.` });
      return;
    }
    editadaRef.current[clave] = v;
    setBorrador(null);
    setErr(null);
    setPiso(f.i, k)(v);
  };
  const numCel = (f: FilaTipologia, k: 'S' | 'L'): ReactElement => {
    const enEdicion = !!(borrador && borrador.i === f.i && borrador.k === k);
    const conErr = !!(err && err.i === f.i && err.k === k);
    const sinDato = !enEdicion && String(f[k] ?? '').trim() === '';
    const lblCelda =
      k === 'S' ? 'la separación entre rociadores (S)' : 'la separación entre ramales (L)';
    const claveFoco = `${f.i}:${k}`;
    const enfocado = focoCel === claveFoco;
    const raw = enEdicion ? borrador!.val : String(f[k] ?? '');
    return (
      <input
        type="text"
        inputMode="decimal"
        value={enfocado || enEdicion ? raw : fmtEntradaNum(raw)}
        onFocus={() => {
          if (!edit) return;
          delete editadaRef.current[claveFoco];
          setFocoCel(claveFoco);
        }}
        onChange={(e) => onChangeNum(f, k, e.target.value)}
        onBlur={() => {
          setFocoCel(null);
          const editada = editadaRef.current[claveFoco];
          delete editadaRef.current[claveFoco];
          setBorrador(null);
          setErr(null);
          /* H-03: sin edición (o en solo lectura) el blur no normaliza lo guardado. */
          if (!edit || editada === undefined) return;
          const n = num(editada);
          if (n !== null && Number.isFinite(n)) setPiso(f.i, k)(fmtEs(n));
        }}
        title={
          conErr
            ? err!.msg
            : sinDato
              ? `Campo obligatorio: digite ${lblCelda} del piso.`
              : undefined
        }
        className={`ds-celda12 ds-px-40${conErr || sinDato ? ' ds-err-border' : ''}`}
      />
    );
  };
  /* La cubierta no participa en la tabla ni en el desplegable: sin rociadores, no tiene red
   * que calcular. Match EXACTO del nombre («Cubierta técnica» sigue siendo piso editable).
   * Se filtra SOLO la vista — los datos quedan intactos para el motor. */
  return (
    <SecRci
      id="tipologias"
      titulo="Pisos del edificio"
      nota={nota}
      icono="/iconos/pisos_edificio.webp"
      extra={<EditTablaBtn on={edit} onToggle={alListo} />}
    >
      <TableScroll label="Tabla de pisos del edificio" className="ds-scroll-x">
        <table className="ds-tbl-12 tbl">
          <caption className="sr-only">Pisos y tipologías</caption>
          <RciFloorHeader />
          <tbody>
            {filas.map((f) => (
              <RciFloorRow
                key={f.i}
                f={f}
                edit={edit}
                tipos={tipos}
                setPiso={setPiso}
                err={err}
                setErr={setErr}
                sProy={sProy}
                numCel={numCel}
                tipoValor={tipoDraft?.i === f.i ? tipoDraft.val : (f.pisoTipo ?? '')}
                pendienteTipo={sinPlanta.some((x) => x.i === f.i)}
                conAlmacen={conAlmacenDe(f)}
                zonasCount={zonasDe(f).length}
                alAbrirZonas={() => setZonasPiso(f.i)}
                alCambiarTipo={(valor) => {
                  setErr(null);
                  tipoCommitRef.current = null;
                  setTipoDraft({ i: f.i, val: valor.toUpperCase() });
                }}
                alConfirmarTipo={(valor) => commitTipo(f, valor)}
                alCancelarTipo={() => {
                  tipoCommitRef.current = `${f.i}:${normalizarTipo(f.pisoTipo)}`;
                  setTipoDraft(null);
                }}
                alAsignar={(i, tipo) => {
                  const fila = filas.find((x) => x.i === i);
                  if (fila) aplicarAsignacion(fila, tipo);
                  else {
                    setErr(null);
                    asignar(i, tipo);
                  }
                }}
              />
            ))}
            {filas.length === 0 && (
              <tr>
                <td colSpan={FLOOR_COLUMN_COUNT} className="ds-td-13 ds-td-txt3">
                  Sin pisos: confirme planos en el proyecto para registrarlos aquí.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </TableScroll>
      {/* Alerta de rango (misma frase que GrupoTabla): la celda inválida se ve roja y el valor
       *  NO se guarda — al salir del input vuelve al valor persistido. */}
      {err ? (
        <p role="alert" className="rci-err-note">
          {filas.find((f) => f.i === err.i)?.nombre || `Piso ${err.i + 1}`}: {err.msg}
        </p>
      ) : null}
      {sinPlanta.length > 0 && !err ? (
        <p role="alert" className="rci-err-note rci-err-note-highlight">
          <b>Nivel tipo pendiente</b> en {sinPlanta.length} de {filas.length} piso(s):{' '}
          {sinPlanta.map((f) => f.nombre).join(', ')}. Completa la columna {FLOOR_TYPE_COLUMN}.
        </p>
      ) : null}
      {/* Zonas por reasignar: fichas cuyo piso ya no existe — la reasignación es explícita
          (plan 2026-11-27): se conservan y nunca se infiere su destino por nombre. */}
      {huerfanas.length > 0 ? (
        <p
          role="status"
          tabIndex={-1}
          data-campo="zonas-reasignar"
          className="rci-err-note rci-err-note-highlight"
        >
          <b>Zonas por reasignar</b>: {huerfanas.length} ficha(s) cuyo piso ya no existe o quedó sin
          asignar.{' '}
          <button type="button" className="btn" onClick={() => setReasignar(true)}>
            Reasignar zonas
          </button>
        </p>
      ) : null}
      {/* Modal de zonas del piso abierto (celda Zonas) y el de reasignación de huérfanas. */}
      {zonasPiso !== null && filas[zonasPiso] ? (
        <RCIStorageZonesModal
          ctx={ctx}
          puedeAgregar={edit}
          piso={{
            clave: pisoDeZona(filas[zonasPiso]),
            nombre: filas[zonasPiso].nombre,
          }}
          onClose={() => setZonasPiso(null)}
        />
      ) : null}
      {reasignar ? (
        <RCIStorageZonesModal ctx={ctx} piso={null} onClose={() => setReasignar(false)} />
      ) : null}
      {avisoCopia ? (
        <ModalShell
          ariaLabel="Copiar elementos del piso base"
          onClose={() => setAvisoCopia(null)}
          minWidth={360}
        >
          <div style={{ fontSize: 12.5, color: 'var(--txt)' }}>
            <b style={{ fontSize: 14, color: 'var(--rci)' }}>Copiar elementos del piso base</b>
            <p style={{ margin: '8px 0 0', lineHeight: 1.45 }}>
              Al asignar la tipología <b>{avisoCopia.tipo}</b> a <b>{avisoCopia.piso}</b> (que no es
              el piso base ★), todos los elementos de la red RCI en este piso —ramales, montantes,
              rociadores, accesorios, gabinetes, etc.— deben ser iguales a los del piso base{' '}
              <b>{avisoCopia.base}</b>.
            </p>
            <p style={{ margin: '8px 0 0', lineHeight: 1.45, color: 'var(--warn, #f5a623)' }}>
              Usa la herramienta <b>«Copiar elementos»</b> en el visor de planos para replicar{' '}
              <b>{avisoCopia.base}</b> en <b>{avisoCopia.piso}</b> y asegurar que esto se cumpla.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
              <button type="button" onClick={() => setAvisoCopia(null)} style={BTN_PRIM}>
                Entendido
              </button>
            </div>
          </div>
        </ModalShell>
      ) : null}
    </SecRci>
  );
}
export { TablaPisos };
