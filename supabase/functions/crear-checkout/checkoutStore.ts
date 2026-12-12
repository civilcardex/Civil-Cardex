import { PADDLE_API_BASE, PADDLE_API_KEY, clienteAdmin } from '../_shared/payment_utils.ts';
import { conciliarPorPaginas, TXNS_POR_PAGINA, type StoreCreacion } from './creacionTransaccion.ts';

type AdminSupabase = ReturnType<typeof clienteAdmin>;

/** Timeout de 20 s por llamada a Paddle: sin respuesta definitiva, la creación queda no definitiva y la reserva pasa a 'incierto' para conciliar en el siguiente intento.
 *  Ej: Paddle no responde en 20 s → aborta y el llamante la trata como no definitiva. */
async function fetchPaddle(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Adaptador de efectos de la creación reservada: RPCs de reserva en la BD + llamadas a Paddle, para que el handler solo orqueste. Ej: dos requests paralelas del mismo intento → la primera reserva y crea; la otra recibe creacion_en_curso. */
export function crearStoreCreacion(deps: {
  admin: AdminSupabase;
  userId: string;
  descripcion: string;
  totalCentavos: number;
}): StoreCreacion {
  const { admin, userId, descripcion, totalCentavos } = deps;
  return {
    reservar: async (ref) => {
      const { data, error } = await admin.rpc('reservar_creacion_transaccion', {
        p_referencia: ref,
      });
      if (error) throw new Error(error.message);
      let reserva: unknown = data;
      if (typeof reserva === 'string') {
        try {
          reserva = JSON.parse(reserva);
        } catch {
          reserva = null;
        }
      }
      if (!reserva || typeof reserva !== 'object' || !('estado' in reserva)) {
        throw new Error('reserva_invalida');
      }
      return reserva as Awaited<ReturnType<StoreCreacion['reservar']>>;
    },
    buscarPorReferencia: async (ref) => {
      const { data, error } = await admin
        .from('app_pagos')
        .select('creacion_en, txn_id')
        .eq('referencia', ref)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ?? null;
    },
    conciliar: async (ref, desdeISO, hastaISO) => {
      // La API de Paddle NO filtra por custom_data: se recorre la ventana created_at página a
      // página y se filtra en el edge por referencia. Cursor validado contra el origen
      // configurado, presupuesto de tiempo y tope de páginas: si no se pudo revisar TODO,
      // 'inconclusa' (jamás se interpreta como ausencia de transacción).
      const url = new URL(`${PADDLE_API_BASE}/transactions`);
      url.searchParams.set('created_at[GTE]', desdeISO);
      url.searchParams.set('created_at[LTE]', hastaISO);
      url.searchParams.set('per_page', String(TXNS_POR_PAGINA));
      return conciliarPorPaginas(ref, url, url.origin, async (u) => {
        let resp: Response;
        try {
          resp = await fetchPaddle(u.toString(), {
            headers: {
              Accept: 'application/json',
              Authorization: `Bearer ${PADDLE_API_KEY}`,
            },
          });
        } catch {
          return null;
        }
        if (!resp.ok) return null;
        return await resp.json().catch(() => null);
      });
    },
    vincular: async (ref, txnId, detalle) => {
      const { error } = await admin.rpc('vincular_creacion_orden', {
        p_referencia: ref,
        p_txn_id: txnId,
        p_detalle: detalle ?? {},
      });
      if (error) throw new Error(error.message);
    },
    liberar: async (ref, estado, detalle) => {
      const { error } = await admin.rpc('liberar_creacion_orden', {
        p_referencia: ref,
        p_estado: estado,
        p_detalle: detalle ?? {},
      });
      if (error) throw new Error(error.message);
    },
    crearTransaccion: async (ref) => {
      try {
        const resp = await fetchPaddle(`${PADDLE_API_BASE}/transactions`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            Authorization: `Bearer ${PADDLE_API_KEY}`,
          },
          body: JSON.stringify({
            currency_code: 'USD',
            items: [
              {
                quantity: 1,
                price: {
                  description: `Suscripción ${descripcion}`,
                  name: descripcion,
                  unit_price: { amount: String(totalCentavos), currency_code: 'USD' },
                  quantity: { minimum: 1, maximum: 1 },
                  tax_mode: 'internal',
                  product: {
                    name: 'CivilCardex',
                    tax_category: 'standard',
                    description: 'Suscripción por módulo al suite de ingeniería CivilCardex.',
                  },
                },
              },
            ],
            custom_data: { referencia: ref, user_id: userId },
          }),
        });
        const data: unknown = await resp.json().catch(() => null);
        if (!resp.ok || !data || typeof data !== 'object') {
          // Paddle CONTESTÓ (4xx/5xx o cuerpo ilegible): rechazo definitivo.
          console.error('crear-checkout: Paddle', resp.status, JSON.stringify(data).slice(0, 400));
          return { ok: false, definitivo: true };
        }
        const transactionId = (data as { data?: { id?: string } }).data?.id ?? '';
        const checkoutUrl =
          (data as { data?: { checkout?: { url?: string } } }).data?.checkout?.url ?? '';
        if (!/^txn_[a-z0-9]{26}$/.test(transactionId)) {
          console.error('crear-checkout: Paddle devolvió un id de transacción inválido');
          return { ok: false, definitivo: true };
        }
        return { ok: true, transactionId, checkoutUrl };
      } catch (e) {
        // SIN respuesta definitiva (timeout/red): la reserva queda 'incierto' y el
        // siguiente intento concilia la posible transacción huérfana.
        console.error(
          'crear-checkout: fetch Paddle sin respuesta:',
          e instanceof Error ? e.message : e,
        );
        return { ok: false, definitivo: false };
      }
    },
  };
}
