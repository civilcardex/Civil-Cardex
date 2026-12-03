import { devError } from '../../../utils/devError.ts';
import { idbTx, openIdb } from '../../../lib/idb';

const DB_NAME = 'civilflow_plans';
const DB_VERSION = 1;
const STORE_NAME = 'pdfs';

interface PDFRecord {
  id: number;
  name: string;
  data: ArrayBuffer;
}

/**
 * Guarda el binario PDF del plano en IDB (IndexedDB) para reabrirlo sin volver a descargarlo de la nube.
 * Best-effort: ante cuota llena o IDB bloqueada registra `devError` y no lanza (el consumidor no depende de IDB como copia única).
 * Ej: `storePDF(501, archivoPdf)`.
 */
export async function storePDF(id: number, file: File): Promise<void> {
  try {
    const data = await file.arrayBuffer();
    const db = await openIdb(DB_NAME, DB_VERSION, STORE_NAME, 'id');
    await idbTx<void>(db, STORE_NAME, 'readwrite', (store) =>
      store.put({ id, name: file.name, data }),
    );
  } catch (e) {
    devError('idbStorage storePDF:', id, e);
  }
}

/**
 * Lee el PDF cacheado del plano desde IDB (IndexedDB); devuelve `null` tanto si falta en caché como si IDB falla (no lanza).
 * El consumidor debe caer a `downloadPlanPDF` en Supabase Storage cuando recibe `null`. Ej: `loadPDF(501)` → `File | null`.
 */
export async function loadPDF(id: number): Promise<File | null> {
  try {
    const db = await openIdb(DB_NAME, DB_VERSION, STORE_NAME, 'id');
    const record = await idbTx<PDFRecord | undefined>(db, STORE_NAME, 'readonly', (store) =>
      store.get(id),
    );
    if (!record) return null;
    return new File([record.data], record.name, { type: 'application/pdf' });
  } catch (e) {
    devError('idbStorage loadPDF:', id, e);
    return null;
  }
}

/** Vacía la caché local de PDFs en IDB (IndexedDB) al iniciar o cambiar de proyecto; errores de IDB se registran sin lanzar. */
export async function clearAllPDFs(): Promise<void> {
  try {
    const db = await openIdb(DB_NAME, DB_VERSION, STORE_NAME, 'id');
    await idbTx<void>(db, STORE_NAME, 'readwrite', (store) => store.clear());
  } catch (e) {
    devError('idbStorage clearAllPDFs:', e);
  }
}

/** Borra de IDB (IndexedDB) el PDF cacheado de un plano eliminado; errores de IDB se registran sin lanzar. Ej: `deletePDF(501)`. */
export async function deletePDF(id: number): Promise<void> {
  try {
    const db = await openIdb(DB_NAME, DB_VERSION, STORE_NAME, 'id');
    await idbTx<void>(db, STORE_NAME, 'readwrite', (store) => store.delete(id));
  } catch (e) {
    devError('idbStorage deletePDF:', id, e);
  }
}
