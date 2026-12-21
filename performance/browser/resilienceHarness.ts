// Harness de RESILIENCIA en el NAVEGADOR: borrador local + envío con rollback/banner
// ante offline, localStorage lleno y 500/429 — sin pintar errores falsos (la UI solo
// refleja rollback/banner, nunca excepciones sin capturar). El spec orquesta cada
// caso (context.setOffline, relleno de cuota, route 500/429) y verifica el estado
// del banner + que no haya pageerrors. NO cubre IndexedDB ni Supabase reales (ver
// tests/resilience.spec.ts y README). Sin app, sin red real.
// Lo consume tests/resilience.spec.ts vía window.__resilienceHarness.
export interface BorradorResultado {
  ok: boolean;
  /** 'guardado' | 'rollback-cuota' | 'offline-encolado' | 'error500' | 'rate429' | 'error-red' */
  estado: string;
  banner: string;
  /** ¿Se perdió el borrador anterior? (rollback debe conservar el último bueno). */
  borradorAnteriorIntacto: boolean;
}

declare global {
  interface Window {
    __resilienceHarness: {
      saveDraft: (clave: string, valor: string) => BorradorResultado;
      pushDraft: (clave: string, valor: string) => Promise<BorradorResultado>;
      banner: () => string;
    };
  }
}

const CLAVE_ANTERIOR = 'perf-resilience-anterior';

function pintarBanner(texto: string): void {
  const el = document.getElementById('banner');
  if (el) el.textContent = texto;
}

function banner(): string {
  return document.getElementById('banner')?.textContent ?? '';
}

/** Guarda en localStorage; ante QuotaExceededError hace rollback (conserva el anterior) y avisa en banner. */
function saveDraft(clave: string, valor: string): BorradorResultado {
  const anteriorAntes = localStorage.getItem(CLAVE_ANTERIOR);
  try {
    localStorage.setItem(clave, valor);
    pintarBanner('borrador guardado');
    return { ok: true, estado: 'guardado', banner: banner(), borradorAnteriorIntacto: true };
  } catch (error) {
    // QuotaExceededError (DOMException name) o SecurityError: rollback = no tocar lo guardado.
    void error;
    pintarBanner('sin espacio: borrador no guardado (se conserva el anterior)');
    const anteriorDespues = localStorage.getItem(CLAVE_ANTERIOR);
    return {
      ok: false,
      estado: 'rollback-cuota',
      banner: banner(),
      borradorAnteriorIntacto: anteriorAntes === anteriorDespues,
    };
  }
}

/** Simula el envío a backend (fetch): offline/500/429 se traducen a banner, nunca a throw. */
async function pushDraft(clave: string, valor: string): Promise<BorradorResultado> {
  let respuesta: Response;
  try {
    respuesta = await fetch(clave, { method: 'POST', body: valor });
  } catch {
    // Offline (TypeError) o abort: el borrador local queda; se encola en un banner.
    pintarBanner('offline: borrador encolado localmente');
    return {
      ok: false,
      estado: 'offline-encolado',
      banner: banner(),
      borradorAnteriorIntacto: true,
    };
  }
  if (respuesta.status === 500) {
    pintarBanner('error 500 del servidor: reintentar');
    return { ok: false, estado: 'error500', banner: banner(), borradorAnteriorIntacto: true };
  }
  if (respuesta.status === 429) {
    pintarBanner('demasiadas peticiones (429): pausa y reintento');
    return { ok: false, estado: 'rate429', banner: banner(), borradorAnteriorIntacto: true };
  }
  pintarBanner('borrador enviado');
  return { ok: true, estado: 'guardado', banner: banner(), borradorAnteriorIntacto: true };
}

window.__resilienceHarness = { saveDraft, pushDraft, banner };
