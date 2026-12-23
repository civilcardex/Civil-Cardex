import { Link } from 'react-router';
import { usePageMeta } from '../hooks/usePageMeta.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { SUSCRIPCIONES_ACTIVAS } from '../lib/subscriptions/catalog.ts';
import type { EquipoSuscripcion, MiembroEquipo } from '../lib/subscriptions/companyService.ts';
import type { SuscripcionRow } from '../lib/subscriptions/subscriptionsService.ts';
import { useSuscripciones } from '../hooks/useSubscriptions.ts';
import { PanelSuscripcion } from './company/SubscriptionPanel.tsx';

function miembroEjemplo(user_id: string, email: string, puede_editar: boolean): MiembroEquipo {
  return { user_id, email, puede_editar, asignado_en: '', tiene_asiento: true };
}

const fechaEjemplo = new Date(Date.now() + 86_400_000 * 300).toISOString();
const EJEMPLOS: { sus: SuscripcionRow; equipo: EquipoSuscripcion }[] = [
  {
    sus: { id: -1, modulo: 'flow', periodo: 'anual', estado: 'activa', fecha_fin: fechaEjemplo },
    equipo: {
      cupo: 5,
      fecha_fin: fechaEjemplo,
      fin_ampliacion: null,
      miembros: [
        miembroEjemplo('u1', 'ana@constructora.com', true),
        miembroEjemplo('u2', 'luis@constructora.com', false),
      ],
    },
  },
  {
    sus: {
      id: -2,
      modulo: 'manage',
      periodo: 'semestral',
      estado: 'activa',
      fecha_fin: fechaEjemplo,
    },
    equipo: {
      cupo: 2,
      fecha_fin: fechaEjemplo,
      fin_ampliacion: null,
      miembros: [miembroEjemplo('u3', 'maria@constructora.com', true)],
    },
  },
];

/** Página del titular que lista sus suscripciones (un panel por módulo) para repartir puestos por correo a personas con cuenta registrada y elegir quién puede editar.
 *  Ej: con las suscripciones desactivadas muestra 2 paneles de ejemplo (Civil Flow y Civil Manager) en vez de datos reales. */
export default function CompanyPage() {
  usePageMeta(
    'Equipo',
    'Administra los puestos y permisos de tus planes empresariales CivilCardex.',
  );
  const { user } = useAuth();
  const { rows, loading, errorFilas, reintentar } = useSuscripciones();
  const planes = user ? rows.filter((r) => r.user_id === user.id) : [];

  return (
    <div className="container mx-auto px-6 py-10 company-wrap">
      <h1 className="company-title">Equipo</h1>
      <p className="company-lead company-lead-real">
        Asigna puestos por correo a personas con cuenta registrada y elige quién puede editar.
      </p>
      {!SUSCRIPCIONES_ACTIVAS ? (
        <>
          <p role="status" className="company-aviso-box">
            Vista de ejemplo · Suscripciones desactivadas
          </p>
          <div className="company-grid">
            {EJEMPLOS.map(({ sus, equipo }) => (
              <PanelSuscripcion key={sus.id} sus={sus} ejemplo={equipo} />
            ))}
          </div>
        </>
      ) : loading ? (
        <p role="status" className="company-muted">
          Cargando suscripciones…
        </p>
      ) : errorFilas ? (
        <div className="company-empty-box">
          <p role="alert" className="company-aviso" data-ok="false">
            No pudimos cargar tus suscripciones.
          </p>
          <button type="button" onClick={reintentar} className="company-btn company-cta">
            Reintentar
          </button>
        </div>
      ) : planes.length === 0 ? (
        <div className="company-empty-box">
          <p className="company-muted">Tus suscripciones aparecerán aquí cuando compres un plan.</p>
          <Link to="/pricing" className="company-btn company-cta">
            Ver planes
          </Link>
        </div>
      ) : (
        <div className="company-grid">
          {planes.map((sus) => (
            <PanelSuscripcion
              key={`${user?.id}:${sus.id}`}
              sus={sus}
              titular={user?.email ?? undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
}
