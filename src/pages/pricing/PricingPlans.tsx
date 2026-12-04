/**
 * Tarjetas de módulos y resumen de compra de /pricing (modo suscripciones). Las tarjetas son
 * el control de selección completo (role=checkbox); el resumen arma el total con descuentos
 * y el CTA de pago (o el contacto negociado de 25+ puestos, o el enlace "Crear cuenta" del
 * visitante). El estado vive en PricingPage; los precios pintados son los VIGENTES (app_precios
 * confirmado, o el literal de referencia mientras tanto). Ronda compra-tipos: cada módulo con
 * suscripción activa muestra su tipo real (Renovación / Ampliación prorrateada hasta la fecha
 * de fin / Cambio de plan con efecto hoy) y la reducción de cupo exige confirmación explícita.
 * Ej: clic en la tarjeta "CivilFlow" la marca (borde dorado) y el resumen lista su precio.
 */
import { Link } from 'react-router';
import {
  CATALOGO,
  formatUSD,
  precioVigenteDe,
  type ModuloId,
  type ModuloVenta,
  type Periodo,
} from '../../lib/subscriptions/catalog.ts';
import { BENEFICIOS, LOGO, PUESTOS_CAP_STEPPER } from '../pricingData.ts';
import { fechaVencimiento } from '../../lib/subscriptions/subscriptionsService.ts';
import type { DetalleTipoModulo } from '../../../supabase/functions/_shared/purchaseType.ts';

/** Botón +/− del stepper de puestos (mismo estilo para ambos). */
const StepperBtn = ({
  aria,
  onClick,
  children,
}: {
  aria: string;
  onClick: (e: React.MouseEvent) => void;
  children: string;
}) => (
  <button type="button" aria-label={aria} onClick={onClick} className="pr-card-stepper-btn pr-cta">
    {children}
  </button>
);

/** Etiqueta del tipo de compra de un módulo con suscripción activa.
 *  Ej: ampliación con fin 2027-01-05 → «Ampliación (prorrateada hasta 5/1/2027)». */
export function etiquetaTipo(d: DetalleTipoModulo | undefined): string | null {
  if (!d) return null;
  if (d.tipo === 'ampliacion') {
    const hasta = d.fechaFinBase ? fechaVencimiento(d.fechaFinBase) : '';
    return hasta ? `Ampliación (prorrateada hasta ${hasta})` : 'Ampliación (prorrateada)';
  }
  if (d.tipo === 'cambio_plan') return 'Cambio de plan (al confirmar el pago)';
  if (d.tipo === 'renovacion') return 'Renovación';
  return null;
}

/** Tarjeta de un módulo: logo, precio del período, stepper de puestos y beneficios. */
function ModuleCard({
  modulo,
  periodo,
  seleccionado,
  vigencia,
  loading,
  onToggle,
  empresarial,
  puesto,
  onPuestos,
  tipoDetalle,
}: {
  modulo: ModuloVenta;
  periodo: Periodo;
  seleccionado: boolean;
  vigencia?: { fecha_fin: string };
  loading: boolean;
  onToggle: () => void;
  empresarial: boolean;
  puesto: number;
  onPuestos: (n: number) => void;
  tipoDetalle?: DetalleTipoModulo;
}) {
  const precio = precioVigenteDe(modulo, periodo);
  const etiqueta = etiquetaTipo(tipoDetalle);
  return (
    // Tarjeta = control de selección completo (role=checkbox): clic en cualquier parte.
    <div
      role="checkbox"
      aria-checked={seleccionado}
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onToggle();
        }
      }}
      data-selected={seleccionado ? 'true' : 'false'}
      className="pr-card border p-7 flex flex-col cursor-pointer select-none"
    >
      <div className="flex items-start justify-between mb-4">
        <img
          src={LOGO[modulo.id]}
          alt={`Logo ${modulo.nombre}`}
          width={230}
          height={76}
          loading="lazy"
          className="pr-card-logo"
        />
        {/* Check circular (visual — la tarjeta entera es el control) */}
        <span
          aria-hidden="true"
          data-selected={seleccionado ? 'true' : 'false'}
          className="pr-card-check material-symbols-outlined"
        >
          check
        </span>
      </div>
      <h2 className="pr-card-title">{modulo.nombre}</h2>
      <p className="text-sm text-on-surface-variant mt-1">{modulo.descripcion}</p>

      <div className="pr-card-divider" aria-hidden="true" />
      <div className="flex items-baseline gap-2">
        <span className="pr-card-price">{formatUSD(precio)}</span>
        <span className="pr-card-period text-on-surface-variant">
          {periodo === 'mensual' ? '/mes' : periodo === 'semestral' ? '/6 meses' : '/año'}
        </span>
      </div>
      <p className="text-[11px] text-outline">
        pago único del período · renovación manual{empresarial ? ' · precio por puesto' : ''}
      </p>
      {empresarial && (
        <div className="mt-3 inline-flex items-center gap-2">
          <StepperBtn
            aria={`Menos puestos de ${modulo.nombre}`}
            onClick={(e) => {
              e.stopPropagation();
              onPuestos(Math.max(1, puesto - 1));
            }}
          >
            −
          </StepperBtn>
          <span className="pr-card-stepper-value text-[13px] text-on-surface-variant">
            {puesto} {puesto === 1 ? 'puesto' : 'puestos'}
          </span>
          <StepperBtn
            aria={`Más puestos de ${modulo.nombre}`}
            onClick={(e) => {
              e.stopPropagation();
              // Cap por pedido TOTAL (no por módulo): 25+ puestos totales = negociado, lo decide el CTA; puestosDe sanea al leer.
              onPuestos(Math.min(PUESTOS_CAP_STEPPER, puesto + 1));
            }}
          >
            +
          </StepperBtn>
        </div>
      )}

      <ul className="list-reset mt-4 space-y-2">
        {BENEFICIOS[modulo.id].map((f) => (
          <li key={f} className="flex items-start gap-2">
            <span aria-hidden="true" className="pr-card-benefit-icon material-symbols-outlined">
              check_circle
            </span>
            <span className="text-[13px] text-on-surface-variant">{f}</span>
          </li>
        ))}
      </ul>

      {!loading && vigencia && (
        <p className="pr-card-active text-[12px] mt-4 flex items-center gap-1">
          <span aria-hidden="true" className="pr-card-active-icon material-symbols-outlined">
            event_available
          </span>
          Activo hasta {fechaVencimiento(vigencia.fecha_fin)}
        </p>
      )}
      {!loading && seleccionado && etiqueta && (
        <p className="pr-card-tipo text-[12px] mt-1 flex items-center gap-1">
          <span aria-hidden="true" className="pr-card-active-icon material-symbols-outlined">
            autorenew
          </span>
          {etiqueta}
        </p>
      )}
    </div>
  );
}

/** Suscripción vigente de un módulo (para "Activo hasta …"): la resuelve el padre. */
export type VigenteFn = (id: ModuloId) => { fecha_fin: string } | undefined;

/** Props de la grilla de tarjetas. */
export interface PricingPlansProps {
  periodo: Periodo;
  /** Módulos marcados (la selección efectiva URL+usuario que gobierna el resumen). */
  seleccion: Set<ModuloId>;
  loading: boolean;
  toggle: (id: ModuloId) => void;
  /** 'empresarial' muestra el stepper de puestos por tarjeta. */
  empresarial: boolean;
  puestos: Record<ModuloId, number>;
  onPuestos: (id: ModuloId, n: number) => void;
  vigente: VigenteFn;
  /** Clasificación por módulo (tipo de compra real: renovación/ampliación/cambio de plan). */
  tiposPorModulo?: Partial<Record<ModuloId, DetalleTipoModulo>>;
}

/** Grilla de tarjetas de módulo (una por entrada del catálogo). */
export function PricingPlans({
  periodo,
  seleccion,
  loading,
  toggle,
  empresarial,
  puestos,
  onPuestos,
  vigente,
  tiposPorModulo,
}: PricingPlansProps) {
  return (
    <section className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
      {CATALOGO.map((m) => (
        <ModuleCard
          key={m.id}
          modulo={m}
          periodo={periodo}
          seleccionado={seleccion.has(m.id)}
          vigencia={vigente(m.id)}
          loading={loading}
          onToggle={() => toggle(m.id)}
          empresarial={empresarial}
          puesto={puestos[m.id] ?? 1}
          onPuestos={(n) => onPuestos(m.id, n)}
          tipoDetalle={tiposPorModulo?.[m.id]}
        />
      ))}
    </section>
  );
}

/** Props del resumen de compra (total, descuentos y CTA). */
export interface PricingResumenProps {
  seleccion: Set<ModuloId>;
  empresarial: boolean;
  puestos: Record<ModuloId, number>;
  periodo: Periodo;
  /** % de descuento base+acumulativo ya redondeado (0 = sin descuento). */
  descPct: number;
  /** Descuento por volumen (null si no aplica o es negociado). */
  dtoVolumen: number | null;
  totalPuestos: number;
  total: number;
  /** 25+ puestos totales (tope PUESTOS_TOPE_AUTOMATICO=24): el CTA pasa a contacto directo. */
  negociado: boolean;
  hayPago: boolean;
  abriendoCheckout: boolean;
  /** ¿app_precios ya confirmó el precio? Si no, el total es de REFERENCIA: se marca con «≈» y
   *  Pagar se deshabilita — nunca se inicia un cobro contra un precio sin confirmar. */
  preciosConfirmados: boolean;
  /** Guarda el borrador de compra antes de ir a /register (visitante sin sesión). */
  alCrearCuenta: () => void;
  user: { email?: string } | null;
  pagar: () => void;
  vigente: VigenteFn;
  /** Clasificación por módulo (etiquetas de tipo en el desglose de la compra). */
  tiposPorModulo?: Partial<Record<ModuloId, DetalleTipoModulo>>;
  /** Aviso de reducción de cupo (cambio de plan con menos asientos) o null si no aplica.
   *  Mientras no se marque la confirmación, Pagar queda deshabilitado. */
  avisoReduccion?: string | null;
  /** Estado del checkbox «Entiendo el efecto» de la confirmación de reducción. */
  confirmaReduccion?: boolean;
  onConfirmaReduccion?: (v: boolean) => void;
}

/** Resumen de compra: módulos elegidos, descuentos, total y botón de pago. */
export function PricingResumen({
  seleccion,
  empresarial,
  puestos,
  periodo,
  descPct,
  dtoVolumen,
  totalPuestos,
  total,
  negociado,
  hayPago,
  abriendoCheckout,
  preciosConfirmados,
  alCrearCuenta,
  user,
  pagar,
  vigente,
  tiposPorModulo,
  avisoReduccion,
  confirmaReduccion = false,
  onConfirmaReduccion,
}: PricingResumenProps) {
  const conDescuento = descPct > 0;
  const bloqueadoPorPrecio = hayPago && !preciosConfirmados;
  // La reducción de cupo exige confirmación explícita ANTES de pagar (el checkbox habilita).
  const bloqueadoPorReduccion = Boolean(hayPago && avisoReduccion && !confirmaReduccion);
  return (
    <section className="pr-summary max-w-4xl mx-auto mt-8">
      <div className="flex items-center justify-between flex-wrap gap-5">
        <div className="min-w-[220px]">
          <p className="pr-summary-label uppercase">Tu compra</p>
          <div className="mt-2 space-y-1">
            {seleccion.size === 0 ? (
              <p className="text-[14px] text-on-surface-variant">Seleccione uno o ambos módulos.</p>
            ) : (
              [...seleccion].map((id) => (
                <div key={id} className="flex items-center gap-2">
                  <img
                    src={LOGO[id]}
                    alt=""
                    width={18}
                    height={18}
                    loading="lazy"
                    className="pr-summary-logo"
                  />
                  <span className="text-[14px]">
                    {CATALOGO.find((c) => c.id === id)?.nombre}
                    {empresarial && (
                      <span className="text-on-surface-variant">
                        {' '}
                        × {puestos[id] ?? 1} {(puestos[id] ?? 1) === 1 ? 'puesto' : 'puestos'}
                      </span>
                    )}
                    {tiposPorModulo?.[id] && (
                      <span className="pr-summary-tipo text-[12px] text-on-surface-variant">
                        {' '}
                        · {etiquetaTipo(tiposPorModulo[id])}
                      </span>
                    )}
                  </span>
                </div>
              ))
            )}
            {conDescuento && <p className="pr-discount">Descuento (−{descPct}%) aplicado.</p>}
            {dtoVolumen ? (
              <p className="pr-discount">
                Volumen: −{Math.round(dtoVolumen * 100)}% por {totalPuestos} puestos.
              </p>
            ) : null}
            {(['flow', 'manage'] as const)
              .filter((id) => vigente(id))
              .map((id) => (
                <p key={id} className="pr-card-active text-[14px]">
                  {CATALOGO.find((c) => c.id === id)?.nombre} activo hasta{' '}
                  {fechaVencimiento(vigente(id)!.fecha_fin)}
                </p>
              ))}
          </div>
        </div>
        <div className="text-right">
          <div className="flex items-baseline gap-2 justify-end">
            <span className="pr-total">{formatUSD(total)}</span>
            <span className="text-[13px] text-on-surface-variant">
              {periodo === 'mensual' ? '/mes' : periodo === 'semestral' ? '/6 meses' : '/año'}
            </span>
          </div>
          {bloqueadoPorPrecio && (
            <p className="text-[12px] text-outline mt-1">
              ≈ (precio de referencia) — confirmando el precio vigente…
            </p>
          )}
          <p className="text-[13px] text-outline mb-3">renovación manual</p>
          {avisoReduccion && hayPago && (
            <div className="pr-reduccion mt-1 mb-3 text-left" data-testid="aviso-reduccion">
              <p className="text-[12px] text-on-surface-variant">{avisoReduccion}</p>
              <label className="flex items-center gap-2 mt-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={confirmaReduccion}
                  onChange={(e) => onConfirmaReduccion?.(e.target.checked)}
                />
                Entiendo el efecto
              </label>
            </div>
          )}
          {negociado ? (
            <a
              href="mailto:contacto@civilcardex.com?subject=Plan%20empresarial%2025%2B%20puestos"
              className="pr-cta pr-cta-btn pr-cta-buy inline-flex items-center gap-2 uppercase tracking-widest font-bold"
            >
              25+ puestos: contáctenos
              <span aria-hidden="true" className="pr-cta-icon material-symbols-outlined">
                mail
              </span>
            </a>
          ) : (
            <>
              <button
                type="button"
                onClick={pagar}
                disabled={
                  !hayPago || abriendoCheckout || !preciosConfirmados || bloqueadoPorReduccion
                }
                aria-label={
                  user || !hayPago
                    ? undefined
                    : bloqueadoPorPrecio
                      ? 'Esperando confirmación del precio vigente'
                      : 'Inicia sesión para pagar'
                }
                className="pr-cta pr-cta-btn pr-cta-buy inline-flex items-center gap-2 uppercase tracking-widest font-bold"
              >
                {abriendoCheckout
                  ? 'Preparando pago…'
                  : user || !hayPago
                    ? 'Pagar ahora'
                    : 'Inicia sesión y paga'}
                <span aria-hidden="true" className="pr-cta-icon material-symbols-outlined">
                  arrow_forward
                </span>
              </button>
              {!user && hayPago && (
                <p className="mt-2 text-[13px] text-on-surface-variant">
                  ¿Sin cuenta?{' '}
                  <Link
                    to="/register"
                    onClick={alCrearCuenta}
                    className="text-primary font-bold hover:underline"
                  >
                    Crear cuenta
                  </Link>{' '}
                  — tu pedido queda guardado.
                </p>
              )}
            </>
          )}
          <p className="pr-secure flex items-center justify-end gap-1 mt-2 text-[13px]">
            <span aria-hidden="true" className="pr-secure-icon material-symbols-outlined">
              verified_user
            </span>
            Pago seguro con tarjeta · Paddle
          </p>
        </div>
      </div>
    </section>
  );
}
