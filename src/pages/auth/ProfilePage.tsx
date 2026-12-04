import React, { useEffect, useState, useRef, useContext } from 'react';
import { supabase } from '../../lib/supabase';
import { useNavigate } from 'react-router';
import { usePageMeta } from '../../hooks/usePageMeta.ts';
import { devError } from '../../utils/devError.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { ProjectContext } from '../../modules/civilflow/context/ProjectContext.tsx';
import { PlansContext } from '../../modules/civilflow/context/PlansContext.tsx';
import {
  fetchProyectos,
  deleteProyecto,
  type ProyectoRow,
} from '../../modules/civilflow/services/projectsService.ts';
import {
  fetchCmProyectos,
  deleteCmProyecto,
  type CmProyectoRow,
} from '../../modules/civilmanager/services/cmProjectsService.ts';
import {
  getActiveProyectoId,
  setActiveProyectoId,
} from '../../modules/civilflow/services/storageService.ts';
import ProjectCreateDialog from '../../modules/civilflow/components/shared/ProjectCreateDialog.tsx';
import ProjectCreateDialogCM from '../../modules/civilmanager/components/shared/ProjectCreateDialogCM.tsx';
import ModuleSelectDialog from '../../components/subscriptions/ModuleSelectDialog.tsx';
import BillingPortalButton from '../../components/subscriptions/BillingPortalButton.tsx';
import PaymentHistory from '../../components/subscriptions/PaymentHistory.tsx';
import { leerDetalleAcceso } from '../../lib/subscriptions/accessState.ts';
import { ConfirmModal } from '../../components/shared/ConfirmModal.tsx';
import { ProjectsSection } from './ProjectsSection.tsx';
import { abrirProyectoCf } from './workspaceHandoff.ts';
import { SUSCRIPCIONES_ACTIVAS, type ModuloId } from '../../lib/subscriptions/catalog.ts';
import { useSuscripciones } from '../../hooks/useSubscriptions.ts';
import SiteFooter from '../../components/landing/SiteFooter.tsx';
import { estaActiva, vigenciaDe } from '../../lib/subscriptions/subscriptionsService.ts';
import { fetchPerfil as traerPerfil, savePerfil } from '../../lib/profile/profileService.ts';
import { clearLocalWorkspace } from '../../modules/civilflow/services/workspaceReset.ts';

const campos = [
  { key: 'nombre', label: 'Nombre' },
  { key: 'apellido', label: 'Apellido' },
  { key: 'profesion', label: 'Profesión' },
  { key: 'matricula', label: 'Matrícula Profesional' },
  { key: 'telefono', label: 'Teléfono' },
];

/** Iniciales para el avatar del header (2 palabras máx). */
function inicialesDe(nombre: string): string {
  return (
    nombre
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || '??'
  );
}

// fechaCorta y ProyectoCard viven en hermanos (ProfilePage.tsx / ProjectCard.tsx).

/** Perfil del usuario: datos de la cuenta, sus suscripciones (módulos y vigencia), gestión de proyectos y acceso a /empresa. */
function ProfilePage() {
  const { user } = useAuth();
  const [perfil, setPerfil] = useState({
    nombre: '',
    apellido: '',
    profesion: '',
    matricula: '',
    telefono: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [editField, setEditField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  /** Error del guardado inline: con error se mantiene el editor abierto para no perder el borrador. */
  const [editError, setEditError] = useState<string | null>(null);
  const [proyectosOpen, setProyectosOpen] = useState(false);
  const [proyectos, setProyectos] = useState<ProyectoRow[]>([]);
  const [cmProyectos, setCmProyectos] = useState<CmProyectoRow[]>([]);
  const [cmNext, setCmNext] = useState<CmProyectoRow | null>(null);
  const [cmLoadingMore, setCmLoadingMore] = useState(false);
  const [cmMoreError, setCmMoreError] = useState(false);
  const cmPageScope = useRef<AbortController | null>(null);
  const [cmListError, setCmListError] = useState(false);
  const [proyRetry, setProyRetry] = useState(0);
  const [filtroModulo, setFiltroModulo] = useState<'todos' | 'cf' | 'cm'>('todos');
  const [proyLoading, setProyLoading] = useState(false);
  const [showModSel, setShowModSel] = useState(false);
  const {
    bloqueando: subsBloqueando,
    estadoAcceso: estadoSuscripciones,
    rows: subsRows,
  } = useSuscripciones();
  const [moduloElegido, setModuloElegido] = useState<ModuloId | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [cmDeleteConfirm, setCmDeleteConfirm] = useState<string | null>(null);
  const [errorApertura, setErrorApertura] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [cmOpeningId, setCmOpeningId] = useState<string | null>(null);
  const userIdRef = useRef<string | null>(null);

  const navigate = useNavigate();
  const projectCtx = useContext(ProjectContext);
  const plansCtx = useContext(PlansContext);

  async function comprobarApertura(modulo: ModuloId, proyectoId: string): Promise<boolean> {
    setErrorApertura(null);
    if (!SUSCRIPCIONES_ACTIVAS) return true;
    const acceso = await leerDetalleAcceso({ modulo, proyectoId }, user?.id);
    if (!acceso) {
      setErrorApertura('No pudimos comprobar el acceso. Intenta abrir el proyecto de nuevo.');
      return false;
    }
    if (acceso.proyecto?.puede_leer) return true;
    setErrorApertura('El proyecto ya no está disponible para tu cuenta.');
    return false;
  }

  async function openProyecto(proy: ProyectoRow) {
    // Guard de apertura concurrente (CF o CM): dos openProyecto intercalan el hand-off
    // de storage y dejan mezcla de dos proyectos; respaldo del disabled por blocked.
    if (openingId != null || cmOpeningId != null) return;
    setOpeningId(proy.id);
    // La secuencia de traspaso (pausar cloud-sync → cargar → reset → hand-off → navegar)
    // vive en workspaceHandoff.ts; el resume va en su finally.
    try {
      if (!(await comprobarApertura('flow', proy.id))) return;
      await abrirProyectoCf({
        proy,
        projectCtx,
        plansCtx,
        navigate,
        onError: setErrorApertura,
      });
    } finally {
      setOpeningId(null);
    }
  }

  usePageMeta(
    'Perfil',
    'Gestione su perfil de CivilCardex: datos personales, proyectos activos y configuración de cuenta de ingeniería.',
  );
  // Fetch-on-mount from Supabase — a legitimate external-system sync, not state
  // derivable from props/state already available during render.

  useEffect(() => {
    let ignore = false;
    async function fetchPerfil() {
      if (!supabase || !user) {
        setLoading(false);
        return;
      }
      try {
        userIdRef.current = user.id;
        // 401 con JWT vencido/futuro (reloj desfasado o token justo expirado): un refresh
        // de sesión + un reintento lo resuelve sin mostrar error (orig. usuario consola).
        const queryPerfil = () => traerPerfil(user.id);
        let { data, error } = await queryPerfil();
        if (error && (error as unknown as { status?: number }).status === 401) {
          try {
            await supabase.auth.refreshSession();
          } catch {
            /* ignore */
          }
          ({ data, error } = await queryPerfil());
        }
        if (ignore) return;
        if (error) {
          devError('Error cargando perfil:', error.message);
          return;
        }
        if (data) {
          setPerfil({
            nombre: data.nombre || '',
            apellido: data.apellido || '',
            profesion: data.profesion || '',
            matricula: data.matricula || '',
            telefono: data.telefono || '',
          });
        }
      } catch (err) {
        if (!ignore) devError('Error:', err);
      } finally {
        if (!ignore) setLoading(false);
      }
    }
    fetchPerfil();
    return () => {
      ignore = true;
    };
  }, [user]);
  // Fetch-on-mount from Supabase — loads as soon as the profile page opens, not when the
  // "Proyectos" accordion is expanded, so the list is already there (no loading flash) by the
  // time the user clicks to expand it. Ahora trae CF + CM en paralelo.

  useEffect(() => {
    let ignore = false;
    const scope = new AbortController();
    cmPageScope.current = scope;
    async function loadProyectos() {
      setProyLoading(true);
      setCmLoadingMore(false);
      setCmMoreError(false);
      setCmNext(null);
      setCmProyectos([]);
      try {
        const [cf, cm] = await Promise.allSettled([fetchProyectos(), fetchCmProyectos()]);
        if (!ignore) {
          if (cf.status === 'fulfilled') setProyectos(cf.value);
          if (cm.status === 'fulfilled') {
            setCmProyectos(cm.value.rows);
            setCmNext(cm.value.next);
          } else devError('No se pudieron cargar los proyectos de CivilManager:', cm.reason);
          setCmListError(cm.status === 'rejected');
        }
      } finally {
        if (!ignore) setProyLoading(false);
      }
    }
    loadProyectos();
    return () => {
      ignore = true;
      scope.abort();
    };
  }, [proyRetry, user?.id]);

  async function loadMoreCm() {
    const scope = cmPageScope.current;
    if (!cmNext || cmLoadingMore || !scope || scope.signal.aborted) return;
    setCmLoadingMore(true);
    setCmMoreError(false);
    try {
      const page = await fetchCmProyectos(cmNext);
      if (scope.signal.aborted) return;
      setCmProyectos((prev) => {
        const existing = new Set(prev.map((project) => project.id));
        return [...prev, ...page.rows.filter((project) => !existing.has(project.id))];
      });
      setCmNext(page.next);
    } catch {
      if (!scope.signal.aborted) setCmMoreError(true);
    } finally {
      if (!scope.signal.aborted) setCmLoadingMore(false);
    }
  }

  function handleEditStart(field: string) {
    setEditError(null);
    setEditField(field);
    setEditValue((perfil as Record<string, string>)[field] || '');
  }

  function handleEditCancel() {
    setEditField(null);
    setEditValue('');
    setEditError(null);
  }

  async function handleEditSave(field: string) {
    if (editValue === (perfil as Record<string, string>)[field]) {
      handleEditCancel();
      return;
    }
    setSaving(field);
    setEditError(null);
    let guardado = false;
    try {
      // save_perfil (RPC SECURITY DEFINER) hace upsert del CONJUNTO editable completo —
      // hay que mandar el perfil entero o los campos omitidos se rescriben a NULL.
      const { error } = await savePerfil({
        ...perfil,
        email: user?.email,
        [field]: editValue,
      });
      if (error) {
        devError('Error guardando:', error.message);
        setEditError(error.message || 'No se pudo guardar. Intenta de nuevo.');
        return;
      }
      setPerfil((prev) => ({ ...prev, [field]: editValue }));
      guardado = true;
    } catch (err) {
      devError('Error:', err);
      setEditError('No se pudo guardar. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setSaving(null);
      if (guardado) {
        setEditField(null);
        setEditValue('');
      }
    }
  }

  function handleEditKeyDown(e: React.KeyboardEvent, field: string) {
    if (e.key === 'Enter') handleEditSave(field);
    if (e.key === 'Escape') handleEditCancel();
  }

  async function handleDeleteProject(id: string) {
    if (!id) {
      window.alert('No se pudo identificar el proyecto.');
      return;
    }
    const ok = await deleteProyecto(id);
    if (ok) {
      setProyectos((prev) => prev.filter((p) => p.id !== id));
      // Si el proyecto borrado era el ACTIVO, limpiar el puntero: si no, el área de trabajo
      // seguía autoguardando sobre un proyecto inexistente (404/no_autorizado en cada sync).
      if (getActiveProyectoId() === id) setActiveProyectoId(null);
    } else {
      devError('Error eliminando proyecto');
      window.alert('No se pudo eliminar el proyecto (fallo del servidor o de conexión).');
    }
    setDeleteConfirm(null);
  }

  async function handleDeleteCmProyecto(id: string) {
    const ok = await deleteCmProyecto(id);
    if (ok) {
      setCmProyectos((prev) => prev.filter((p) => p.id !== id));
    } else {
      devError('Error eliminando proyecto CM');
    }
    setCmDeleteConfirm(null);
  }

  async function openCmProyecto(proy: CmProyectoRow) {
    // Guard de apertura concurrente (CF o CM): respaldo del disabled por blocked.
    if (cmOpeningId != null || openingId != null) return;
    setCmOpeningId(proy.id);
    try {
      if (!(await comprobarApertura('manage', proy.id))) return;
      localStorage.setItem('cm_proyecto_activo_id', proy.id);
      localStorage.setItem('cm_proyecto_activo_nombre', proy.nombre);
      navigate('/civilmanagerareatrabajo');
    } finally {
      setCmOpeningId(null);
    }
  }

  const nombreCompleto = [perfil.nombre, perfil.apellido].filter(Boolean).join(' ');

  // Chip de vencimiento (solo en esta tarjeta): sin polling a propósito — se re-evalúa en
  // cada render igual que RequireModule; la verdad de vencimiento es server-side
  // (acceso_modulo). Solo con sesión y filas reales (rows[] vacío a anónimos mostraría
  // "VENCIDA" falso). Guarda el MÓDULO de la fila relevante: al pulsarlo, /pricing recibe
  // ?modulo=X&tipo=renovacion y siembra la renovación de ESE módulo con su período vigente.
  let chipVencimiento: { tipo: 'rojo' | 'ambar'; texto: string; modulo: ModuloId } | null = null;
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
      <div className="space-y-6 max-w-[1200px] mx-auto w-full px-4 lg:px-6 flex-1">
        <script type="application/ld+json">{JSON.stringify(personJsonLd)}</script>
        {/* "Nuevo proyecto" siempre pregunta primero en qué módulo crearlo; el flujo
            interno de cada módulo sigue intacto. */}
        <ModuleSelectDialog
          open={showModSel}
          onClose={() => setShowModSel(false)}
          onPick={(m) => {
            setShowModSel(false);
            setModuloElegido(m);
          }}
        />
        <ProjectCreateDialog
          open={moduloElegido === 'flow'}
          onClose={() => setModuloElegido(null)}
        />
        <ProjectCreateDialogCM
          open={moduloElegido === 'manage'}
          onClose={() => setModuloElegido(null)}
        />
        {deleteConfirm != null && (
          <ConfirmModal
            title="Eliminar Proyecto"
            message="¿Estás seguro de eliminar este proyecto? Esta acción no se puede deshacer."
            onClose={() => setDeleteConfirm(null)}
            onConfirm={() => handleDeleteProject(deleteConfirm)}
          />
        )}
        {cmDeleteConfirm != null && (
          <ConfirmModal
            title="Eliminar Proyecto CM"
            message="¿Estás seguro de eliminar este proyecto de Civil Manager? Esta acción no se puede deshacer."
            onClose={() => setCmDeleteConfirm(null)}
            onConfirm={() => handleDeleteCmProyecto(cmDeleteConfirm)}
          />
        )}
        <header className="border border-outline-variant bg-surface-container p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <div
                aria-hidden
                className="w-14 h-14 shrink-0 rounded-full flex items-center justify-center text-lg font-black select-none"
                style={{
                  background: 'linear-gradient(135deg, var(--primary, #4D8FF7), #7c5cf0)',
                  color: '#fff',
                  fontFamily: 'Geist, monospace',
                }}
              >
                {inicialesDe(nombreCompleto || 'CC')}
              </div>
              <div>
                <h1 className="text-headline-md font-bold text-on-surface">
                  {nombreCompleto || 'Sin nombre'}
                </h1>
                <p className="text-body-md text-on-surface-variant mt-1">
                  {perfil.profesion || 'Profesión no definida'}
                </p>
                {perfil.matricula && (
                  <div className="flex items-center gap-2 mt-3">
                    <span className="px-2 py-1 text-[11px] font-bold tracking-wider uppercase bg-secondary text-on-secondary-container border border-outline-variant">
                      {perfil.matricula}
                    </span>
                  </div>
                )}
              </div>
            </div>
            {chipVencimiento && (
              <button
                type="button"
                onClick={() =>
                  navigate(`/pricing?modulo=${chipVencimiento.modulo}&tipo=renovacion`)
                }
                aria-label={
                  chipVencimiento.tipo === 'rojo'
                    ? 'Suscripción vencida: renovar en planes'
                    : `${chipVencimiento.texto}: renovar en planes`
                }
                className="shrink-0 px-2.5 py-1 rounded-md uppercase text-[10px] tracking-[0.08em] font-bold cursor-pointer transition-all hover:brightness-110"
                style={{
                  fontFamily: 'Geist, monospace',
                  color: chipVencimiento.tipo === 'rojo' ? '#fecdd3' : '#fde68a',
                  background:
                    chipVencimiento.tipo === 'rojo'
                      ? 'rgba(244,63,94,0.16)'
                      : 'rgba(245,158,11,0.16)',
                  border: `1px solid ${chipVencimiento.tipo === 'rojo' ? '#f43f5e' : '#f59e0b'}`,
                }}
              >
                {chipVencimiento.texto}
              </button>
            )}
          </div>
        </header>

        <div className="grid gap-6 lg:grid-cols-[minmax(300px,340px)_1fr] items-start">
          <section
            aria-labelledby="info-personal-heading"
            className="border border-outline-variant bg-surface-container p-6"
          >
            <h2
              id="info-personal-heading"
              className="text-[11px] font-bold tracking-widest uppercase text-on-surface-variant mb-4"
            >
              Información Personal
            </h2>
            <ul
              className="grid grid-cols-1 sm:grid-cols-2 gap-4"
              style={{ listStyle: 'none', margin: 0, padding: 0 }}
            >
              <li className="border-l-2 border-primary pl-3 py-2 min-h-[92px] flex flex-col justify-center">
                <span className="text-[11px] font-bold tracking-widest uppercase text-on-surface-variant block mb-1">
                  Correo Electrónico
                </span>
                <span className="text-[13px] text-on-surface font-medium">
                  {user?.email || '—'}
                </span>
              </li>
              {campos.map(({ key, label }) => (
                <li
                  key={key}
                  /* Al editar OCUPA LAS DOS COLUMNAS: en una sola el botón «Cancelar» y la
                     pista de teclado se salían de la tarjeta. El resto de la rejilla se
                     reacomoda, pero nada se desborda. */
                  className={`border-l-2 border-primary pl-3 py-2 min-h-[92px] flex flex-col justify-center group ${
                    editField === key ? 'sm:col-span-2' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-bold tracking-widest uppercase text-on-surface-variant">
                      {label}
                    </span>
                    {editField === key ? (
                      <span className="text-[9px] font-bold tracking-widest uppercase text-primary">
                        Editando
                      </span>
                    ) : null}
                  </div>
                  {editField === key ? (
                    /* Panel discreto: borde neutro, foco solo en el input y acciones alineadas
                       a la derecha con la pista de teclado a la izquierda. El borrador se
                       conserva si el guardado falla. */
                    <div
                      role="group"
                      aria-label={`Editar ${label}`}
                      aria-busy={saving === key}
                      className="border border-outline-variant bg-surface-container-low p-2.5 flex flex-col gap-2"
                    >
                      <input
                        type="text"
                        value={editValue}
                        aria-label={label}
                        aria-invalid={Boolean(editError)}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => handleEditKeyDown(e, key)}
                        // autoFocus intencional: al abrir el editor inline el foco cae en el input.
                        // eslint-disable-next-line jsx-a11y/no-autofocus
                        autoFocus
                        className="w-full h-9 px-2.5 border border-outline-variant bg-surface text-[13px] text-on-surface transition-colors focus:border-primary focus:outline-none"
                        style={{ fontFamily: 'var(--mono)' }}
                      />
                      <div className="flex items-center gap-2">
                        <span className="mr-auto text-[10px] text-on-surface-variant">
                          Enter guarda · Esc cancela
                        </span>
                        <button
                          type="button"
                          onClick={handleEditCancel}
                          disabled={saving === key}
                          className="h-8 px-2.5 border border-outline-variant text-on-surface-variant text-[10px] font-bold tracking-wider uppercase cursor-pointer transition-colors hover:bg-surface hover:text-on-surface disabled:opacity-60"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleEditSave(key)}
                          disabled={saving === key}
                          className="h-8 px-2.5 bg-primary text-on-primary text-[10px] font-bold tracking-wider uppercase cursor-pointer transition-opacity hover:opacity-85 disabled:opacity-60"
                        >
                          {saving === key ? 'Guardando…' : 'Guardar'}
                        </button>
                      </div>
                      {editError ? (
                        <p role="alert" className="text-[11px] text-error">
                          {editError}
                        </p>
                      ) : null}
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Editar ${label}`}
                      className="flex items-center gap-2 cursor-pointer hover:text-primary transition-colors bg-transparent border-0 p-0 text-left font-inherit w-full"
                      onClick={() => handleEditStart(key)}
                    >
                      <span className="text-[13px] text-on-surface font-medium">
                        {(perfil as Record<string, string>)[key] || (
                          <span className="text-on-surface-variant italic opacity-50">
                            Click para editar
                          </span>
                        )}
                      </span>
                      <span
                        aria-hidden
                        className="material-symbols-outlined text-xs! text-on-surface-variant opacity-45 group-hover:opacity-80 transition-opacity"
                      >
                        edit
                      </span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {SUSCRIPCIONES_ACTIVAS && <BillingPortalButton />}
          </section>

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
            onRetryList={() => setProyRetry((attempt) => attempt + 1)}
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

        <div className="flex justify-end">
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
          onConfirm={async () => {
            setConfirmLogout(false);
            if (!supabase) return;
            // Logout manual = recordar siempre la próxima (la marca solo vive si el
            // usuario desmarcó "Recordarme" al entrar y NO pasó por este botón).
            localStorage.removeItem('civilflow_no_recordar');
            // Se borra el WORKSPACE local (dibujo completo del plano, conteos, hidros,
            // proyecto activo): sin esto, el proyecto anterior queda legible en el
            // navegador para el siguiente usuario que inicie sesión en este equipo.
            clearLocalWorkspace();
            try {
              await supabase.auth.signOut();
            } finally {
              navigate('/');
            }
          }}
        />
      )}

      <div className="mt-auto">
        <SiteFooter />
      </div>
    </div>
  );
}

export default ProfilePage;
