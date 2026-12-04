import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../context/AuthContext.tsx';
import { CATALOGO, formatUSD } from '../../lib/subscriptions/catalog.ts';
import { fetchPagos, type PagoRow } from '../../lib/subscriptions/subscriptionsService.ts';

/** Estado legible de una orden para pintar el chip: texto en cristiano + tono. Ej:
 *  'aprobado' → «Aprobado» en verde; 'revision' → «En revisión» en ámbar. */
const ETIQUETAS_ESTADO: Record<
  string,
  { texto: string; color: string; fondo: string; borde: string }
> = {
  pendiente: {
    texto: 'Pendiente',
    color: '#fde68a',
    fondo: 'rgba(245,158,11,0.16)',
    borde: '#f59e0b',
  },
  aprobado: {
    texto: 'Aprobado',
    color: '#a7f3d0',
    fondo: 'rgba(16,185,129,0.16)',
    borde: '#10b981',
  },
  revision: {
    texto: 'En revisión',
    color: '#fde68a',
    fondo: 'rgba(245,158,11,0.16)',
    borde: '#f59e0b',
  },
  anulada: { texto: 'Anulada', color: '#fecdd3', fondo: 'rgba(244,63,94,0.16)', borde: '#f43f5e' },
};

const FORMATO_FECHA = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** Nombre de venta de un id de módulo (los desconocidos se muestran tal cual). Ej: 'flow' → 'Civil Flow'. */
function nombreModulo(id: string): string {
  return CATALOGO.find((m) => m.id === id)?.nombre ?? id;
}

/** Módulos de la orden como arreglo (defensa: el generador de tipos tipa text[] como string). */
function modulosDe(p: PagoRow): string[] {
  return Array.isArray(p.modulos) ? p.modulos : [];
}

/** Importe con moneda explícita: USD usa el formato US$ del catálogo; otra moneda se imprime
 *  sin asumir símbolo. Ej: 25500 USD → 'US$255.00'; 5000 COP → '50.00 COP'. */
function importeLegible(centavos: number, moneda: string): string {
  return moneda === 'USD' ? formatUSD(centavos) : `${(centavos / 100).toFixed(2)} ${moneda}`;
}

/** Chip del estado (mismo estilo que el chip de vencimiento del perfil). */
function ChipEstado({ estado }: { estado: string }) {
  const e = ETIQUETAS_ESTADO[estado] ?? {
    texto: estado,
    color: '#b9caca',
    fondo: 'rgba(120,140,140,0.14)',
    borde: '#3a494a',
  };
  return (
    <span
      className="inline-block px-2 py-0.5 rounded-md uppercase text-[10px] tracking-[0.08em] font-bold"
      style={{ color: e.color, background: e.fondo, border: `1px solid ${e.borde}` }}
    >
      {e.texto}
    </span>
  );
}

/** «Mis pagos» del perfil: las ÓRDENES del usuario (RLS: solo las suyas) con fecha, módulos,
 *  importe y estado legible; las pendientes llevan «Consultar» para seguir el estado en
 *  /pricing?ref=… Ej: un pago cobrado ayer muestra «Aprobado · US$255.00 · Civil Flow». */
export default function PaymentHistory() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [pagos, setPagos] = useState<PagoRow[]>([]);
  const [cargando, setCargando] = useState(true);
  // Reintento manual («Actualizar»): incrementar la clave recarga la lista.
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let ignore = false;
    // Todo el setState ocurre tras el await (regla react-hooks: nada de setState síncrono
    // en el effect). Sin sesión, fetchPagos ni siquiera se llama → sección vacía.
    void (async () => {
      const filas = userId ? await fetchPagos(userId) : [];
      if (!ignore) {
        setPagos(filas);
        setCargando(false);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [userId, recarga]);

  if (!user) return null;

  return (
    <section
      aria-labelledby="mis-pagos-heading"
      className="border border-outline-variant bg-surface-container p-6"
    >
      <div className="flex items-center justify-between gap-4 mb-4">
        <h2
          id="mis-pagos-heading"
          className="text-[11px] font-bold tracking-widest uppercase text-on-surface-variant"
        >
          Mis pagos
        </h2>
        <button
          type="button"
          onClick={() => setRecarga((r) => r + 1)}
          disabled={cargando}
          className="h-7 px-2.5 border border-outline-variant text-on-surface-variant text-[10px] font-bold tracking-wider uppercase cursor-pointer transition-colors hover:bg-surface hover:text-on-surface disabled:opacity-60"
        >
          {cargando ? 'Cargando…' : 'Actualizar'}
        </button>
      </div>
      {!cargando && pagos.length === 0 && (
        <p className="text-[13px] text-on-surface-variant">
          Aún no tienes pagos registrados. Tus compras aparecerán aquí con su estado.
        </p>
      )}
      {cargando && pagos.length === 0 && (
        <p role="status" className="text-[13px] text-on-surface-variant">
          Cargando pagos…
        </p>
      )}
      {pagos.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]" aria-label="Historial de pagos">
            <thead>
              <tr className="text-left text-[10px] uppercase tracking-widest text-on-surface-variant">
                <th scope="col" className="py-2 pr-4 font-bold">
                  Fecha
                </th>
                <th scope="col" className="py-2 pr-4 font-bold">
                  Módulos
                </th>
                <th scope="col" className="py-2 pr-4 font-bold">
                  Importe
                </th>
                <th scope="col" className="py-2 pr-4 font-bold">
                  Estado
                </th>
                <th scope="col" className="py-2 font-bold">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pagos.map((p) => (
                <tr key={p.referencia} className="border-t border-outline-variant">
                  <td className="py-2.5 pr-4 text-on-surface align-middle">
                    {FORMATO_FECHA.format(new Date(p.created_at))}
                  </td>
                  <td className="py-2.5 pr-4 text-on-surface align-middle">
                    {modulosDe(p).map(nombreModulo).join(' + ')}
                    <span className="block text-[11px] text-on-surface-variant">
                      {p.periodo} · {p.referencia}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-on-surface align-middle whitespace-nowrap">
                    {importeLegible(p.monto_centavos, p.moneda)}
                  </td>
                  <td className="py-2.5 pr-4 align-middle">
                    <ChipEstado estado={p.estado} />
                  </td>
                  <td className="py-2.5 align-middle text-right">
                    {p.estado === 'pendiente' && (
                      <Link
                        to={`/pricing?${new URLSearchParams({ ref: p.referencia })}`}
                        className="inline-block px-2.5 py-1 border border-outline-variant text-[10px] font-bold tracking-wider uppercase text-primary hover:underline"
                      >
                        Consultar
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
