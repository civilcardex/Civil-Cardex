import { ModalShell } from '../shared/ModalShell.tsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import type { ModuloId, Periodo, PuestosPorModulo } from '../../lib/subscriptions/catalog.ts';
import {
  calcularTotalCentavos,
  formatUSD,
  sincronizarPreciosBd,
} from '../../lib/subscriptions/catalog.ts';
import {
  crearCheckout,
  edgePagoNoDesplegada,
} from '../../lib/subscriptions/subscriptionsService.ts';
import { devError } from '../../utils/devError.ts';
import { abrirCheckout, cargarPaddle } from '../../lib/subscriptions/paddleCheckout.ts';

interface Props {
  open: boolean;
  onClose: () => void;
  email?: string;
  modulos: ModuloId[];
  periodo: Periodo;
  /** Puestos por módulo (empresarial); ausente = 1 puesto por módulo. */
  puestos?: PuestosPorModulo;
  /** Importe que mostró /pricing en centavos USD (calculado con el catálogo confirmado). */
  importeEsperadoCentavos?: number;
  /** Modalidad de la compra (individual/empresarial) — el server la revalida contra la BD. */
  modo?: 'individual' | 'empresarial';
  /** Tipo de compra que /pricing detectó ('ampliacion', 'cambio_plan', …) — informativo. */
  tipoCompra?: 'compra' | 'renovacion' | 'ampliacion' | 'cambio_plan';
  ampliacionesEsperadas?: NonNullable<Parameters<typeof crearCheckout>[6]>;
  onCupoCambiado?: () => void;
  /** Aviso de éxito: la orden se creó y Paddle ABRIÓ; entrega la `referencia` para que el
   *  padre la registre como orden viva (banner tras recargar) y limpie el borrador de compra.
   *  Un fallo de pasarela NO lo dispara. Ej: (o) => guardarPagoPendiente(o). */
  onExitoso?: (orden: { referencia: string }) => void;
}

/** Cuerpo de error del edge crear-checkout (ver contratos en su index.ts). */
interface BodyPrecioCambiado {
  error?: string;
  totalCentavos?: number;
  moneda?: string;
}

/** H-02: otra pestaña está creando la transacción → se reintenta solo, 4 × 1,5 s. */
const MAX_REINTENTOS_CREACION = 4;
const ESPERA_REINTENTO_MS = 1500;
const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Lee el cuerpo JSON del error de la edge: FunctionsHttpError real (context Response) o
 *  un error con `context.json()` (fixtures e2e). Un body no-JSON → null. */
async function cuerpoDeError(err: unknown): Promise<BodyPrecioCambiado | null> {
  if (err instanceof FunctionsHttpError) {
    try {
      return (await err.context.json()) as BodyPrecioCambiado;
    } catch {
      return null;
    }
  }
  const contexto = (err as { context?: { json?: () => Promise<unknown> } } | null)?.context;
  if (contexto && typeof contexto.json === 'function') {
    try {
      return (await contexto.json()) as BodyPrecioCambiado;
    } catch {
      return null;
    }
  }
  return null;
}

/** Pide la orden al servidor y la abre en Paddle, enviando el importe que el usuario VIO (catálogo confirmado, en centavos USD).
 *  Si el servidor responde 409 precio_cambiado muestra «$X → $Y» y re-confirma UNA sola vez con el total nuevo; un segundo cambio cae al error genérico.
 *  Ej: 3 puestos de Civil Flow conservan su descuento por volumen. */
export default function CheckoutModal({
  open,
  onClose,
  onExitoso,
  email,
  modulos,
  periodo,
  puestos,
  importeEsperadoCentavos: importeInicial,
  modo,
  tipoCompra,
  ampliacionesEsperadas,
  onCupoCambiado,
}: Props) {
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState(false);
  // H-02: creación incierta (503 creacion_pendiente) → el usuario puede reintentar y la
  // conciliación recupera la transacción huérfana antes de crear otra.
  const [reintentable, setReintentable] = useState(false);
  // 409 precio_cambiado pendiente de confirmación del usuario (lo que vio → lo que vale HOY).
  const [cambioPrecio, setCambioPrecio] = useState<{ visto: number; nuevo: number } | null>(null);
  // Evita pedir dos checkouts si el padre re-renderiza con el modal abierto.
  const pedidoRef = useRef(false);
  // La re-confirmación del 409 es ÚNICA: si el precio volviera a cambiar en plena
  // re-confirmación, cae al error genérico (sin bucles de confirmación).
  const reconfirmadoRef = useRef(false);
  const montado = useRef(false);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const pedir = useCallback(
    async (importeEsperadoCentavos?: number) => {
      setReintentable(false);
      for (let intento = 0; intento <= MAX_REINTENTOS_CREACION; intento += 1) {
        const { data, error: err } = await crearCheckout(
          modulos,
          periodo,
          puestos,
          importeEsperadoCentavos,
          modo,
          tipoCompra,
          ampliacionesEsperadas,
        );
        if (!montado.current) return;
        if (data?.transactionId && data.referencia) {
          try {
            const paddle = await cargarPaddle();
            if (!montado.current) return;
            abrirCheckout(paddle, data.transactionId, data.referencia, email);
            // El checkout ABRIÓ: aquí — y solo aquí — el padre registra la orden y limpia el borrador.
            onExitoso?.({ referencia: data.referencia });
            onClose();
          } catch (e) {
            if (!montado.current) return;
            devError('crear-checkout: Paddle.js:', e);
            setError(true);
            setMensaje(
              'No pudimos abrir Paddle. Verifica la configuración de pagos o inténtalo más tarde.',
            );
          }
          return;
        }
        devError('crear-checkout:', err?.message ?? data);
        // Edges de pago pendientes de deploy (AGENTS.md ACTIVACIÓN paso 3): mientras falten,
        // el guard evita el error crudo del relay ("Function not found" / 404).
        if (edgePagoNoDesplegada(err)) {
          setError(true);
          setMensaje('Los pagos en línea aún no están disponibles. Inténtalo más tarde.');
          return;
        }
        // Con respuesta ≠2xx supabase-js devuelve data=null: el body del error vive en
        // err.context (FunctionsHttpError). Se lee UNA sola vez (Response stream es de un uso).
        const cuerpo = await cuerpoDeError(err);
        if (!montado.current) return;
        // H-02: otra pestaña está creando la transacción → reintenta solo (la reserva
        // fresca dura < 60 s; 4 × 1,5 s cubren el fetch de 20 s en el caso normal).
        if (cuerpo?.error === 'creacion_en_curso' && intento < MAX_REINTENTOS_CREACION) {
          await esperar(ESPERA_REINTENTO_MS);
          if (!montado.current) return;
          continue;
        }
        // H-02: la creación quedó incierta (red murió sin respuesta). Reintentar dispara
        // la conciliación en el edge antes de crear otra transacción.
        if (cuerpo?.error === 'creacion_pendiente') {
          setError(true);
          setReintentable(true);
          setMensaje(
            'Estamos confirmando el pago anterior. Reintenta en unos segundos para no duplicarlo.',
          );
          return;
        }
        // 409 precio_cambiado: el precio real cambió respecto a lo que el usuario vio — refresca
        // el catálogo y pregunta UNA sola vez ("Confirmar y continuar" reintenta con el total nuevo).
        if (cuerpo?.error === 'precio_cambiado' && typeof cuerpo.totalCentavos === 'number') {
          void sincronizarPreciosBd();
          const visto = importeEsperadoCentavos ?? calcularTotalCentavos(modulos, periodo, puestos);
          setError(true);
          if (!reconfirmadoRef.current) {
            reconfirmadoRef.current = true;
            setCambioPrecio({ visto, nuevo: cuerpo.totalCentavos });
            setMensaje(
              `El precio cambió: ${formatUSD(visto)} → ${formatUSD(cuerpo.totalCentavos)}. Confirma para continuar.`,
            );
          } else {
            setCambioPrecio(null);
            setMensaje(
              `El precio volvió a cambiar (${formatUSD(cuerpo.totalCentavos)}). Cierra este aviso para revisar el precio vigente antes de reintentar.`,
            );
          }
          return;
        }
        setError(true);
        let especifico = '';
        if (cuerpo?.error === 'ampliacion_cambiada') {
          onCupoCambiado?.();
          especifico =
            'Cambió el cupo o la fecha de la ampliación. Cierra este aviso y confirma el resumen actualizado.';
        } else if (cuerpo?.error === 'suscripciones_deshabilitadas') {
          especifico = 'Las suscripciones no están activadas aún.';
        } else if (cuerpo?.error === 'demasiados_intentos') {
          especifico = 'Demasiados intentos en la última hora. Espera unos minutos.';
        } else if (cuerpo?.error === 'venta_manual') {
          especifico = 'Para 25 o más puestos la venta es directa: contáctanos.';
        }
        setMensaje(
          especifico ||
            'La pasarela de pago no está configurada aún o rechazó la compra. Inténtalo más tarde.',
        );
        return;
      }
    },
    [
      modulos,
      periodo,
      puestos,
      email,
      modo,
      tipoCompra,
      ampliacionesEsperadas,
      onClose,
      onExitoso,
      onCupoCambiado,
    ],
  );

  useEffect(() => {
    // Al cerrar libera los guards; al abrir pide el checkout UNA sola vez.
    if (!open) {
      pedidoRef.current = false;
      reconfirmadoRef.current = false;
      return;
    }
    if (pedidoRef.current) return;
    pedidoRef.current = true;
    const esperado = importeInicial ?? calcularTotalCentavos(modulos, periodo, puestos);
    void pedir(esperado).catch((e: unknown) => {
      if (!montado.current) return;
      devError('crear-checkout:', e);
      setError(true);
      setMensaje('No pudimos preparar tu compra. Inténtalo más tarde.');
    });
  }, [open, pedir, modulos, periodo, puestos, importeInicial, modo, tipoCompra]);

  // Reset del aviso al (re)abrir — patrón de ajuste de estado durante render.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setMensaje('');
      setError(false);
      setCambioPrecio(null);
      setReintentable(false);
    }
  }

  if (!open) return null;
  if (!error) {
    return (
      <p role="status" className="pricing-aviso max-w-4xl mx-auto mt-4 text-center">
        Preparando tu compra en Paddle…
      </p>
    );
  }

  return (
    <ModalShell ariaLabel="Checkout de pago">
      {' '}
      <h3
        style={{
          fontSize: 15,
          fontWeight: 700,
          color: 'var(--on-surface, #e2e2e8)',
          margin: '0 0 4px',
        }}
      >
        Finalizar compra
      </h3>
      <p style={{ fontSize: 13, color: 'var(--on-surface-variant, #9ba8aa)', margin: '0 0 16px' }}>
        {mensaje}
      </p>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        {cambioPrecio && (
          <button
            type="button"
            onClick={() => {
              setCambioPrecio(null);
              setMensaje('');
              setError(false);
              void pedir(cambioPrecio.nuevo).catch((e: unknown) => {
                if (!montado.current) return;
                devError('crear-checkout (reconfirmación):', e);
                setError(true);
                setMensaje('No pudimos preparar tu compra. Inténtalo más tarde.');
              });
            }}
            style={{
              padding: '6px 14px',
              fontSize: 12,
              fontWeight: 600,
              background: '#e8c84a',
              border: 'none',
              borderRadius: 4,
              color: '#161a1e',
              cursor: 'pointer',
            }}
          >
            Confirmar y continuar
          </button>
        )}
        {reintentable && (
          <button
            type="button"
            onClick={() => {
              setMensaje('');
              setError(false);
              void pedir(importeInicial ?? calcularTotalCentavos(modulos, periodo, puestos)).catch(
                (e: unknown) => {
                  if (!montado.current) return;
                  devError('crear-checkout (reintento):', e);
                  setError(true);
                  setMensaje('No pudimos preparar tu compra. Inténtalo más tarde.');
                },
              );
            }}
            style={{
              padding: '6px 14px',
              fontSize: 12,
              fontWeight: 600,
              background: '#e8c84a',
              border: 'none',
              borderRadius: 4,
              color: '#161a1e',
              cursor: 'pointer',
            }}
          >
            Reintentar
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          style={{
            padding: '6px 14px',
            fontSize: 12,
            fontWeight: 600,
            background: 'transparent',
            border: '1px solid var(--outline-variant, #3a3a44)',
            borderRadius: 4,
            color: 'var(--on-surface, #e2e2e8)',
            cursor: 'pointer',
          }}
        >
          Cerrar
        </button>
      </div>
    </ModalShell>
  );
}
