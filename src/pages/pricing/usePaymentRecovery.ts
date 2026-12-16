// Identidad y recuperación de la ORDEN de pago viva en /pricing (M-07, auditoría 2026-12-11):
// la referencia efectiva sale del enlace (?ref=) o de la orden guardada, y una referencia
// nueva se adopta SIN heredar módulos ni período de otra orden de la misma cuenta.
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  guardarPagoPendiente,
  leerPagoPendiente,
  limpiarPagoPendiente,
  type PagoGuardado,
} from '../../lib/subscriptions/pendingPayment.ts';

/** Identidad de la orden de pago viva en /pricing: sigue la referencia del enlace (?ref=) o la orden guardada de la cuenta, sin heredar módulos ni período de otra orden.
 *  La verdad del estado la comprueba el servidor al verificar el pago; si la sesión aún hidrata, no adopta nada.
 *  Ej: /pricing?ref=REF-42 con la orden REF-41 guardada → pasa a REF-42 con módulos desconocidos ([]). */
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
  const [refSinUrl, setRefSinUrl] = useState<string | null>(() => ordenActual?.referencia ?? null);
  // H-08: AuthContext arranca con user=null/loading=true e hidrata ASÍNCRONO; la lectura
  // inicial de arriba corre con la clave global. Cuando la sesión se resuelve (o cambia
  // la cuenta) se RELEE la orden de ESA cuenta antes de pintar efectos, para que ni
  // `ordenActual` ni la adopción de ?ref= queden ancladas a la clave global (patrón de
  // ajuste de estado durante render del repo: sin cascada de effects).
  const [cuentaPrevia, setCuentaPrevia] = useState(userId);
  const [cargandoPrevio, setCargandoPrevio] = useState(authLoading);
  // Referencia ya RESUELTA en esta montada: si resolvió antes de conocer la cuenta, su
  // limpieza cayó sobre la clave base; al hidratar la sesión se limpia la clave por cuenta.
  const resueltaRef = useRef<string | null>(null);
  // Adopción de ?ref= cerrada en este montaje (escritura FALLIDA, o referencia ya resuelta/
  // descartada): sin este guard, releer la orden previa (objeto nuevo) re-dispara el efecto
  // en bucle y, tras descartar, la adopción re-escribiría la orden descartada sobre otra nueva.
  const adopcionCerradaRef = useRef<string | null>(null);
  if (!authLoading && (cargandoPrevio || userId !== cuentaPrevia)) {
    setCargandoPrevio(false);
    setCuentaPrevia(userId);
    const leida = leerPagoPendiente(undefined, userId);
    setOrdenActual(leida);
    setRefSinUrl(leida?.referencia ?? null);
  }
  // Si la orden resolvió ANTES de conocer la cuenta, su limpieza cayó sobre la clave
  // base: al conocerla (hidratación o cambio de cuenta) se limpia también la suya.
  useEffect(() => {
    const resuelta = resueltaRef.current;
    if (resuelta && ordenActual?.referencia === resuelta) {
      limpiarPagoPendiente(userId, resuelta);
    }
  }, [ordenActual, userId]);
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
    const intento = `${userId ?? ''}|${refUrl}`;
    if (adopcionCerradaRef.current === intento) return;
    let ignorar = false;
    void (async () => {
      await Promise.resolve();
      if (ignorar) return;
      const guardo = guardarPagoPendiente(
        { referencia: refUrl, modulos: [], periodo: 'mensual' },
        userId,
      );
      if (!guardo) {
        // Escritura fallida (cuota/bloqueo): no releer la orden previa ni reintentar en bucle;
        // ordenActual queda null para no atribuir sus módulos a esta referencia.
        adopcionCerradaRef.current = intento;
        setOrdenActual(null);
        return;
      }
      const leida = leerPagoPendiente(Date.now(), userId);
      if (leida?.referencia !== refUrl) {
        // Otra pestaña pisó la clave entre guardar y leer: sus módulos no son de esta orden.
        adopcionCerradaRef.current = intento;
        setOrdenActual(null);
        return;
      }
      setOrdenActual(leida);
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

  // Decisión: `ordenActual` sigue en memoria (el mensaje aprobado los nombra y «Intentar de
  // nuevo» de una anulada la reusa); la referencia vive en `refSinUrl` y se pierde solo al desmontar.
  /** Al resolverse la orden (aprobado/revisión/anulada): limpia la orden local SOLO si sigue siendo esta referencia (otra pestaña pudo guardar otra) y el ?ref= del enlace, conservando la referencia para que el banner siga visible.
   *  Ej: aprobado → el banner sigue nombrando sus módulos tras quitar el ?ref=. */
  const alResolverOrden = (): void => {
    resueltaRef.current = refPagoActiva;
    if (refPagoActiva) {
      adopcionCerradaRef.current = `${userId ?? ''}|${refPagoActiva}`;
      limpiarPagoPendiente(userId, refPagoActiva);
    }
    setRefSinUrl(refPagoActiva);
    if (searchParams.has('ref')) navigate('/pricing', { replace: true });
  };

  /** Descarte manual del banner (solo se ofrece pasadas 24 h sin resolver): quita la orden
   *  local y el banner; la fila real sigue en app_pagos visible en «Mis pagos» del perfil. */
  const alDescartarOrden = (): void => {
    if (refPagoActiva) {
      adopcionCerradaRef.current = `${userId ?? ''}|${refPagoActiva}`;
      limpiarPagoPendiente(userId, refPagoActiva);
    }
    setOrdenActual(null);
    setRefSinUrl(null);
    if (searchParams.has('ref')) navigate('/pricing', { replace: true });
  };

  return { refPagoActiva, ordenActual, alAbrirCheckout, alResolverOrden, alDescartarOrden };
}
