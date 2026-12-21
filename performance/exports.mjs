// Benchmarks de GENERACIÓN DE DOCUMENTOS sin DOM (docx, xlsx, jspdf+autotable) con un
// dataset sintético de 200 filas. Se integra en benchmarks.mjs; también corre solo:
//   bun performance/exports.mjs
// Cada escenario devuelve el mismo formato que benchmarks.mjs:
//   { nombre, perfil, ops, medianaMs, checksum, … }
import {
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
} from 'docx';
import XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { pathToFileURL } from 'node:url';

const FILAS = 200;

// Dataset determinista: 200 partidas de presupuesto (sin azar ni fechas).
const DATASET = Array.from({ length: FILAS }, (_, i) => ({
  item: `Partida ${i + 1}`,
  descripcion: `Tramo sintético AF-${String(i + 1).padStart(3, '0')}`,
  unidad: ['m', 'm2', 'm3', 'und'][i % 4],
  cantidad: (i % 17) + 1,
  precio: 1000 * ((i % 10) + 1),
  total: ((i % 17) + 1) * 1000 * ((i % 10) + 1),
}));

const CABECERAS = ['Item', 'Descripción', 'Unidad', 'Cantidad', 'Precio unitario', 'Total'];

// ─── Fecha fija: docx y jspdf estampan la hora actual en los metadatos, lo que haría
// que el mismo documento salga distinto en cada rep. Se congela Date SOLO durante la
// generación (el banco es monohilo: nada más corre en ese lapso).
const FECHA_FIJA = new Date('2026-01-01T00:00:00Z');

function conFechaFija(fn) {
  const RealDate = Date;
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [FECHA_FIJA]));
    }
    static now() {
      return FECHA_FIJA.getTime();
    }
  };
  const restaurar = () => {
    globalThis.Date = RealDate;
  };
  try {
    const resultado = fn();
    // Packer.toBuffer es async: la fecha se restaura al resolverse.
    if (resultado && typeof resultado.then === 'function') return resultado.finally(restaurar);
    restaurar();
    return resultado;
  } catch (error) {
    restaurar();
    throw error;
  }
}

/** Huella FNV-1a de 32 bits: número estable para comparar bytes entre reps y corridas. */
function huella(buffer) {
  let h = 0x811c9dc5;
  for (const byte of buffer) {
    h ^= byte;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

const redondear = (x, decimales) => {
  const f = 10 ** decimales;
  return Math.round(x * f) / f;
};

const mediana = (valores) => {
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2;
};

/** Igual que medir() de benchmarks.mjs pero await-eable (docx empaqueta en async) y en
 *  modo CONSECUTIVO: 3 corridas seguidas del mismo caso, sin calentamiento intermedio.
 *  Reporta mediana y delta de la 3ª vs la 1ª: si la 3ª tarda >1,5× la 1ª hay sospecha
 *  de fuga de recursos (buffers/workers retenidos) y se marca `fugaRecursos`. */
async function medirConsecutivas(nombre, perfil, fn, ops) {
  // Calentamiento descartable: en frío el JIT infla la 1ª corrida y escondería una fuga real.
  const referencia = await fn();
  const tiempos = [];
  let checksum = referencia;
  for (let r = 0; r < 3; r++) {
    const t0 = performance.now();
    checksum = await fn();
    tiempos.push(performance.now() - t0);
    if (checksum !== referencia) throw new Error(`${nombre}: no determinista (${referencia} -> ${checksum})`);
  }
  if (!Number.isFinite(referencia)) throw new Error(`${nombre}: checksum no finito`);
  const deltaPct = tiempos[0] ? redondear(100 * (tiempos[2] / tiempos[0] - 1), 1) : null;
  const fugaRecursos = tiempos[2] > tiempos[0] * 1.5;
  if (fugaRecursos) {
    console.warn(
      `[exports] ${nombre}: la 3ª corrida es ${deltaPct}% más lenta que la 1ª (>1,5×): posible fuga de recursos`,
    );
  }
  return {
    nombre,
    perfil,
    ops,
    reps: 3,
    minMs: redondear(Math.min(...tiempos), 3),
    maxMs: redondear(Math.max(...tiempos), 3),
    medianaMs: redondear(mediana(tiempos), 3),
    checksum,
    consecutivasMs: tiempos.map((t) => redondear(t, 3)),
    terceraVsPrimeraPct: deltaPct,
    fugaRecursos,
  };
}

// ─── (a) DOCX: Document + Paragraph + Table -> Packer.toBuffer ───
function docxBuffer() {
  return conFechaFija(() => {
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: `Presupuesto sintético (${FILAS} filas)`, heading: HeadingLevel.HEADING_1 }),
            new Table({
              rows: [
                new TableRow({
                  children: CABECERAS.map(
                    (cabecera) =>
                      new TableCell({
                        children: [
                          new Paragraph({ children: [new TextRun({ text: cabecera, bold: true })] }),
                        ],
                      }),
                  ),
                }),
                ...DATASET.map(
                  (fila) =>
                    new TableRow({
                      children: [fila.item, fila.descripcion, fila.unidad, fila.cantidad, fila.precio, fila.total].map(
                        (valor) => new TableCell({ children: [new Paragraph(String(valor))] }),
                      ),
                    }),
                ),
              ],
            }),
          ],
        },
      ],
    });
    return Packer.toBuffer(doc);
  });
}

// ─── (b) XLSX: book_new + aoa_to_sheet + write(type:'buffer') ───
function xlsxBuffer() {
  const aoa = [
    CABECERAS,
    ...DATASET.map((f) => [f.item, f.descripcion, f.unidad, f.cantidad, f.precio, f.total]),
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Presupuesto');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

// ─── (c) jsPDF + Autotable sobre 200 filas, sin DOM ───
function pdfBuffer() {
  return conFechaFija(() => {
    const doc = new jsPDF();
    autoTable(doc, {
      head: [CABECERAS],
      body: DATASET.map((f) => [f.item, f.descripcion, f.unidad, f.cantidad, f.precio, f.total]),
      styles: { fontSize: 7 },
      margin: { top: 12 },
    });
    const crudo = Buffer.from(doc.output('arraybuffer'));
    // El /ID del PDF es aleatorio en cada corrida: se normaliza antes de la huella.
    // Si jsPDF cambia el formato del /ID, el assert de determinismo de medirAsync lo delata.
    const normalizado = crudo
      .toString('latin1')
      .replace(/\/ID \[ <[0-9A-Fa-f]+> <[0-9A-Fa-f]+> \]/g, '/ID [ <0> <0> ]');
    return Buffer.from(normalizado, 'latin1');
  });
}

// ─── Integridad de lo generado: el checksum prueba DETERMINISMO, no que el documento
// abra. Cada formato se valida UNA vez antes de medir (ese costo no entra al benchmark).
function validarDocx(buf) {
  // docx es un ZIP: node:zlib no trae lector de ZIP, así que se valida la firma local
  // de entrada 'PK\x03\x04' y un tamaño mínimo plausible.
  if (buf.length < 1024) throw new Error(`demasiado pequeño (${buf.length} bytes)`);
  const firma = [0x50, 0x4b, 0x03, 0x04];
  if (firma.some((byte, i) => buf[i] !== byte)) throw new Error('sin firma ZIP local (PK\\x03\\x04)');
  return `ZIP PK · ${buf.length} bytes`;
}

function validarXlsx(buf) {
  const wb = XLSX.read(buf, { type: 'buffer' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  if (!ws?.['!ref']) throw new Error('sin hoja o sin rango !ref');
  const rango = XLSX.utils.decode_range(ws['!ref']);
  const primera = ws[XLSX.utils.encode_cell(rango.s)];
  const fin = XLSX.utils.encode_cell(rango.e);
  const ultima = ws[fin];
  const totalEsperado = DATASET[DATASET.length - 1].total;
  if (primera?.v !== CABECERAS[0]) throw new Error(`primera celda ${primera?.v} != ${CABECERAS[0]}`);
  if (ultima?.v !== totalEsperado)
    throw new Error(`última celda ${fin}=${ultima?.v} != ${totalEsperado}`);
  return `A1=${primera.v} · ${fin}=${ultima.v}`;
}

function validarPdf(buf) {
  const texto = buf.toString('latin1');
  if (!texto.startsWith('%PDF')) throw new Error('sin firma %PDF');
  const ultima = DATASET[DATASET.length - 1];
  // autotable dibuja el texto sin comprimir: se busca en claro en el stream.
  if (!texto.includes(ultima.item)) throw new Error(`no contiene la última fila (${ultima.item})`);
  if (!texto.includes(String(ultima.total)))
    throw new Error(`no contiene el total de la última fila (${ultima.total})`);
  return `%PDF · ${buf.length} bytes · última fila presente`;
}

/** Reporta OK/FALLO por formato; un FALLO es un documento roto y tumba la corrida. */
function verificarIntegridad(formato, validar, buffer) {
  try {
    console.log(`[exports] integridad ${formato}: OK (${validar(buffer)})`);
  } catch (error) {
    console.error(`[exports] integridad ${formato}: FALLO (${error.message})`);
    throw error;
  }
}

/** Escenarios de export listos para benchmarks.mjs (se agregan tras escenariosDedicados). */
export async function escenariosExports() {
  const out = [];
  verificarIntegridad('docx', validarDocx, await docxBuffer());
  verificarIntegridad('xlsx', validarXlsx, xlsxBuffer());
  out.push(await medirConsecutivas('export.docx.200filas', 'export', async () => huella(await docxBuffer()), FILAS));
  out.push(await medirConsecutivas('export.xlsx.200filas', 'export', () => huella(xlsxBuffer()), FILAS));
  let muestraPdf = null;
  try {
    // Sondeo previo: si jspdf+autotable no corren sin DOM en este runtime, se descarta.
    muestraPdf = pdfBuffer();
  } catch (error) {
    console.warn(`[exports] export.pdf.200filas DESCARTADO (no corre sin DOM): ${error.message}`);
  }
  if (muestraPdf) {
    verificarIntegridad('pdf', validarPdf, muestraPdf);
    out.push(await medirConsecutivas('export.pdf.200filas', 'export', () => huella(pdfBuffer()), FILAS));
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await escenariosExports(), null, 2));
}
