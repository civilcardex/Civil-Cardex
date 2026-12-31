import type * as PdfjsDist from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let cached: typeof PdfjsDist | null = null;
let promise: Promise<typeof PdfjsDist> | null = null;

/** Importa pdfjs-dist bajo demanda (con su worker) UNA vez: el bundle principal no carga el PDF engine hasta abrir un plano. */
export function getPdfjs(): Promise<typeof PdfjsDist> {
  if (cached) return Promise.resolve(cached);
  if (!promise) {
    promise = import('pdfjs-dist')
      .then((mod) => {
        mod.GlobalWorkerOptions.workerSrc = workerUrl;
        cached = mod;
        return mod;
      })
      .catch((e) => {
        /* Fallo transitorio (p. ej. Vite re-optimizando deps en dev): no cachear el rechazo,
         * el siguiente intento debe re-importar en vez de repetir el error hasta recargar. */
        promise = null;
        throw e;
      });
  }
  return promise;
}
