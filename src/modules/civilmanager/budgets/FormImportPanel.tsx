import { useRef, useState } from 'react';
import { parseCantidad } from '../excelImport.tsx';
import { showToast } from '../shared/Toast.tsx';
import { DimEnLectura, TableHeader, useEditable } from '../shared/EditLock.tsx';
import { autoDetectarFilaInicio, detectarFilaCapitulo, type ColumnMapping } from './formImport.ts';
import { loadXlsx } from '../../../utils/exportLoaders.ts';
import { FILAS_TOPE_XLSX, hojaTruncada } from '../excelRowLimit.ts';
import type { Presupuesto, PresupuestoItem } from '../types.ts';

interface Props {
  pres: Presupuesto;
  onUpdate: (patch: Partial<Presupuesto>) => void;
}

const DEFAULT_MAPPING: ColumnMapping = {
  col_item: 0,
  col_descripcion: 1,
  col_unidad: 2,
  col_cantidad: 3,
};

/** Sub-pestaña 'Importar Formulario': lee el Excel del cliente, detecta encabezado y capítulos, y precia los ítems con APU o con precio de entidad. Guarda copia del formulario en el presupuesto. */
export function FormularioImportPanel({ pres, onUpdate }: Props) {
  const editable = useEditable();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rawRows, setRawRows] = useState<(string | number)[][] | null>(null);
  const [startRow, setStartRow] = useState(3);
  const [mapping, setMapping] = useState<ColumnMapping>(DEFAULT_MAPPING);
  /** Identidad de la última selección: una lectura vieja que llega tarde no publica nada. */
  const seleccionRef = useRef(0);
  const [procesando, setProcesando] = useState(false);
  const [errorLectura, setErrorLectura] = useState<string | null>(null);
  const [pagina, setPagina] = useState(0);
  const FILAS_PAGINA = 100;

  /** Lee el .xlsx del cliente (≤20 MB, hoja ≤tope de filas) y publica las filas crudas SOLO si esta sigue siendo la selección vigente: cada selección incrementa el token, así una lectura tardía de un archivo anterior no pisa la vista previa nueva. */
  async function onFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Se limpia YA: volver a elegir el mismo archivo debe disparar change otra vez.
    e.target.value = '';
    if (!file) return;
    const token = ++seleccionRef.current;
    setErrorLectura(null);
    // La vista previa anterior se retira: nunca se confirma un archivo mientras se lee otro.
    setRawRows(null);
    setPagina(0);
    if (!file.name.match(/\.xlsx?$/i)) {
      setErrorLectura('Solo se permiten archivos .xlsx o .xls');
      return;
    }
    // Límite de tamaño ANTES de arrayBuffer(): el archivo lo envía un cliente (presupuestos
    // de terceros) y arrayBuffer() materializa los MB COMPLETOS en memoria antes de que
    // sheetRows recorte nada — mismo guard que excelImport.tsx (self-DoS).
    if (file.size > 20 * 1024 * 1024) {
      setErrorLectura('El archivo supera 20 MB');
      return;
    }
    setProcesando(true);
    try {
      const XLSX = await loadXlsx();
      const buf = await file.arrayBuffer();
      if (token !== seleccionRef.current) return; // otra selección más reciente
      // sheetRows: 5000 — archivo hostil/enorme no materializa todas las filas (self-DoS,
      // mismo guard que excelImport.tsx).
      const wb = XLSX.read(new Uint8Array(buf), { type: 'array', sheetRows: FILAS_TOPE_XLSX + 1 });
      const ws = wb.Sheets[wb.SheetNames[0]];
      if (hojaTruncada(String(ws['!ref'] ?? ''))) {
        // H-05: la hoja traía más filas de las leídas — importar aquí sería pegar un
        // presupuesto incompleto como si fuera completo. El estado queda intacto.
        if (token === seleccionRef.current)
          setErrorLectura(
            `La hoja supera ${FILAS_TOPE_XLSX.toLocaleString('es-CO')} filas: divídala o recórtela antes de importar. No se importó nada.`,
          );
        return;
      }
      const json = XLSX.utils.sheet_to_json<(string | number)[]>(ws, {
        header: 1,
        defval: '',
        blankrows: false,
      });
      if (token !== seleccionRef.current) return; // llegó tarde: manda la última selección
      setRawRows(json);
      setStartRow(autoDetectarFilaInicio(json));
    } catch (err) {
      if (token === seleccionRef.current)
        setErrorLectura(
          'No se pudo leer el archivo: ' + (err instanceof Error ? err.message : String(err)),
        );
    } finally {
      if (token === seleccionRef.current) setProcesando(false);
    }
  }

  /** Convierte las filas crudas en ítems SIN id (el definitivo se asigna al confirmar, porque la vista previa se recalcula al mover fila de inicio o columnas); la cantidad pasa por parseCantidad (coma/punto del cliente). */
  function buildPreview(): { item: PresupuestoItem; esCap: boolean }[] {
    if (!rawRows) return [];
    return rawRows
      .slice(startRow)
      .map((fila, i) => {
        const esCap = detectarFilaCapitulo(fila, mapping);
        const item: PresupuestoItem = {
          // El ID definitivo se asigna al confirmar: la vista previa puede recalcularse.
          id: '',
          num_item: String(fila[mapping.col_item] ?? i + 1),
          capitulo: '',
          descripcion: String(fila[mapping.col_descripcion] ?? ''),
          unidad: String(fila[mapping.col_unidad] ?? ''),
          cantidad: parseCantidad(fila[mapping.col_cantidad]),
          apu_id: '',
          tiene_apu: false,
          alerta_sin_apu: !esCap,
          es_capitulo: esCap,
          es_capitulo_manual: null,
        };
        return { item, esCap };
      })
      .filter(({ item }) => item.descripcion.trim() !== '');
  }

  const preview = rawRows ? buildPreview() : [];
  const totalPaginas = Math.max(1, Math.ceil(preview.length / FILAS_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas - 1);
  const visibles = preview.slice(paginaActual * FILAS_PAGINA, (paginaActual + 1) * FILAS_PAGINA);

  function confirmarImport() {
    if (procesando || preview.length === 0) return;
    onUpdate({
      items: [...pres.items, ...preview.map((p) => ({ ...p.item, id: crypto.randomUUID() }))],
    });
    showToast(`${preview.length} filas importadas`, { type: 'ok', dur: 3000 });
    setRawRows(null);
    setPagina(0);
  }

  return (
    <div>
      <TableHeader title="Importar formulario" icon="importar_formulario" />
      <DimEnLectura>
        <fieldset className="cm-xl-wrap cm-fieldset" disabled={!editable}>
          <p className="cm-hint">
            Importa un formulario de presupuesto existente en Excel. Detecta automáticamente la fila
            de inicio de datos y las filas de capítulo.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls"
            className="cm-hidden"
            onChange={onFileSelect}
            aria-hidden="true"
          />
          <button
            type="button"
            className="cm-btn cm-btn-ac"
            onClick={() => fileRef.current?.click()}
            disabled={procesando}
          >
            {procesando ? 'Leyendo archivo…' : 'Seleccionar archivo Excel'}
          </button>
          {errorLectura && (
            <p role="alert" className="cm-hint" style={{ color: '#F04545', marginTop: 8 }}>
              {errorLectura}
            </p>
          )}

          {rawRows && (
            <div className="cm-mt-14">
              <div className="cm-flex-wrap">
                <label className="cm-label">
                  Fila de inicio:{' '}
                  <input
                    className="cm-ni cm-ni-w60"
                    type="number"
                    min={0}
                    value={startRow}
                    onChange={(e) => setStartRow(Number(e.target.value) || 0)}
                  />
                </label>
                <label className="cm-label">
                  Col. Ítem:{' '}
                  <input
                    className="cm-ni cm-ni-w50"
                    type="number"
                    min={0}
                    value={mapping.col_item}
                    onChange={(e) =>
                      setMapping({ ...mapping, col_item: Number(e.target.value) || 0 })
                    }
                  />
                </label>
                <label className="cm-label">
                  Col. Descripción:{' '}
                  <input
                    className="cm-ni cm-ni-w50"
                    type="number"
                    min={0}
                    value={mapping.col_descripcion}
                    onChange={(e) =>
                      setMapping({ ...mapping, col_descripcion: Number(e.target.value) || 0 })
                    }
                  />
                </label>
                <label className="cm-label">
                  Col. Unidad:{' '}
                  <input
                    className="cm-ni cm-ni-w50"
                    type="number"
                    min={0}
                    value={mapping.col_unidad}
                    onChange={(e) =>
                      setMapping({ ...mapping, col_unidad: Number(e.target.value) || 0 })
                    }
                  />
                </label>
                <label className="cm-label">
                  Col. Cantidad:{' '}
                  <input
                    className="cm-ni cm-ni-w50"
                    type="number"
                    min={0}
                    value={mapping.col_cantidad}
                    onChange={(e) =>
                      setMapping({ ...mapping, col_cantidad: Number(e.target.value) || 0 })
                    }
                  />
                </label>
              </div>

              <div className="cm-modal-scroll cm-scroll-box">
                <table className="cm-tbl">
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Ítem</th>
                      <th scope="col">Descripción</th>
                      <th scope="col">Unidad</th>
                      <th scope="col">Cantidad</th>
                      <th scope="col">Capítulo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.map(({ item, esCap }, i) => (
                      <tr key={i} className={esCap ? 'cm-row-cap' : undefined}>
                        <td>{paginaActual * FILAS_PAGINA + i + 1}</td>
                        <td>{item.num_item}</td>
                        <td>{item.descripcion}</td>
                        <td>{item.unidad}</td>
                        <td>{item.cantidad}</td>
                        <td>{esCap ? 'Sí' : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPaginas > 1 && (
                <div className="cm-flex-wrap" style={{ alignItems: 'center', gap: 8 }}>
                  <button
                    type="button"
                    className="cm-btn"
                    onClick={() => setPagina((p) => Math.max(0, p - 1))}
                    disabled={paginaActual === 0}
                  >
                    Anterior
                  </button>
                  <span className="cm-hint">
                    Página {paginaActual + 1} de {totalPaginas} ({preview.length} filas)
                  </span>
                  <button
                    type="button"
                    className="cm-btn"
                    onClick={() => setPagina((p) => Math.min(totalPaginas - 1, p + 1))}
                    disabled={paginaActual >= totalPaginas - 1}
                  >
                    Siguiente
                  </button>
                </div>
              )}

              <div className="cm-actions">
                <button
                  type="button"
                  className="cm-btn cm-btn-ok"
                  onClick={confirmarImport}
                  disabled={procesando || preview.length === 0}
                >
                  Importar {preview.length} filas
                </button>
                <button type="button" className="cm-btn" onClick={() => setRawRows(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </fieldset>
      </DimEnLectura>
    </div>
  );
}
