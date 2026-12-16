import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CATALOGO, type ModuloId } from '../../lib/subscriptions/catalog.ts';
import { sePuedeDescartar, type PagoGuardado } from '../../lib/subscriptions/pendingPayment.ts';
import {
  dispararRefetchSuscripciones,
  estaActiva,
  fetchSuscripciones,
  fechaVencimiento,
  verificarPago,
} from '../../lib/subscriptions/subscriptionsService.ts';
import { devError } from '../../utils/devError.ts';
import { rutaPerfil } from '../../lib/workspaceRoutes.ts';

/** Estado final de la orden que el dueño del banner debe atender (limpiar URL/storage). */
export type EstadoPagoResuelto = 'aprobado' | 'revision' | 'anulada';

/** Fases visibles del banner: 3 de espera (verificando/agotado/error) y 3 de resolución. */
type Fase = 'verificando' | 'agotado' | 'error' | EstadoPagoResuelto;

/** Línea «Activo hasta …» por módulo para el estado aprobado. */
interface LineaActiva {
  nombre: string;
  texto: string;
}

interface Props {
  /** Referencia de la orden (la que devolvió crear-checkout y trae ?ref=). */
  referencia: string;
  /** Orden guardada localmente (pendingPayment): nombra los módulos en el mensaje aprobado y
   *  habilita «Descartar esta orden» pasadas 24 h. Null si la referencia vino de otro navegador. */
  orden?: PagoGuardado | null;
  /** Tope de intentos del sondeo (default 20 ≈ 5 min a 15 s); pasado el tope el sondeo se
   *  corta y el botón manual «Volver a consultar» lo reinicia. */
  maxIntentos?: number;
  /** Milisegundos entre intentos del sondeo (default 15000). */
  intervaloMs?: number;
  /** Al RESOLVER la orden (aprobado/revisión/anulada): el dueño limpia URL + localStorage.
   *  El banner resuelto sigue visible hasta que el componente se desmonte. */
  onResuelta?: (estado: EstadoPagoResuelto) => void;
  /** CTA «Intentar de nuevo» del estado anulada: relanza el checkout (solo /pricing lo pasa). */
  onReintentar?: () => void;
  /** Al pulsar «Descartar esta orden»: el dueño limpia la orden local y quita el banner. */
  onDescartar?: () => void;
  /** Muestra el enlace «Ir a mi perfil» (WelcomePage). */
  mostrarEnlacePerfil?: boolean;
}

/** Nombre de venta de un módulo para los mensajes. Ej: 'flow' → 'Civil Flow'. */
function nombreModulo(id: ModuloId): string {
  return CATALOGO.find((m) => m.id === id)?.nombre ?? id;
}

/** Tras aprobar, arma «Activo hasta {fecha} (hora de Bogotá)» por módulo de la orden (o de las
 *  suscripciones activas si no se conocen los módulos localmente). Falla en silencio: el
 *  mensaje aprobado base no depende de esto. Ej: → [{nombre:'Civil Flow', texto:'Activo hasta…'}]. */
async function lineasAprobado(
  orden: PagoGuardado | null | undefined,
  cancelado: () => boolean,
): Promise<LineaActiva[]> {
  const filas = await fetchSuscripciones();
  if (cancelado()) return [];
  /* Sin modulos de la orden (referencia de otro navegador): aprobacion generica. Nunca se
   * listan vencimientos de suscripciones que la compra no incluye (A-03). */
  const pedidos = orden?.modulos.length ? orden.modulos : null;
  if (!pedidos) return [];
  const relevantes = filas.filter((r) => estaActiva(r) && pedidos.includes(r.modulo));
  // Un módulo puede tener varias filas (compras repetidas): queda la fecha más lejana.
  const porModulo = new Map<ModuloId, string>();
  for (const r of relevantes) {
    const previa = porModulo.get(r.modulo);
    if (!previa || new Date(r.fecha_fin) > new Date(previa)) porModulo.set(r.modulo, r.fecha_fin);
  }
  return [...porModulo].map(([modulo, fin]) => ({
    nombre: nombreModulo(modulo),
    texto: `Activo hasta ${fechaVencimiento(fin)}`,
  }));
}

const estiloBotonSecundario = {
  padding: '5px 12px',
  fontSize: 11,
  fontWeight: 600,
  background: 'transparent',
  border: '1px solid var(--outline-variant, #3a3a44)',
  borderRadius: 4,
  color: 'var(--on-surface, #e2e2e8)',
  cursor: 'pointer',
} as const;

/** Banner del estado de un pago (compartido por /pricing y /welcome): sondea `verificar-pago` cada 15 s (una consulta en vuelo, tope 20 intentos ≈ 5 min) y distingue pendiente / aprobado con «Activo hasta» / revisión / anulada.
 *  Una respuesta sin estado o un error de conexión es «error» visible y reintentable, nunca «verificando» eterno.
 *  Ej: <EstadoPago referencia={ref} orden={ordenGuardada} onResuelta={limpiar} onReintentar={reabrirCheckout} />. */
export default function EstadoPago({
  referencia,
  orden = null,
  maxIntentos = 20,
  intervaloMs = 15000,
  onResuelta,
  onReintentar,
  onDescartar,
  mostrarEnlacePerfil = false,
}: Props) {
  const [fase, setFase] = useState<Fase>('verificando');
  const [lineas, setLineas] = useState<LineaActiva[]>([]);
  // Ciclo de sondeo: «Volver a consultar» lo reinicia (contador → re-corre el effect).
  const [ciclo, setCiclo] = useState(0);
  // Guard de consulta en vuelo: nunca dos verificar-pago solapados (15 s pueden ser menos
  // que la latencia de la edge). Refs, no estado: el sondeo no debe re-renderizar.
  const enVueloRef = useRef(false);
  const intentosRef = useRef(0);
  // Callbacks del dueño por ref: cambian de identidad en cada render del padre y NO deben
  // reiniciar el ciclo de sondeo.
  const onResueltaRef = useRef(onResuelta);
  const ordenRef = useRef(orden);
  useEffect(() => {
    onResueltaRef.current = onResuelta;
    ordenRef.current = orden;
  });

  useEffect(() => {
    let cancelado = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const estaCancelado = () => cancelado;

    async function resolverAprobado() {
      // El webhook ya activó las filas: la app entera recarga sus suscripciones…
      dispararRefetchSuscripciones();
      // …y el banner anuncia «Activo hasta» por módulo (best-effort).
      const lineasNuevas = await lineasAprobado(ordenRef.current, estaCancelado);
      if (cancelado) return;
      setLineas(lineasNuevas);
      setFase('aprobado');
      onResueltaRef.current?.('aprobado');
    }

    /** Una consulta de sondeo: guarda «en vuelo» para no solapar; `pendiente` sigue sondeando, sin estado/error marca «error» reintentable y al llegar al tope corta (el botón manual reinicia el ciclo). */
    async function consultar() {
      if (cancelado || enVueloRef.current) return;
      enVueloRef.current = true;
      intentosRef.current += 1;
      try {
        const { data, error } = await verificarPago(referencia);
        if (cancelado) return;
        if (error) devError('verificar-pago:', error.message);
        if (data?.estado === 'aprobado' || data?.aprobado === true) {
          await resolverAprobado();
          return;
        }
        if (data?.estado === 'revision') {
          setFase('revision');
          onResueltaRef.current?.('revision');
          return;
        }
        if (data?.estado === 'anulada') {
          setFase('anulada');
          onResueltaRef.current?.('anulada');
          return;
        }
        if (data?.estado === 'pendiente') {
          // Webhook aún en vuelo (normal, tarda segundos): se sigue sondeando.
          setFase('verificando');
        } else {
          // Respuesta SIN estado (fallo de lectura, no-propietario, edge sin deployar) o
          // error de red: ERROR visible y reintentable — no «verificando» eterno. El sondeo
          // sigue hasta el tope por si el fallo es transitorio.
          setFase('error');
        }
      } catch (e) {
        if (cancelado) return;
        devError('EstadoPago (consulta):', e);
        setFase('error');
      } finally {
        enVueloRef.current = false;
      }
      if (cancelado) return;
      if (intentosRef.current >= maxIntentos) {
        // Tope de intentos: el sondeo se corta; el botón manual lo reinicia desde 0.
        setFase((f) => (f === 'verificando' ? 'agotado' : f));
        return;
      }
      timer = setTimeout(() => {
        void consultar();
      }, intervaloMs);
    }

    void consultar();
    return () => {
      cancelado = true;
      if (timer) clearTimeout(timer);
      enVueloRef.current = false;
    };
  }, [referencia, ciclo, maxIntentos, intervaloMs]);

  // La orden puede conocerse DESPUÉS de resolver (la sesión se hidrata más lento que el
  // sondeo): sin sus módulos las líneas quedaron vacías; al llegar se recalculan una vez.
  useEffect(() => {
    if (fase !== 'aprobado' || lineas.length > 0 || !orden?.modulos.length) return;
    let cancelado = false;
    void lineasAprobado(orden, () => cancelado).then((nuevas) => {
      if (!cancelado) setLineas(nuevas);
    });
    return () => {
      cancelado = true;
    };
  }, [fase, orden, lineas.length]);

  function volverAConsultar() {
    intentosRef.current = 0;
    setFase('verificando');
    setCiclo((c) => c + 1);
  }

  const esperando = fase === 'verificando' || fase === 'agotado';
  const esError = fase === 'error';
  const puedeDescartar = Boolean(onDescartar && orden && sePuedeDescartar(orden));

  return (
    <section
      data-estado-pago={fase}
      role={esError ? 'alert' : 'status'}
      className="pricing-aviso max-w-4xl mx-auto mb-8 text-center"
      style={
        esError ? { borderColor: '#f43f5e', color: '#fecdd3', background: '#1d1418' } : undefined
      }
    >
      {fase === 'verificando' && (
        <>
          <p>
            <span
              aria-hidden="true"
              className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent align-[-2px] mr-2"
            />
            Verificando tu pago… esta página se actualizará sola.
          </p>
          <p className="text-[12px] text-on-surface-variant mt-1">
            Referencia: <span className="font-medium">{referencia}</span>
          </p>
        </>
      )}
      {fase === 'agotado' && (
        <>
          <p>
            Tu pago sigue en verificación. Si en unos minutos no se refleja, vuelve a consultar o
            escríbenos.
          </p>
          <p className="text-[12px] text-on-surface-variant mt-1">
            Referencia: <span className="font-medium">{referencia}</span>
          </p>
        </>
      )}
      {fase === 'error' && (
        <>
          <p>No pudimos verificar tu pago ahora mismo (fallo de conexión o de la consulta).</p>
          <p className="text-[12px] opacity-80 mt-1">
            Referencia: <span className="font-medium">{referencia}</span>
          </p>
        </>
      )}
      {fase === 'aprobado' && (
        <>
          <p>¡Pago aprobado! Tu suscripción ya está activa.</p>
          {lineas.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-[13px]" style={{ listStyle: 'none', padding: 0 }}>
              {lineas.map((l) => (
                <li key={l.nombre}>
                  <span className="font-medium">{l.nombre}</span>: {l.texto}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {fase === 'revision' && (
        <p>Tu pago quedó en revisión (el monto no coincidió). Escríbenos y lo activamos a mano.</p>
      )}
      {fase === 'anulada' && (
        <p>
          La orden quedó anulada y no se realizó ningún cobro. Puedes intentarlo de nuevo cuando
          quieras.
        </p>
      )}

      <div className="flex items-center justify-center gap-2 mt-3 flex-wrap">
        {(esperando || esError) && (
          <button type="button" onClick={volverAConsultar} style={estiloBotonSecundario}>
            Volver a consultar
          </button>
        )}
        {fase === 'anulada' && onReintentar && (
          <button
            type="button"
            onClick={onReintentar}
            style={{
              padding: '5px 14px',
              fontSize: 11,
              fontWeight: 700,
              background: '#e8c84a',
              border: 'none',
              borderRadius: 4,
              color: '#161a1e',
              cursor: 'pointer',
            }}
          >
            Intentar de nuevo
          </button>
        )}
        {puedeDescartar && (
          <button type="button" onClick={onDescartar} style={estiloBotonSecundario}>
            Descartar esta orden
          </button>
        )}
        {mostrarEnlacePerfil && (
          <Link to={rutaPerfil()} className="text-[12px] text-primary hover:underline px-2 py-1.5">
            Ir a mi perfil
          </Link>
        )}
      </div>
    </section>
  );
}
