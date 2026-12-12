/**
 * Rasteriza (convierte a imagen en un canvas) la primera página del PDF del plano para el
 * modal de recorte, y la re-rasteriza a mayor densidad cuando el zoom la supera. Si cambia
 * el archivo o el modal se cierra, un token de generación invalida el trabajo anterior: una
 * página vieja nunca vuelve a pintar sobre la nueva.
 * Ej: zoom 3 (en puntos PDF) con dpr 2 y raster a escala 2 → pide escala 7,5 (tope según tamaño de página).
 * `rasterScale` es la escala actual del raster (px del raster por punto PDF): nace en 2 y
 * sube con cada re-raster. Ej: tras re-rasterizar a 7,5, `rasterScale` vale 7,5 y el canvas
 * mide 7,5× el tamaño base de la página.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFPageProxy } from 'pdfjs-dist';
import { getPdfjs } from '../../../utils/lazyPdfjs.ts';

/** Página PDF (documento portable en PDF) viva + escala y tamaño base de su raster actual. */
interface PaginaRaster {
  page: PDFPageProxy | null;
  scale: number;
  baseW: number;
  baseH: number;
}

/**
 * Escala del siguiente re-raster, o null si no hace falta: solo cuando la densidad pedida
 * (zoom × dpr) supera la actual con 20% de margen y la actual está bajo el presupuesto
 * (lado ≤9000px, área ≤40MP, escala ≤8). `zoom` va en puntos PDF (px de pantalla por punto
 * PDF), no por píxel de raster. Ej: zoom 3, dpr 2, escala 2 en página 1000×500 → 7,5.
 */
export function escalaRasterSiguiente(args: {
  zoom: number;
  dpr: number;
  escalaActual: number;
  baseW: number;
  baseH: number;
  rasterizando: boolean;
  tienePagina: boolean;
}): number | null {
  const { zoom, dpr, escalaActual, baseW, baseH, rasterizando, tienePagina } = args;
  const necesita = zoom * dpr;
  const tope = Math.min(
    8,
    baseW > 0 ? 9000 / Math.max(baseW, baseH) : 8,
    baseW > 0 ? Math.sqrt(40e6 / (baseW * baseH)) : 8,
  );
  if (!tienePagina || rasterizando || !(necesita > escalaActual * 1.2) || !(escalaActual < tope)) {
    return null;
  }
  return Math.min(necesita * 1.25, tope);
}

/**
 * Única fuente del raster del modal de recorte: carga la primera página a escala 2 y expone
 * `rasterizarSiHaceFalta` para re-rasterizar bajo demanda desde el efecto de dibujo.
 * `pageCanvas` es el canvas listo para pintar; `loadError` avisa si el PDF no cargó;
 * `rasterScale` es la escala del raster en pantalla (0 sin canvas): el modal la necesita
 * para convertir su zoom (píxeles de pantalla por píxel de raster) a puntos PDF y para
 * reescalar el zoom sin que la imagen salte al llegar un re-raster más denso.
 * Ej: raster a escala 2 en un canvas de 2000px con zoom de vista 0,5 → el zoom en puntos
 * PDF es 0,5×2 = 1 (un punto PDF se ve a 1px de pantalla).
 */
export function usePlanRaster(planFile: File) {
  const [pageCanvas, setPageCanvas] = useState<HTMLCanvasElement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rasterScale, setRasterScale] = useState(0);
  // Archivo nuevo = lienzo en blanco, ajustado al renderizar (no en el efecto): se limpia
  // el error anterior (si no, tapa a este archivo válido) y también el canvas/escala
  // viejos para no seguir mostrando el plano anterior mientras este carga (o si falla).
  const [planFilePrevio, setPlanFilePrevio] = useState(planFile);
  if (planFilePrevio !== planFile) {
    setPlanFilePrevio(planFile);
    setLoadError(null);
    setPageCanvas(null);
    setRasterScale(0);
  }
  // Página viva + escala del raster actual: el raster nace a escala 2 y se re-rasteriza
  // cuando la densidad pedida (zoom × dpr) supera la del raster con margen.
  const paginaRef = useRef<PaginaRaster>({ page: null, scale: 0, baseW: 0, baseH: 0 });
  const rasterizandoRef = useRef(false);
  // Token de generación: al montar una carga nueva (o al desmontar) el token avanza y
  // cualquier await anterior deja de ser «vigente», así no asigna la página ni pinta.
  const tokenRef = useRef(0);

  // Carga la primera página del PDF en un canvas fuera de pantalla (la guarda viva para
  // poder re-rasterizar a mayor densidad cuando el zoom la supere).
  useEffect(() => {
    const miToken = (tokenRef.current += 1);
    const vigente = () => tokenRef.current === miToken;
    // La página anterior deja de ser re-rasterizable desde ya (el reset de estado va en el
    // cuerpo del hook, al cambiar `planFile`; aquí solo se invalida la página viva).
    paginaRef.current = { page: null, scale: 0, baseW: 0, baseH: 0 };
    void (async () => {
      try {
        const buf = await planFile.arrayBuffer();
        if (!vigente()) return;
        const pdfjsLib = await getPdfjs();
        if (!vigente()) return;
        const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
        if (!vigente()) return;
        const page = await pdf.getPage(1);
        if (!vigente()) return;
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: 2 });
        const c = document.createElement('canvas');
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        await page.render({ canvas: c, viewport: vp }).promise;
        if (!vigente()) return;
        // La página viva se publica SOLO aquí, ya rasterizada: antes de este punto
        // `paginaRef.page` sigue null y un re-raster concurrente (disparado por el dibujo)
        // no puede lanzar un segundo render sobre la misma página ni pisar la escala 2.
        paginaRef.current = { page, scale: 2, baseW: base.width, baseH: base.height };
        setRasterScale(2);
        setPageCanvas(c);
      } catch {
        if (vigente()) setLoadError('No se pudo cargar el plano.');
      }
    })();
    return () => {
      if (tokenRef.current === miToken) tokenRef.current += 1;
      rasterizandoRef.current = false;
    };
  }, [planFile]);

  // Re-raster bajo demanda: el dibujo actual queda en pantalla mientras tanto; al terminar
  // (y solo si la página sigue siendo la vigente) setPageCanvas redibuja nítido.
  const rasterizarSiHaceFalta = useCallback((zoom: number) => {
    const { page, scale: escalaActual, baseW, baseH } = paginaRef.current;
    const nueva = escalaRasterSiguiente({
      zoom,
      dpr: window.devicePixelRatio || 1,
      escalaActual,
      baseW,
      baseH,
      rasterizando: rasterizandoRef.current,
      tienePagina: page !== null,
    });
    if (!page || nueva === null) return;
    const token = tokenRef.current;
    const paginaObjetivo = page;
    rasterizandoRef.current = true;
    void (async () => {
      try {
        const vp = page.getViewport({ scale: nueva });
        const c = document.createElement('canvas');
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        await page.render({ canvas: c, viewport: vp }).promise;
        if (tokenRef.current !== token || paginaRef.current.page !== paginaObjetivo) return;
        paginaRef.current = { ...paginaRef.current, scale: nueva };
        setRasterScale(nueva);
        setPageCanvas(c);
      } catch {
        /* el raster actual sigue en pantalla */
      } finally {
        // Solo el dueño vigente libera la marca: si hubo cambio de página o cierre, la
        // limpieza ya la liberó y un re-raster nuevo puede haber vuelto a tomarla.
        if (tokenRef.current === token) rasterizandoRef.current = false;
      }
    })();
  }, []);

  return { pageCanvas, loadError, rasterScale, rasterizarSiHaceFalta };
}
