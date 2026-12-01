/** Bloque "Pisos del edificio" de la pestaña Tipologías RCI (extraído de RCITypologies por el
 *  guard de líneas): la tabla de pisos del PLANO con EDITAR en el header y los paneles «Ver
 *  ayuda» de sus columnas. El ALMACENAMIENTO es por piso (vacío/No/Sí) y su celda «Zonas»
 *  abre el modal de fichas al activar EDITAR. Ej: <TablaPisos ctx={ctx} filas={filas} ... />. */
import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { EditTablaBtn, SecRci, useEditarTabla } from './RCIUI.tsx';
import TableScroll from '../shared/TableScroll.tsx';
import { celdaEditable } from './RCIEditableCell.tsx';
import {
  AUTO_SI_NO,
  CONSTR_OPCIONES,
  RIESGOS,
  SINO,
  SISTEMAS,
  type FilaTipologia,
} from '../../utils/rci/RCIRowsModel.ts';
import { AYUDA_SALIDA } from './RCIFloorCells.tsx';
import { RCIStorageZonesModal } from './RCIStorageZonesModal.tsx';
import { RciHelpModal } from './RCIHelpModal.tsx';
import type { RciCtx } from './RCIUI.tsx';
import { HZ, RIESGOS_BAJO_MINIMO_ALMACENAMIENTO } from '../../lib/rci/tables.ts';
import type { PisoRow, RciState, ZonaAlmacenamientoRci } from '../../lib/rci/types.ts';
import { esRepDeTipo, normalizarTipo, repDeTipo } from '../../utils/rci/rciTypes.ts';
/** Columnas de la tabla de pisos (tooltip = ayuda resumida del HTML de referencia). Las que
 *  traen `ph` llevan el botón «Ver ayuda» (el panel del HTML, PISOS_PHELP). */
const COLS: { l: string; tip?: string; ph?: string }[] = [
  { l: 'Piso', tip: 'Nombre y NPT: llegan del PLANO (gris 🔒).' },
  { l: 'NPT (m)', tip: 'Nivel de Piso Terminado. Necesario para el perfil de presiones.' },
  { l: 'Uso', tip: 'Uso del piso (texto libre, informativo). Se edita con EDITAR activado.' },
  {
    l: 'Nivel tipo',
    tip: 'Nombre del tipo de piso (A, OFICINAS…). Se guarda en MAYÚSCULA. El PRIMER piso que lo define es el ★ y aporta sus criterios; al asignar ese tipo a otro piso se COPIAN los criterios del ★ (editables). Cambiar el nombre en el ★ renombra a todos.',
  },
  {
    l: 'Almacenamiento',
    tip: 'Decisión por piso: elija No o Sí. Con Sí el riesgo mínimo es Riesgo ordinario G2 y se registran las zonas en la columna Zonas.',
  },
  {
    l: 'Zonas',
    tip: 'Fichas de zonas de almacenamiento del piso. El botón abre el modal sin activar EDITAR.',
  },
  {
    l: 'Riesgo',
    tip: 'Clasificación de riesgo (NFPA 13 cap. 4). "Sin rociadores" saca el piso del cálculo de red.',
  },
  { l: 'Sistema', tip: 'Húmedo o seco. Seco: área +30 %, C del acero 100, sin reducción QR.' },
  {
    l: 'Techo',
    tip: 'Construcción del techo: define la cobertura máxima en riesgo leve (la misma opción de Entradas → Clasificación).',
    ph: 'constr',
  },
  {
    l: 'Pend.',
    tip: 'Techo con pendiente mayor que 2:12: área de diseño +30 % (NFPA 13 cap. 19).',
    ph: 'techoIncl',
  },
  {
    l: 'Ocultos',
    tip: 'Espacios ocultos combustibles sin rociadores: área mínima 3000 ft² (NFPA 13 cap. 19).',
    ph: 'ocultoComb',
  },
  {
    l: 'QR',
    tip: 'Rociador de respuesta rápida en toda el área: puede reducir el área de diseño.',
  },
  { l: 'K', tip: 'Factor K del rociador del piso (gpm/psi½). Vacío = la global del proyecto.' },
  {
    l: 'Pmin (psi)',
    tip: 'Presión mínima de operación del rociador del piso (psi). Nace en 7 psi (o la global del proyecto). No baje del valor del listado del rociador.',
  },
  { l: 'S (m)', tip: 'Separación entre rociadores en el ramal del piso.' },
  { l: 'L (m)', tip: 'Separación entre ramales del piso.' },
  {
    l: 'Salidas',
    tip: AYUDA_SALIDA,
    ph: 'salida',
  },
  {
    l: 'V.reg',
    tip: 'Válvula reguladora en las salidas. Auto: la incluye el motor si la residual de 1½" supera 100 psi o la estática 175 psi.',
  },
  {
    l: 'VRP',
    tip: 'Válvula reductora de presión en la derivación. Auto: se incluye donde la estática supera la presión de los componentes.',
  },
  {
    l: 'Asignación',
    tip: 'Nivel tipo que se le asigna al piso. Al elegir uno se copian las características editables del piso base. «Auto» lo deja sin tipo y agrupa por criterios.',
  },
];

/** Grupos del encabezado de 2 niveles (patrón .pisos del HTML): [grupo, n.º de columnas].
 *  La fila de arriba reparte colSpan y la de abajo lista las columnas — la suma debe ser
 *  COLS.length. Ej: 'Rociador' cubre QR y K. */
const GRUPOS_PISOS: [string, number][] = [
  ['Identificación', 6], // Piso · NPT (m) · Uso · Piso tipo · Almacenamiento · Zonas
  ['Clasificación NFPA 13', 5], // Riesgo · Sistema · Techo · Pend. · Ocultos (la altura libre vive en las ZONAS)
  ['Rociador', 3], // Resp. rápida (QR) · K · Pmin
  ['Separación (rociador/ramal)', 2], // S (m) · L (m)
  ['Montante', 3], // Salidas · V.reg · VRP
  ['Tipología', 1], // Asignación (nivel tipo).
];

/** Ayudas «Ver ayuda» de las columnas con panel (portadas del PHELP del HTML de referencia).
 *  Ej: abrir la de Techo muestra la tabla de coberturas por construcción. */
const PISOS_PHELP: Record<string, { t: string; h: React.ReactNode }> = {
  constr: {
    t: 'Construcción del techo',
    h: (
      <>
        <p>
          ¿El techo tiene elementos que estorban la descarga o el paso del calor hacia el rociador
          (vigas, viguetas, cerchas, paneles combustibles)?
        </p>
        <table>
          <thead>
            <tr>
              <th scope="col">Opción</th>
              <th scope="col">Cuándo</th>
              <th scope="col">Cobertura máx. riesgo leve</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <b>No comb.</b>
              </td>
              <td>
                Losa de concreto, cubierta metálica, o combustible sin elementos que obstruyan
              </td>
              <td>225 ft² (20,9 m²)</td>
            </tr>
            <tr>
              <td>
                <b>Comb. ≥ 0,91</b>
              </td>
              <td>Combustible obstruida: vigas o viguetas expuestas a 0,91 m o más entre ejes</td>
              <td>168 ft² (15,6 m²)</td>
            </tr>
            <tr>
              <td>
                <b>Comb. &lt; 0,91</b>
              </td>
              <td>Combustible con elementos a menos de 0,91 m (3 ft) entre ejes</td>
              <td>130 ft² (12,1 m²)</td>
            </tr>
          </tbody>
        </table>
        <p className="ef">
          Efecto: solo cambia la cobertura máxima en riesgo leve (NFPA 13 cap. 10). En riesgo
          ordinario y extra no cambia.
        </p>
      </>
    ),
  },
  techoIncl: {
    t: 'Pendiente del techo > 2:12',
    h: (
      <>
        <p>
          ¿El techo sube más de <b>2 por cada 12</b> en horizontal? Equivale a más de 16,7 % o unos
          9,5°.
        </p>
        <ul>
          <li>
            <b>Sí:</b> cubiertas inclinadas, techos a dos aguas con pendiente marcada.
          </li>
          <li>
            <b>No:</b> losas planas o cubiertas con poca pendiente.
          </li>
        </ul>
        <p className="ef">
          Efecto: con Sí, el área de diseño aumenta 30 % (NFPA 13 cap. 19): en techos inclinados el
          calor corre hacia arriba y se abren más rociadores.
        </p>
      </>
    ),
  },
  ocultoComb: {
    t: 'Espacios ocultos combustibles',
    h: (
      <>
        <p>
          ¿Hay espacios cerrados <b>sin rociadores</b> construidos con materiales{' '}
          <b>combustibles</b>? Por ejemplo, sobre un cielo raso con estructura de madera, o
          entrepisos de madera.
        </p>
        <ul>
          <li>
            <b>No:</b> espacios no combustibles (concreto, metal), rellenos de aislamiento
            incombustible, o que sí tienen rociadores.
          </li>
        </ul>
        <p className="ef">
          Efecto: con Sí, el área de diseño no puede ser menor que 3000 ft² (279 m²): un fuego
          oculto puede crecer sin activar rociadores.
        </p>
      </>
    ),
  },
  salida: {
    t: 'Salidas del montante',
    h: (
      <>
        <p>Conexiones de manguera del montante en este piso:</p>
        <table>
          <thead>
            <tr>
              <th scope="col">Opción</th>
              <th scope="col">Qué es</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <b>Ninguna</b>
              </td>
              <td>El piso no tiene salida (cubierta, sótano técnico)</td>
            </tr>
            <tr>
              <td>
                <b>2½"</b>
              </td>
              <td>Válvula para bomberos (Clase I)</td>
            </tr>
            <tr>
              <td>
                <b>1½"</b>
              </td>
              <td>Gabinete con manguera para ocupantes (Clase II)</td>
            </tr>
            <tr>
              <td>
                <b>2½" + 1½"</b>
              </td>
              <td>Las dos (Clase III)</td>
            </tr>
          </tbody>
        </table>
        <p>
          Normalmente va en todos los pisos según la clase que exige el código; márquela donde el
          plano muestra el gabinete o la conexión.
        </p>
        <p className="ef">
          Efecto: genera el montante y su demanda (las dos salidas más altas, 250 gpm cada una en
          Clase I y III) y define dónde van las válvulas reguladoras (columna «V.reg»).
        </p>
      </>
    ),
  },
};

/** Ayuda corta por opción del desplegable Techo (title de cada option). */
const CONSTR_AYU: Record<string, string> = {
  [CONSTR_OPCIONES[0]]:
    'Losa de concreto, cubierta metálica, o combustible sin elementos que obstruyan — cobertura máx. riesgo leve 225 ft² (20,9 m²)',
  [CONSTR_OPCIONES[1]]:
    'Combustible obstruida: vigas o viguetas expuestas a 0,91 m o más entre ejes — cobertura máx. riesgo leve 168 ft² (15,6 m²)',
  [CONSTR_OPCIONES[2]]:
    'Combustible con elementos a menos de 0,91 m (3 ft) entre ejes — cobertura máx. riesgo leve 130 ft² (12,1 m²)',
};

/** Opciones de Salidas (NFPA 14, el catálogo SALIDAS del HTML). */
const SALIDAS: string[] = ['Ninguna', '2½"', '1½"', '2½" + 1½"'];

/** Construcción del techo (NFPA 13): el valor es el de CONSTR_OPCIONES (el mismo de Entradas →
 *  Clasificación) y la etiqueta es la corta del HTML (.pisos) para que el select quepa en 84 px.
 *  Ej: 'Combustible obstruida' se muestra 'Comb. ≥ 0,91'. */
const CONSTR_CORTO: [string, string][] = [
  [CONSTR_OPCIONES[0], 'No comb.'],
  [CONSTR_OPCIONES[1], 'Comb. ≥ 0,91'],
  [CONSTR_OPCIONES[2], 'Comb. < 0,91'],
];
/** Bloque "Pisos del edificio" (ancla rci-tipologias del «Ir al dato»): la tabla de pisos del
 *  PLANO con su botón EDITAR en el header del card. Ej: el select de riesgo mueve el piso de
 *  tipología al vuelo (clasificar reagrupa por criterios). */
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
  /** Contexto RCI: el modal de zonas edita clas.zonasAlmacenamiento vía ctx.editar. */
  ctx: RciCtx;
}) {
  const [edit, toggleEdit] = useEditarTabla();
  /* Panel «Ver ayuda» de las columnas (el phelp del HTML): una clave a la vez. */
  const [ph, setPh] = useState<string | null>(null);
  /* Modal de zonas: índice del piso abierto (o reasignación de huérfanas). */
  const [zonasPiso, setZonasPiso] = useState<number | null>(null);
  const [reasignar, setReasignar] = useState(false);
  /* Chequeo de RANGOS en S/L/DMR (mismo gesto que GrupoTabla: inválido se ve rojo pero NO se
   * guarda; al salir del input la celda vuelve al valor persistido). Límites por RIESGO del
   * piso: S 1,8–S máx · L 1,8–L máx · DMR ≤ S máx/2 (NFPA 13, mismos de Verificaciones). */
  const [borrador, setBorrador] = useState<{ i: number; k: string; val: string } | null>(null);
  const [err, setErr] = useState<{ i: number; k: string; msg: string } | null>(null);
  /* Nivel tipo: borrador local con commit en blur/Enter. Escribir carácter a carácter crearía
     y renombraría tipos intermedios («A» → «AB») propagando el cambio a todos los pisos. */
  const [tipoDraft, setTipoDraft] = useState<{ i: number; val: string } | null>(null);
  /* Enter dispara commit y blur en la misma pulsación: la firma evita aplicar dos veces. */
  const tipoCommitRef = useRef<string | null>(null);
  /* Vacío por defecto. En cuanto una fila trae tipo, TODAS deben traerlo — validación SOLO
     VISUAL: la celda se puede borrar y reescribir libremente. */
  const conPlanta = filas.some((f) => String(f.pisoTipo ?? '').trim() !== '');
  const sinPlanta = conPlanta ? filas.filter((f) => !String(f.pisoTipo ?? '').trim()) : [];
  const commitTipo = (f: FilaTipologia, v: string): void => {
    setTipoDraft(null);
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
    asignar(f.i, nuevo);
  };
  const hzDe = (riesgo: string): (typeof HZ)[string] => HZ[riesgo] || HZ['Riesgo leve'];
  /* Almacenamiento POR PISO: la restricción de G2 aplica solo a los pisos con «Sí». */
  const conAlmacenDe = (f: FilaTipologia): boolean => String(f.almacen) === 'Sí';
  /* Fichas de zonas por piso (contador de la celda) y huérfanas (piso que ya no existe). */
  const claveDe = (f: FilaTipologia): string => f.planId || f.planta;
  const zonas = ctx.estado.clas.zonasAlmacenamiento ?? [];
  const clavesVivas = new Set(filas.map(claveDe).filter(Boolean));
  const zonasDe = (f: FilaTipologia): ZonaAlmacenamientoRci[] =>
    zonas.filter((z) => z.piso === claveDe(f));
  const huerfanas = zonas.filter((z) => !z.piso || !clavesVivas.has(z.piso));
  /* Un piso asignado a un tipo se calcula con la RED del ★. Si su plano tiene trazos propios,
     avisamos: siguen guardados pero el motor no los usa (nada de silencios). */
  const estadoVivo = globalEstado ?? ctx.estado;
  const conRedPropia = filas.filter((f) => {
    const tipo = normalizarTipo(f.pisoTipo);
    if (!tipo) return false;
    /* Una VARIANTE ya se calcula con su propia red: no es una red «sin usar». */
    const gid = ctx.tips?.tipOf[f.i];
    if (gid && ctx.tips?.groups.find((g) => g.id === gid)?.variante) return false;
    const nombreRep = repDeTipo(estadoVivo, tipo);
    if (!nombreRep || nombreRep === f.nombre) return false;
    const repFila = estadoVivo.pisos.rows.find((r) => r.nombre === nombreRep);
    const plantaRep = String(repFila?.planta || '')
      .trim()
      .toUpperCase();
    const plantaFila = String(f.planta || '')
      .trim()
      .toUpperCase();
    return plantaFila !== plantaRep && !!estadoVivo.redes?.[plantaFila];
  });
  /** Valor GLOBAL del proyecto para un campo (placeholder de K/Pmin/S/L cuando la fila está vacía). */
  const sProy = (k: 'K' | 'Pmin' | 'S' | 'L' | 'Dmuro'): string => {
    const v = globalEstado?.roc?.[k];
    return v === undefined || v === null || v === '' ? '' : String(v);
  };
  const rangoDe = (k: 'S' | 'L', riesgo: string): { min?: number; max?: number } => {
    const hz = hzDe(riesgo);
    return k === 'S' ? { min: 1.8, max: hz.s } : { min: 1.8, max: hz.l };
  };
  const txtRango = (rg: { min?: number; max?: number }): string => {
    const partes: string[] = [];
    if (rg.min !== undefined) partes.push(`mínimo ${rg.min}`);
    if (rg.max !== undefined) partes.push(`máximo ${rg.max}`);
    return partes.join(' y ');
  };
  /** Cambio de S/L/DMR con rango: valida y solo persiste lo válido (vacío siempre pasa: DMR
   *  vacía = hereda la global). Ej: S=6 en riesgo leve (máx 4,6) → rojo y sin guardar. */
  const onChangeNum = (f: FilaTipologia, k: 'S' | 'L', v: string): void => {
    if (v === '') {
      setBorrador(null);
      setErr(null);
      setPiso(f.i, k)('');
      return;
    }
    const rg = rangoDe(k, f.riesgo);
    const n = parseFloat(v.replace(',', '.'));
    const fuera =
      isNaN(n) || (rg.min !== undefined && n < rg.min) || (rg.max !== undefined && n > rg.max);
    if (fuera) {
      setBorrador({ i: f.i, k, val: v });
      setErr({ i: f.i, k, msg: `Fuera de rango: ${txtRango(rg)} — no se guarda.` });
      return;
    }
    setBorrador(null);
    setErr(null);
    setPiso(f.i, k)(v);
  };
  const numCel = (f: FilaTipologia, k: 'S' | 'L'): ReactElement => (
    <input
      type="number"
      step="any"
      value={borrador && borrador.i === f.i && borrador.k === k ? borrador.val : String(f[k] ?? '')}
      onChange={(e) => onChangeNum(f, k, e.target.value)}
      onBlur={() => {
        setBorrador(null);
        setErr(null);
      }}
      title={err && err.i === f.i && err.k === k ? err.msg : undefined}
      className={`ds-celda12 ds-px-32${err && err.i === f.i && err.k === k ? ' ds-err-border' : ''}`}
    />
  );
  const ayudaDe = (c: { l: string; ph?: string }): ReactNode =>
    c.ph ? (
      <button
        type="button"
        onClick={() => setPh(c.ph ?? null)}
        aria-expanded={ph === c.ph}
        title="Ver ayuda"
        className="rci-help-btn"
      >
        Ver ayuda
      </button>
    ) : null;
  /* La cubierta no participa en la tabla ni en el desplegable: sin rociadores, no tiene red
   * que calcular. Match EXACTO del nombre («Cubierta técnica» sigue siendo piso editable).
   * Se filtra SOLO la vista — los datos quedan intactos para el motor. */
  return (
    <SecRci
      id="tipologias"
      titulo="Pisos del edificio"
      nota={nota}
      icono="/iconos/pisos_edificio.webp"
      extra={<EditTablaBtn on={edit} onToggle={toggleEdit} />}
    >
      <TableScroll label="Tabla de pisos del edificio" className="ds-scroll-x">
        <table className="ds-tbl-12 tbl">
          <caption className="sr-only">Pisos y tipologías</caption>
          <thead>
            <tr>
              {GRUPOS_PISOS.map(([g, n]) => (
                <th
                  key={g}
                  colSpan={n}
                  scope="colgroup"
                  className={g.startsWith('Separación') ? 'ds-th ds-th-wrap' : 'ds-th'}
                >
                  {g}
                </th>
              ))}
            </tr>
            <tr>
              {COLS.map((c) => (
                <th key={c.l} scope="col" title={c.tip} className="ds-th">
                  {c.l}
                  {ayudaDe(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              /* La fila es el ancla de «Ir al dato» del piso base (Criterios/Rectángulo):
                 tabIndex -1 permite enfocarla sin abrir la edición de la tabla. */
              <tr key={f.i} tabIndex={-1} data-campo={`piso:${f.i}:riesgo`}>
                <td className="ds-td-13 ds-td-bg3 c" title="Del plano (no editable aquí)">
                  {f.nombre}{' '}
                  {f.esRep ? <span title="Piso representativo de su tipología">★</span> : null}
                </td>
                <td className="ds-td-13 ds-td-bg3 c">{f.npt}</td>
                <td className="ds-td-13 c">
                  {/* Uso: solo se edita con EDITAR activado (ped. usuario). */}
                  {celdaEditable(
                    edit,
                    <input
                      value={f.uso}
                      onChange={(e) => setPiso(f.i, 'uso')(e.target.value)}
                      className="ds-celda12 ds-px-84"
                    />,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {/* Nivel tipo DIGITADO: nace vacío, MAYÚSCULA, distinto de `planta` (el id del
                      plano que el motor usa para su red). El ★ se decide al crearlo y manda. */}
                  {celdaEditable(
                    edit,
                    <input
                      value={tipoDraft?.i === f.i ? tipoDraft.val : (f.pisoTipo ?? '')}
                      onChange={(e) => {
                        setErr(null);
                        tipoCommitRef.current = null;
                        setTipoDraft({ i: f.i, val: e.target.value.toUpperCase() });
                      }}
                      onBlur={(e) => commitTipo(f, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitTipo(f, e.currentTarget.value);
                          e.currentTarget.blur();
                        } else if (e.key === 'Escape') {
                          /* React aún no ha re-renderizado: devolver el valor persistido ANTES
                             del blur, si no onBlur confirmaría el borrador que se está cancelando. */
                          e.currentTarget.value = f.pisoTipo ?? '';
                          tipoCommitRef.current = `${f.i}:${normalizarTipo(f.pisoTipo)}`;
                          setTipoDraft(null);
                          e.currentTarget.blur();
                        }
                      }}
                      className={`ds-celda12 ds-px-60${
                        sinPlanta.some((x) => x.i === f.i) ||
                        (err && err.i === f.i && err.k === 'pisoTipo')
                          ? ' ds-err-border'
                          : ''
                      }`}
                      aria-label={`Nivel tipo de ${f.nombre}`}
                      aria-invalid={
                        sinPlanta.some((x) => x.i === f.i) ||
                        Boolean(err && err.i === f.i && err.k === 'pisoTipo')
                      }
                      title={
                        err && err.i === f.i && err.k === 'pisoTipo'
                          ? err.msg
                          : sinPlanta.some((x) => x.i === f.i)
                            ? 'Completa el piso tipo: si un piso tiene planta, todos deben tenerla.'
                            : undefined
                      }
                    />,
                  )}
                </td>
                <td className="ds-td-13 c" data-campo={`piso:${f.i}:almacen`}>
                  {celdaEditable(
                    edit,
                    <select
                      value={f.almacen}
                      aria-label={`Almacenamiento de ${f.nombre}`}
                      onChange={(e) => {
                        setErr(null);
                        setPiso(f.i, 'almacen')(e.target.value);
                      }}
                      className="ds-celda12 ds-px-58"
                    >
                      <option value="" disabled />
                      <option value="No">No</option>
                      <option value="Sí">Sí</option>
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 c" data-campo={`piso:${f.i}:zonas`}>
                  {/* Sin almacenamiento no se ofrecen fichas de zona. */}
                  {conAlmacenDe(f) ? (
                    /* La celda Zonas SOLO abre el modal con EDITAR activo (ped. 2026-11-27);
                       sin EDITAR muestra el conteo como texto plano, sin botón. */
                    edit ? (
                      <button
                        type="button"
                        /* Pequeño y discreto (ped. 2026-11-27): bordes sí, color no. */
                        style={{
                          border: '1px solid var(--line)',
                          background: 'var(--bg3)',
                          color: 'var(--txt2)',
                          fontWeight: 500,
                          fontSize: 11,
                          padding: '1px 10px',
                          borderRadius: 'var(--r, 6px)',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                        title="Zonas de almacenamiento de este piso"
                        onClick={() => setZonasPiso(f.i)}
                      >
                        {zonasDe(f).length
                          ? `${zonasDe(f).length} zona${zonasDe(f).length > 1 ? 's' : ''}`
                          : 'Agregar zona'}
                      </button>
                    ) : zonasDe(f).length ? (
                      <span
                        title="Active EDITAR para gestionar las zonas de este piso"
                        style={{ color: 'var(--txt2)' }}
                      >
                        {zonasDe(f).length} zona{zonasDe(f).length > 1 ? 's' : ''}
                      </span>
                    ) : (
                      '—'
                    )
                  ) : (
                    '—'
                  )}
                </td>
                <td className="ds-td-13 c">
                  {celdaEditable(
                    edit,
                    <select
                      value={f.riesgo}
                      onChange={(e) => {
                        // Rechaza riesgos inferiores a G2 y mantiene visible el error en la celda.
                        if (
                          conAlmacenDe(f) &&
                          RIESGOS_BAJO_MINIMO_ALMACENAMIENTO.has(e.target.value)
                        ) {
                          setErr({
                            i: f.i,
                            k: 'riesgo',
                            msg: 'Con almacenamiento el riesgo mínimo es Riesgo ordinario G2. Elija G2 o un riesgo superior.',
                          });
                          return;
                        }
                        setErr(null);
                        setPiso(f.i, 'riesgo')(e.target.value);
                      }}
                      className={`ds-celda12 ds-px-144${
                        err && err.i === f.i && err.k === 'riesgo'
                          ? ' ds-err-border'
                          : conAlmacenDe(f) && RIESGOS_BAJO_MINIMO_ALMACENAMIENTO.has(f.riesgo)
                            ? ' ds-err-border'
                            : ''
                      }`}
                      title={
                        err && err.i === f.i && err.k === 'riesgo'
                          ? err.msg
                          : conAlmacenDe(f) && RIESGOS_BAJO_MINIMO_ALMACENAMIENTO.has(f.riesgo)
                            ? 'Con almacenamiento el riesgo mínimo es Riesgo ordinario G2: cambie este piso a G2 o a un riesgo superior.'
                            : conAlmacenDe(f)
                              ? 'Riesgo NFPA 13 — con almacenamiento se exige Riesgo ordinario G2 como mínimo.'
                              : 'Riesgo NFPA 13 (vacío = sin clasificar; el motor usa el default de norma)'
                      }
                    >
                      <option value="">—</option>
                      {RIESGOS.map((o) => (
                        <option
                          key={o}
                          value={o}
                          disabled={conAlmacenDe(f) && RIESGOS_BAJO_MINIMO_ALMACENAMIENTO.has(o)}
                        >
                          {o}
                        </option>
                      ))}
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {celdaEditable(
                    edit,
                    <select
                      value={f.sistema}
                      onChange={(e) => setPiso(f.i, 'sistema')(e.target.value)}
                      className="ds-celda12 ds-px-84"
                    >
                      {SISTEMAS.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {celdaEditable(
                    edit,
                    <select
                      value={f.constr}
                      onChange={(e) => setPiso(f.i, 'constr')(e.target.value)}
                      title={CONSTR_AYU[f.constr] || f.constr}
                      className="ds-celda12 ds-px-84"
                    >
                      {CONSTR_CORTO.map(([v, l]) => (
                        <option key={v} value={v} title={CONSTR_AYU[v]}>
                          {l}
                        </option>
                      ))}
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {celdaEditable(
                    edit,
                    <select
                      value={f.techoIncl}
                      onChange={(e) => setPiso(f.i, 'techoIncl')(e.target.value)}
                      className="ds-celda12 ds-px-58"
                    >
                      {SINO.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {celdaEditable(
                    edit,
                    <select
                      value={f.ocultoComb}
                      onChange={(e) => setPiso(f.i, 'ocultoComb')(e.target.value)}
                      className="ds-celda12 ds-px-58"
                    >
                      {SINO.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {celdaEditable(
                    edit,
                    <select
                      value={f.qr}
                      onChange={(e) => setPiso(f.i, 'qr')(e.target.value)}
                      className="ds-celda12 ds-px-58"
                      title="Rociador de respuesta rápida (vacío = sin clasificar; el motor no aplica reducción QR)"
                    >
                      {['', ...SINO].map((o) => (
                        <option key={o || 'pd'} value={o}>
                          {o || '—'}
                        </option>
                      ))}
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {celdaEditable(
                    edit,
                    <input
                      type="number"
                      step="any"
                      value={f.K}
                      onChange={(e) => setPiso(f.i, 'K')(e.target.value)}
                      className="ds-celda12 ds-px-60"
                    />,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {celdaEditable(
                    edit,
                    <input
                      type="number"
                      step="any"
                      value={f.Pmin ?? ''}
                      placeholder={sProy('Pmin') || ''}
                      onChange={(e) => setPiso(f.i, 'Pmin')(e.target.value)}
                      aria-label="Presión mínima del piso"
                      className="ds-celda12 ds-px-60"
                    />,
                  )}
                </td>
                <td className="ds-td-13 c">{celdaEditable(edit, numCel(f, 'S'))}</td>
                <td className="ds-td-13 c">{celdaEditable(edit, numCel(f, 'L'))}</td>

                <td className="ds-td-13 ds-td-nowrap c">
                  {celdaEditable(
                    edit,
                    <select
                      value={f.salida}
                      onChange={(e) => setPiso(f.i, 'salida')(e.target.value)}
                      className="ds-celda12 ds-px-96"
                    >
                      {SALIDAS.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {celdaEditable(
                    edit,
                    <select
                      value={f.vreg}
                      onChange={(e) => setPiso(f.i, 'vreg')(e.target.value)}
                      className="ds-celda12 ds-px-60"
                    >
                      {AUTO_SI_NO.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 c">
                  {celdaEditable(
                    edit,
                    <select
                      value={f.vrp}
                      onChange={(e) => setPiso(f.i, 'vrp')(e.target.value)}
                      className="ds-celda12 ds-px-60"
                    >
                      {AUTO_SI_NO.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>,
                  )}
                </td>
                <td className="ds-td-13 ds-td-nowrap c">
                  {/* Lista los niveles tipo y el nombre del piso base, no los ids del motor. */}
                  {celdaEditable(
                    edit,
                    <select
                      value={f.pisoTipo || 'auto'}
                      aria-label={`Asignación de ${f.nombre}`}
                      onChange={(e) => {
                        setErr(null);
                        asignar(f.i, e.target.value === 'auto' ? '' : e.target.value);
                      }}
                      title="Auto = sin tipo (agrupa por criterios). Al elegir un tipo se copian las características editables del piso base."
                      className="ds-celda12 ds-px-104"
                    >
                      <option value="auto">Auto</option>
                      {tipos.map((t) => (
                        <option
                          key={t.tipo}
                          value={t.tipo}
                          title={`Piso base: ${t.rep || '—'} · ${t.count} piso(s)`}
                        >
                          {t.tipo} · {t.rep || '—'}
                        </option>
                      ))}
                    </select>,
                  )}
                </td>
              </tr>
            ))}
            {filas.length === 0 && (
              <tr>
                <td colSpan={COLS.length} className="ds-td-13 ds-td-txt3">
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
          {sinPlanta.map((f) => f.nombre).join(', ')}. Completa la columna {COLS[3].l}.
        </p>
      ) : null}
      {conRedPropia.length > 0 ? (
        <p role="status" className="rci-err-note rci-err-note-highlight">
          <b>Red propia sin usar</b>: {conRedPropia.map((f) => f.nombre).join(', ')} tiene(n) trazos
          en su plano, pero al pertenecer a un nivel tipo se calcula con la red del piso ★. Asigne
          el tipo solo a plantas iguales.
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
            clave: claveDe(filas[zonasPiso]),
            nombre: filas[zonasPiso].nombre,
          }}
          onClose={() => setZonasPiso(null)}
        />
      ) : null}
      {reasignar ? (
        <RCIStorageZonesModal ctx={ctx} piso={null} onClose={() => setReasignar(false)} />
      ) : null}
      {/* Panel «Ver ayuda» (el phelp del HTML): tarjeta compartida con la ayuda de la columna. */}
      {ph && PISOS_PHELP[ph] ? (
        <RciHelpModal titulo={PISOS_PHELP[ph].t} onClose={() => setPh(null)}>
          {PISOS_PHELP[ph].h}
        </RciHelpModal>
      ) : null}
    </SecRci>
  );
}
export { TablaPisos };
