import { useContext, useState } from 'react';
import { ProjectCreationIntent } from './ProjectCreationIntent.tsx';
import { useNavigate } from 'react-router';
import { usePageMeta } from '../../hooks/usePageMeta.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { ProjectContext } from '../../modules/civilflow/context/ProjectContext.tsx';
import { PlansContext } from '../../modules/civilflow/context/PlansContext.tsx';
import PaymentHistory from '../../components/subscriptions/PaymentHistory.tsx';
import { ConfirmModal } from '../../components/shared/ConfirmModal.tsx';
import { ProjectsSection } from './ProjectsSection.tsx';
import { SUSCRIPCIONES_ACTIVAS, type ModuloId } from '../../lib/subscriptions/catalog.ts';
import { useSuscripciones } from '../../hooks/useSubscriptions.ts';
import SiteFooter from '../../components/landing/SiteFooter.tsx';
import { estaActiva, vigenciaDe } from '../../lib/subscriptions/subscriptionsService.ts';
import { useProfileData } from './useProfileData.ts';
import { useProfileProjects } from './useProfileProjects.ts';
import { useProfileOpening } from './useProfileOpening.ts';
import { useProfileLogout } from './useProfileLogout.ts';
import { ProfileHeader, type ChipVencimiento } from './ProfileHeader.tsx';
import { ProfilePersonalInfo } from './ProfilePersonalInfo.tsx';
import { ProfileDialogs } from './ProfileDialogs.tsx';
import { DeleteAccountZone } from './DeleteAccountZone.tsx';

/** Perfil del usuario: datos de la cuenta, sus suscripciones (módulos y vigencia), gestión de proyectos y acceso a /empresa. */
function ProfilePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const projectCtx = useContext(ProjectContext);
  const plansCtx = useContext(PlansContext);

  const [proyectosOpen, setProyectosOpen] = useState(false);
  const [showModSel, setShowModSel] = useState(false);
  const [moduloElegido, setModuloElegido] = useState<ModuloId | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [cmDeleteConfirm, setCmDeleteConfirm] = useState<string | null>(null);

  const {
    perfil,
    loading,
    saving,
    editField,
    editValue,
    setEditValue,
    editError,
    nombreCompleto,
    handleEditStart,
    handleEditCancel,
    handleEditSave,
    handleEditKeyDown,
  } = useProfileData({ user });

  const {
    proyectos,
    cmProyectos,
    cmNext,
    cmLoadingMore,
    cmMoreError,
    cmListError,
    proyLoading,
    filtroModulo,
    setFiltroModulo,
    loadMoreCm,
    handleDeleteProject,
    handleDeleteCmProyecto,
    reintentar,
  } = useProfileProjects({
    user,
    cerrarConfirmCf: () => setDeleteConfirm(null),
    cerrarConfirmCm: () => setCmDeleteConfirm(null),
  });

  const { errorApertura, openingId, cmOpeningId, openProyecto, openCmProyecto } = useProfileOpening(
    { user, projectCtx, plansCtx, navigate },
  );

  const { confirmLogout, setConfirmLogout, confirmarLogout } = useProfileLogout(navigate);

  const {
    decidido,
    bloqueando: subsBloqueando,
    estadoAcceso: estadoSuscripciones,
    rows: subsRows,
  } = useSuscripciones();

  usePageMeta(
    'Perfil',
    'Gestione su perfil de CivilCardex: datos personales, proyectos activos y configuración de cuenta de ingeniería.',
  );

  // Chip de vencimiento (solo en esta tarjeta): sin polling a propósito — se re-evalúa en
  // cada render igual que RequireModule; la verdad de vencimiento es server-side
  // (acceso_modulo). Solo con sesión y filas reales (rows[] vacío a anónimos mostraría
  // "VENCIDA" falso). Guarda el MÓDULO de la fila relevante: al pulsarlo, /pricing recibe
  // ?modulo=X&tipo=renovacion y siembra la renovación de ESE módulo con su período vigente.
  let chipVencimiento: ChipVencimiento | null = null;
  if (subsBloqueando && estadoSuscripciones === 'verificado' && user && subsRows.length > 0) {
    const activas = subsRows.filter((r) => estaActiva(r));
    if (activas.length === 0) {
      // Todas vencidas: manda la más RECIENTEMENTE vencida (la que el usuario acababa de usar).
      const [últimaVencida] = [...subsRows].sort(
        (a, b) => new Date(b.fecha_fin).getTime() - new Date(a.fecha_fin).getTime(),
      );
      chipVencimiento = {
        tipo: 'rojo',
        texto: 'SUSCRIPCIÓN VENCIDA',
        modulo: últimaVencida.modulo,
      };
    } else {
      // Texto relativo COMPARTIDO con el detalle de suscripciones (H-03): vigenciaDe de la
      // suscripción que antes vence; el chip pinta solo la parte relativa (sin la fecha).
      const [másPróxima] = [...activas].sort(
        (a, b) => new Date(a.fecha_fin).getTime() - new Date(b.fecha_fin).getTime(),
      );
      const { tono, texto } = vigenciaDe(másPróxima);
      if (tono === 'ambar') {
        chipVencimiento = {
          tipo: 'ambar',
          texto: texto.split(' · ')[0],
          modulo: másPróxima.modulo,
        };
      }
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <span className="text-on-surface-variant text-sm">Cargando perfil...</span>
      </div>
    );
  }

  const personJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: nombreCompleto || 'Usuario',
    jobTitle: perfil.profesion || undefined,
    identifier: perfil.matricula || undefined,
    telephone: perfil.telefono || undefined,
    email: user?.email || undefined,
  };

  return (
    /* min-h-full (no screen): el contenedor vive dentro del <main> de Layout que ya mide
     * 100vh − 56px (pt-14) — con screen el mínimo sobrepasa el viewport y garantiza scroll. */
    <div className="flex flex-col flex-1 min-h-full">
      <div className="space-y-6 max-w-[1200px] mx-auto w-full px-4 lg:px-6 flex-1 mt-6">
        <script type="application/ld+json">{JSON.stringify(personJsonLd)}</script>
        {user && decidido && (
          <ProjectCreationIntent
            key={user.id}
            bloqueando={subsBloqueando}
            onAbrir={setModuloElegido}
          />
        )}
        <ProfileDialogs
          modSelOpen={showModSel}
          onCerrarModSel={() => setShowModSel(false)}
          onElegirModulo={(m) => {
            setShowModSel(false);
            setModuloElegido(m);
          }}
          moduloElegido={moduloElegido}
          onCerrarModuloElegido={() => setModuloElegido(null)}
          deleteConfirm={deleteConfirm}
          onCerrarConfirmCf={() => setDeleteConfirm(null)}
          onEliminarCf={handleDeleteProject}
          cmDeleteConfirm={cmDeleteConfirm}
          onCerrarConfirmCm={() => setCmDeleteConfirm(null)}
          onEliminarCm={handleDeleteCmProyecto}
        />
        <ProfileHeader
          nombreCompleto={nombreCompleto}
          profesion={perfil.profesion}
          matricula={perfil.matricula}
          chip={chipVencimiento}
          onRenovar={(modulo) => navigate(`/pricing?modulo=${modulo}&tipo=renovacion`)}
        />

        <div className="grid gap-6 lg:grid-cols-[minmax(300px,340px)_1fr] items-start">
          <ProfilePersonalInfo
            email={user?.email}
            perfil={perfil}
            editField={editField}
            editValue={editValue}
            editError={editError}
            saving={saving}
            onEditStart={handleEditStart}
            onEditCancel={handleEditCancel}
            onEditSave={handleEditSave}
            onEditKeyDown={handleEditKeyDown}
            onEditValueChange={setEditValue}
          />

          <ProjectsSection
            proyectosOpen={proyectosOpen}
            onToggleOpen={() => setProyectosOpen((prev) => !prev)}
            proyectos={proyectos}
            cmProyectos={cmProyectos}
            cmHasMore={cmNext !== null}
            cmLoadingMore={cmLoadingMore}
            cmMoreError={cmMoreError}
            onLoadMoreCm={() => void loadMoreCm()}
            cmListError={cmListError}
            onRetryList={reintentar}
            proyLoading={proyLoading}
            filtroModulo={filtroModulo}
            onFiltroModulo={setFiltroModulo}
            user={user}
            subsRows={subsRows}
            onNuevoSelector={() => setShowModSel(true)}
            errorApertura={errorApertura}
            openingId={openingId}
            cmOpeningId={cmOpeningId}
            onOpenCf={openProyecto}
            onOpenCm={openCmProyecto}
            onDeleteCf={setDeleteConfirm}
            onDeleteCm={setCmDeleteConfirm}
          />
        </div>

        {/* «Mis pagos»: órdenes del usuario (fecha, módulos, importe y estado legible);
            las pendientes enlazan a /pricing?ref=… para seguir la verificación. */}
        {SUSCRIPCIONES_ACTIVAS && <PaymentHistory />}

        {user && <DeleteAccountZone correoUsuario={user?.email ?? ''} />}

        <div className="flex justify-end mb-8">
          <button
            type="button"
            onClick={() => setConfirmLogout(true)}
            className="px-5 py-2 text-xs font-bold tracking-widest uppercase border border-error text-error hover:bg-error hover:text-on-error transition-all"
            style={{ fontFamily: 'Geist, monospace' }}
          >
            Cerrar Sesión
          </button>
        </div>
      </div>

      {confirmLogout && (
        <ConfirmModal
          compactMessage
          title="Cerrar sesión"
          message="¿Salir de tu cuenta? Tus proyectos quedan guardados."
          confirmLabel="Cerrar sesión"
          minWidth={340}
          onClose={() => setConfirmLogout(false)}
          onConfirm={() => void confirmarLogout()}
        />
      )}

      <div className="mt-auto">
        <SiteFooter />
      </div>
    </div>
  );
}

export default ProfilePage;
