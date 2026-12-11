/**
 * Identidad y recuperación de la ORDEN de pago viva en /pricing (M-07, auditoría
 * 2026-12-11): la referencia efectiva sale del URL (?ref=) o de la orden guardada, y
 * una referencia nueva se adopta SIN heredar módulos ni período de otra orden de la
 * misma cuenta. La verdad del estado la comprueba el servidor (verificar-pago valida
 * la titularidad); este hook solo sostiene la identidad local.
 * Ej: /pricing?ref=REF-42 con orden guardada de REF-41 → ordenActual pasa a REF-42
 * con módulos desconocidos ([]) y el banner verificado manda.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  guardarPagoPendiente,
  leerPagoPendiente,
  limpiarPagoPendiente,
  type PagoGuardado,
} from '../../lib/subscriptions/pendingPayment.ts';

export function usePaymentRecovery(
  searchParams: URLSearchParams,
  userId: string | null,
  authLoading: boolean,
): {
  /** Referencia que se está siguiendo (URL o guardada). */
  refPagoActiva: string | null;
  /** Orden local de esa referencia (null si no hay o no corresponde). */
  ordenActual: PagoGuardado | null;
  /** Al abrirse el checkout: registra la orden local (con su modo/puestos) como referencia viva. */
  alAbrirCheckout: (p: Omit<PagoGuardado, 'guardadoEn'>) => void;
  /** Al resolverse la orden: limpia storage y el ?ref= del URL; el banner sigue visible. */
  alResolverOrden: () => void;
  /** Descarte manual: quita la orden local y el banner. */
  alDescartarOrden: () => void;
} {
  const navigate = useNavigate();
  const refUrl = searchParams.get('ref');
  const [ordenActual, setOrdenActual] = useState<PagoGuardado | null>(() =>
    leerPagoPendiente(Date.now(), userId),
  );
  const [refSinUrl, setRefSinUrl] = useState<string | null>(
    () => leerPagoPendiente(Date.now(), userId)?.referencia ?? null,
  );
  // H-08: AuthContext arranca con user=null/loading=true e hidrata ASÍNCRONO; la lectura
  // inicial de arriba corre con la clave global. Cuando la sesión se resuelve (o cambia
  // la cuenta) se RELEE la orden de ESA cuenta antes de pintar efectos, para que ni
  // `ordenActual` ni la adopción de ?ref= queden ancladas a la clave global (patrón de
  // ajuste de estado durante render del repo: sin cascada de effects).
  const [cuentaPrevia, setCuentaPrevia] = useState(userId);
  const [cargandoPrevio, setCargandoPrevio] = useState(authLoading);
  if (!authLoading && (cargandoPrevio || userId !== cuentaPrevia)) {
    setCargandoPrevio(false);
    setCuentaPrevia(userId);
    const leida = leerPagoPendiente(undefined, userId);
    setOrdenActual(leida);
    setRefSinUrl(leida?.referencia ?? null);
  }
  const refPagoActiva = refUrl ?? refSinUrl;
  // Adopción de ?ref=: si la referencia del URL es DISTINTA de la orden local (o no hay
  // orden), NO se heredan sus módulos/período: esa orden puede ser de otra compra de la
  // misma cuenta (dos pestañas, dos pedidos) y el banner anunciaría módulos ajenos.
  // Se guarda la referencia con módulos DESCONOCIDOS (vacío) y el estado verificado por
  // el servidor manda; el reintento queda sin CTA hasta reseleccionar el pedido.
  // Misma referencia (vuelta normal de Paddle) → early return: no se pisa nada.
  useEffect(() => {
    // H-08: con la sesión aún cargando, `userId` es null y adoptar aquí escribiría la
    // clave GLOBAL con módulos vacíos, bloqueando luego la lectura de la cuenta real.
    if (authLoading || !refUrl || ordenActual?.referencia === refUrl) return;
    let ignorar = false;
    void (async () => {
      await Promise.resolve();
      if (ignorar) return;
      guardarPagoPendiente({ referencia: refUrl, modulos: [], periodo: 'mensual' }, userId);
      setOrdenActual(leerPagoPendiente(Date.now(), userId));
    })();
    return () => {
      ignorar = true;
    };
  }, [refUrl, ordenActual, userId, authLoading]);

  const alAbrirCheckout = (p: Omit<PagoGuardado, 'guardadoEn'>): void => {
    guardarPagoPendiente(p, userId);
    setOrdenActual(leerPagoPendiente(Date.now(), userId));
    setRefSinUrl(p.referencia);
  };

  /** Al RESOLVER la orden (aprobado/revisión/anulada): se limpia la orden local y el ?ref= del
   *  URL; `ordenActual` SIGUE en memoria (el mensaje aprobado nombra sus módulos y «Intentar
   *  de nuevo» de una anulada la reusa). El banner resuelto sigue visible porque la referencia
   *  se conserva en `refSinUrl` — se pierde solo al desmontar (navegar fuera), igual que
   *  cualquier aviso de resultado. */
  const alResolverOrden = (): void => {
    limpiarPagoPendiente(userId);
    setRefSinUrl(refPagoActiva);
    if (searchParams.has('ref')) navigate('/pricing', { replace: true });
  };

  /** Descarte manual del banner (solo se ofrece pasadas 24 h sin resolver): quita la orden
   *  local y el banner; la fila real sigue en app_pagos visible en «Mis pagos» del perfil. */
  const alDescartarOrden = (): void => {
    limpiarPagoPendiente(userId);
    setOrdenActual(null);
    setRefSinUrl(null);
    if (searchParams.has('ref')) navigate('/pricing', { replace: true });
  };

  return { refPagoActiva, ordenActual, alAbrirCheckout, alResolverOrden, alDescartarOrden };
}
