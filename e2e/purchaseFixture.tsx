import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { AuthProvider } from '../src/context/AuthContext.tsx';
import CompanyPage from '../src/pages/CompanyPage.tsx';
import PricingPage from '../src/pages/PricingPage.tsx';
import WelcomePage from '../src/pages/WelcomePage.tsx';
import { supabase } from '../src/lib/supabase.ts';
import type { MiembroEquipo } from '../src/lib/subscriptions/companyService.ts';

/** Fixture del RECORRIDO DE COMPRA (e2e/purchaseJourney.spec.ts): la página real de /pricing
 *  (y /welcome) con Supabase de mentira en memoria y Paddle.js simulado — sin red externa ni
 *  cobro. Estado vivo en storage:
 *   · sessionStorage 'fixture-e2e-sesion' = '1' → sesión activa (login simulado);
 *   · sessionStorage 'fixture-e2e-estado-pago' → estado que responde verificar-pago
 *     ('pendiente' por defecto; el spec lo cambia a 'aprobado' cuando el «webhook» entra);
 *   · localStorage: el borrador (civilflow_pedido_pendiente) y la orden viva
 *     (civilflow_pago_pendiente) REALES, que es justo lo que el recorrido prueba.
 *   · window.__e2ePaddleAbierto / __e2eCheckoutPedidos: llamadas capturadas para aserciones. */

declare global {
  interface Window {
    __e2ePaddleAbierto?: Record<string, unknown>;
    __e2eCheckoutPedidos?: unknown[];
    __e2eAsignacionPuesto?: Record<string, unknown>;
    /** H-02: la PRIMERA llamada a crear-checkout responde 409 creacion_en_curso. */
    __e2eCreacionEnCurso?: boolean;
  }
}

const usuario = { id: 'e2e00000-1111-4111-8111-00000000e2e1', email: 'e2e@civilcardex.test' };
const REFERENCIA = 'REF-E2E-1';
const TRANSACTION_ID = 'txn_01e2etest00000000000000000';
const CLAVE_SESION = 'fixture-e2e-sesion';
const CLAVE_ESTADO = 'fixture-e2e-estado-pago';

const haySesion = () => sessionStorage.getItem(CLAVE_SESION) === '1';
const estadoPago = () => sessionStorage.getItem(CLAVE_ESTADO) ?? 'pendiente';
const pruebaEquipo = new URLSearchParams(location.search).get('fixture') === 'equipo';
const cupoEquipo = () => Number(sessionStorage.getItem('fixture-e2e-cupo') ?? 3);
const miembros: MiembroEquipo[] = [];

// app_precios confirmado = literales del catálogo: 2 módulos semestral =
// (15000 + 15000) × (1 − 0.10 base) × (1 − 0.10 adicional) = 24000 centavos (US$240.00).
const PRECIOS = {
  flow: {
    precioMensualCentavos: 2500,
    precioSemestralCentavos: 15000,
    precioAnualCentavos: 30000,
  },
  manage: {
    precioMensualCentavos: 2500,
    precioSemestralCentavos: 15000,
    precioAnualCentavos: 30000,
  },
};
const FECHA_FIN = new Date(Date.now() + 180 * 86_400_000).toISOString();

/** Builder encadenable from().select().eq().order().limit() que resuelve con las filas dadas. */
function consultaCon(filas: Record<string, unknown>[]) {
  const enc: Record<string, unknown> = {};
  enc.select = () => enc;
  enc.eq = () => enc;
  enc.order = () => enc;
  enc.limit = () => enc;
  enc.maybeSingle = async () => ({ data: filas[0] ?? null, error: null });
  const p = Promise.resolve({ data: filas, error: null });
  return Object.assign(enc, {
    then: p.then.bind(p),
    catch: p.catch.bind(p),
    finally: p.finally.bind(p),
  });
}

export async function stubPagosE2e() {
  const sesion = () => ({
    data: { session: haySesion() ? { user: usuario } : null },
    error: null,
  });
  Object.defineProperty(supabase.auth, 'getSession', { value: sesion });
  Object.defineProperty(supabase.auth, 'getUser', {
    value: async () => ({ data: { user: haySesion() ? usuario : null }, error: null }),
  });
  Object.defineProperty(supabase.auth, 'onAuthStateChange', {
    value: () => ({ data: { subscription: { unsubscribe() {} } } }),
  });
  Object.defineProperty(supabase, 'rpc', {
    value: async (nombre: string, args: Record<string, unknown> = {}) => {
      if (nombre === 'obtener_catalogo') return { data: PRECIOS, error: null };
      if (nombre === 'suscripciones_habilitadas') return { data: true, error: null };
      if (nombre === 'mis_accesos') return { data: [], error: null };
      if (nombre === 'equipo_suscripcion' && pruebaEquipo) {
        if (sessionStorage.getItem('fixture-e2e-error-lectura') === '1') {
          sessionStorage.removeItem('fixture-e2e-error-lectura');
          return { data: null, error: { message: 'simulacion_error_lectura' } };
        }
        const cupo = cupoEquipo();
        return {
          data: {
            cupo,
            fecha_fin: FECHA_FIN,
            fin_ampliacion: FECHA_FIN,
            excedentes_desde: cupo === 1 ? '2026-12-03T18:00:00Z' : null,
            miembros: miembros.map((m, i) => ({ ...m, tiene_asiento: i < cupo - 1 })),
          },
          error: null,
        };
      }
      if (nombre === 'asignar_puesto' && pruebaEquipo) {
        window.__e2eAsignacionPuesto = args;
        miembros.push({
          user_id: String(miembros.length + 1),
          email: String(args.p_email),
          puede_editar: args.p_puede_editar === true,
          asignado_en: '2026-12-03T17:00:00Z',
          tiene_asiento: true,
        });
        return { data: null, error: null };
      }
      if (nombre === 'cambiar_permiso_miembro' && pruebaEquipo) {
        return { data: null, error: { message: 'no_autorizado' } };
      }
      return { data: null, error: { message: `rpc no stub: ${nombre}` } };
    },
  });
  Object.defineProperty(supabase, 'from', {
    value: (tabla: string) => {
      const filas =
        tabla === 'app_suscripciones' && haySesion() && pruebaEquipo
          ? [
              {
                id: 1,
                modulo: 'flow',
                periodo: 'mensual',
                estado: 'activa',
                fecha_fin: FECHA_FIN,
                user_id: usuario.id,
                puestos: cupoEquipo(),
              },
            ]
          : tabla === 'app_suscripciones' && haySesion() && estadoPago() === 'aprobado'
            ? [
                {
                  id: 1,
                  modulo: 'flow',
                  periodo: 'semestral',
                  estado: 'activa',
                  fecha_fin: FECHA_FIN,
                },
                {
                  id: 2,
                  modulo: 'manage',
                  periodo: 'semestral',
                  estado: 'activa',
                  fecha_fin: FECHA_FIN,
                },
              ]
            : [];
      return consultaCon(filas);
    },
  });
  Object.defineProperty(supabase, 'functions', {
    value: {
      invoke: async (nombre: string, opciones?: { body?: Record<string, unknown> }) => {
        if (nombre === 'verificar-pago') {
          // Sin sesión la edge responde SIN estado (contrato real: no-propietario/no-auth).
          if (!haySesion()) return { data: { aprobado: false }, error: null };
          const estado = estadoPago();
          const data =
            estado === 'aprobado'
              ? { aprobado: true, estado, entorno: 'sandbox' }
              : estado === 'pendiente'
                ? { aprobado: false, estado, entorno: 'sandbox' }
                : { aprobado: false, estado };
          return { data, error: null };
        }
        if (nombre === 'crear-checkout') {
          window.__e2eCheckoutPedidos = [
            ...(window.__e2eCheckoutPedidos ?? []),
            opciones?.body ?? null,
          ];
          // H-02: la primera petición choca con otra creación en curso; CheckoutModal
          // reintenta solo (4 × 1,5 s) y la segunda ya recibe la transacción.
          if (!window.__e2eCreacionEnCurso) {
            window.__e2eCreacionEnCurso = true;
            return {
              data: null,
              error: {
                message: 'creacion_en_curso',
                context: { json: async () => ({ error: 'creacion_en_curso' }) },
              },
            };
          }
          return {
            data: {
              transactionId: TRANSACTION_ID,
              referencia: REFERENCIA,
              totalCentavos: 24000,
              moneda: 'USD',
            },
            error: null,
          };
        }
        return { data: null, error: { message: `edge no stub: ${nombre}` } };
      },
    },
  });
}

/** Login simulado: levanta la sesión falsa y RECARGA el fixture (la sesión vive en
 *  sessionStorage y el borrador en localStorage — exactamente el caso real del usuario). */
function LoginFalso() {
  return (
    <main style={{ padding: 40 }}>
      <h1>Iniciar sesión (falso)</h1>
      <button
        type="button"
        onClick={() => {
          sessionStorage.setItem(CLAVE_SESION, '1');
          window.location.assign('/e2e/purchase.html');
        }}
      >
        Entrar
      </button>
    </main>
  );
}

await stubPagosE2e();

createRoot(document.getElementById('root')!).render(
  <AuthProvider>
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginFalso />} />
        <Route path="/welcome" element={<WelcomePage />} />
        {/* Comodín ÚNICO para /e2e/purchase.html y /pricing: al resolver la orden, el
            navigate('/pricing') cambia solo el search dentro del MISMO Route — PricingPage no
            se remonta y el banner resuelto sobrevive, igual que en la app real. */}
        {pruebaEquipo && <Route path="/e2e/purchase.html" element={<CompanyPage />} />}
        <Route path="*" element={<PricingPage />} />
      </Routes>
    </BrowserRouter>
  </AuthProvider>,
);
