import { useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../../context/AuthContext.tsx';
import { PUESTOS_TOPE_AUTOMATICO, type ModuloId } from '../../lib/subscriptions/catalog.ts';
import {
  guardarPedidoPendiente,
  type PedidoPendiente,
} from '../../lib/subscriptions/pendingOrder.ts';
import type { EfectivosSeleccion } from './usePricingDraft.ts';

type Acceso = 'login' | 'register';

/** La selección viaja en el fragmento, sin importes ni credenciales. Ej: #pedido=login&…&flow=3. */
export function rutaPedido(
  acceso: Acceso,
  seleccion: EfectivosSeleccion,
  tipo: PedidoPendiente['tipo'],
) {
  const { periodoEfectivo, modo, seleccionEfectiva, puestos } = seleccion;
  const params = new URLSearchParams({ pedido: acceso, periodo: periodoEfectivo, modo, tipo });
  for (const id of seleccionEfectiva)
    params.set(id, String(modo === 'individual' ? 1 : puestos[id]));
  return '/pricing#' + params;
}

/** Solo admite elecciones vendibles. La cotización y los permisos se recalculan en app. */
export function interpretarPedido(hash: string) {
  const params = new URLSearchParams(hash.slice(1));
  const acceso = params.get('pedido');
  const periodo = params.get('periodo');
  const modo = params.get('modo');
  const tipo = params.get('tipo');
  if (acceso !== 'login' && acceso !== 'register') return null;
  if (periodo !== 'mensual' && periodo !== 'semestral' && periodo !== 'anual') return null;
  if (modo !== 'individual' && modo !== 'empresarial') return null;
  if (tipo !== 'nueva' && tipo !== 'renovacion') return null;
  const modulos: ModuloId[] = [];
  const puestos: Partial<Record<ModuloId, number>> = {};
  let total = 0;
  for (const [id, valor] of params) {
    if (params.getAll(id).length !== 1) return null;
    if (['pedido', 'periodo', 'modo', 'tipo'].includes(id)) continue;
    if (id !== 'flow' && id !== 'manage') return null;
    if (!/^[1-9]\d?$/.test(valor) || (modo === 'individual' && valor !== '1')) return null;
    modulos.push(id);
    puestos[id] = Number(valor);
    total += Number(valor);
  }
  if (!total || total > PUESTOS_TOPE_AUTOMATICO) return null;
  const pedido: Omit<PedidoPendiente, 'guardadoEn'> = {
    modulos,
    periodo,
    modo,
    tipo,
    ...(modo === 'empresarial' ? { puestos } : {}),
  };
  return { acceso, pedido };
}

/** Guarda en el origen de app antes del acceso, para que login y registro recuperen la selección. */
export function OrderHandoff({ hash }: { hash: string }) {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const datos = useMemo(() => interpretarPedido(hash), [hash]);
  useEffect(() => {
    if (loading || !datos) return;
    if (!guardarPedidoPendiente(datos.pedido)) {
      navigate('/pricing#pedido=error', { replace: true });
      return;
    }
    navigate(user ? '/pricing' : '/' + datos.acceso, { replace: true });
  }, [datos, loading, navigate, user]);
  return !datos ? (
    <p role="alert">
      No pudimos recuperar tu selección. <Link to="/pricing">Revisar planes</Link>
    </p>
  ) : (
    <p role="status">Recuperando tu selección…</p>
  );
}
