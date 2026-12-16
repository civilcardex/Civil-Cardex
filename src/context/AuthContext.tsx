import { createContext, useContext, useState, useEffect, useMemo, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { devError } from '../utils/devError.ts';
import { esNavInterna, limpiarNavInterna } from '../utils/internalNavigation.ts';

interface User {
  id: string;
  email?: string;
  user_metadata?: Record<string, string>;
}

/** Estado de sesión (Supabase auth): usuario actual + signIn/signUp. Ej: `const { user } = useAuth()`. */
interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (
    email: string,
    password: string,
  ) => Promise<Awaited<ReturnType<typeof supabase.auth.signInWithPassword>>['data']>;
  signUp: (
    email: string,
    password: string,
    options?: { data?: Record<string, string> },
  ) => Promise<Awaited<ReturnType<typeof supabase.auth.signUp>>['data']>;
  /** Envía el correo de restablecimiento; el link vuelve a /restablecer con una sesión
   *  recovery (sesión especial de un solo uso que solo sirve para cambiar la contraseña). */
  resetPassword: (email: string) => Promise<void>;
  /** Cambia la contraseña del usuario con sesión activa (flujo recovery) y CIERRA la sesión:
   *  la sesión de recovery nace de un link de un solo uso y no debe sobrevivir al cambio —
   *  el usuario vuelve a /login con la nueva credencial. */
  updatePassword: (password: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

/**
 * Destinos permitidos de las cartas de auth (confirmación y recuperación): la URL absoluta
 * que Supabase recibe en `redirectTo`/`emailRedirectTo` es siempre el origen ACTUAL (donde
 * nació el enlace: www o app) + una de estas rutas — nada más. El código/fragmento lo procesa
 * el cliente Supabase en ese mismo origen (detecta la sesión en la URL), así que los enlaces
 * históricos de www siguen resolviendo en www y los nuevos en app, sin redirecciones libres.
 * Ej: en app la recuperación apunta a `https://app.civilcardex.com/restablecer`.
 *
 * La lista del tablero de Supabase (Redirect URLs) debe autorizar EXACTAMENTE estas URLs
 * absolutas en ambos orígenes: `https://www.civilcardex.com/restablecer`,
 * `https://app.civilcardex.com/restablecer`, `https://www.civilcardex.com/login`,
 * `https://app.civilcardex.com/login` (verificado en el panel, no en este código).
 */
export const REDIRECT_TO_PERMITIDOS: readonly string[] = ['/restablecer', '/login'];

/**
 * URL absoluta de retorno de auth en el origen actual; solo rutas de `REDIRECT_TO_PERMITIDOS`
 * (cualquier otra ruta cae a `/login`, el destino seguro: la sesión ya viaja en la URL y el
 * login conserva el borrador de compra). Ej: `retornoAuth('/restablecer')` en app →
 * `https://app.civilcardex.com/restablecer`.
 */
export function retornoAuth(ruta: string): string {
  const r = REDIRECT_TO_PERMITIDOS.includes(ruta) ? ruta : '/login';
  return `${window.location.origin}${r}`;
}

/** Provee la sesión a la app: lee el usuario al montar y escucha cambios de auth. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let subscription: { unsubscribe: () => void } | null = null;
    let cancelled = false;

    // La carga inicial NUNCA puede dejar `loading` en true: si getUser() lanza (red caída,
    // initializePromise rechazado) y no hay try/finally, `setLoading(false)` no corre y
    // ProtectedRuta devuelve null para siempre -> pantalla en blanco en toda ruta protegida.
    // El listener de onAuthStateChange se registra en el `finally` para que la app siempre
    // reaccione a login/logout, incluso si la carga inicial falló.
    /** Carga inicial de la sesión (getUser): pone el usuario actual y SIEMPRE baja `loading` en el finally, registrando ahí el listener de cambios de sesión.
     *  Ej: con la red caída, `loading` baja igual y la app no queda en blanco; al cerrar sesión se limpia el workspace local. */
    const initAuth = async () => {
      try {
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser();
        if (cancelled) return;
        if (error) devError('initAuth:', error.message);
        setUser(user as User | null);
      } catch (e) {
        devError('initAuth exception:', e);
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) {
          setLoading(false);
          subscription = supabase.auth.onAuthStateChange((event, session) => {
            // Cierre de sesión (manual, por timeout o por otra pestaña): se borra el
            // workspace local para que el proyecto anterior no quede legible en el
            // navegador del equipo compartido.
            if (event === 'SIGNED_OUT') {
              // Import dinámico: clearLocalWorkspace arrastra projectDataService (medio MB
              // de contexto al entry) y SOLO corre al cerrar sesión.
              // Ambas limpiezas se intentan siempre: un import/clear rechazado no omite la
              // otra ni queda como rechazo sin manejar (allSettled captura cada fallo).
              void Promise.allSettled([
                import('../modules/civilflow/services/workspaceReset.ts').then((m) =>
                  m.clearLocalWorkspace({ limpiarCuentaYPagos: true }),
                ),
                // H-07: la bodega de PDFs también se vacía — una descarga en vuelo no puede
                // repoblarla después (PlansContext re-verifica sesión antes de cachear).
                import('../modules/civilflow/services/idbStorage.ts').then((m) => m.clearAllPDFs()),
              ]).then((results) => {
                for (const r of results) {
                  if (r.status === 'rejected') devError('SIGNED_OUT cleanup:', r.reason);
                }
              });
            }
            setUser(session?.user as User | null);
          }).data.subscription;
        }
      }
    };

    void initAuth();

    // "Recordarme" del login (LoginPage): DESMARCADO deja la marca `civilflow_no_recordar`
    // y al cerrar la pestaña/navegador se cierra la sesión (best-effort: el navegador no da
    // una señal de cierre confiable; pagehide + visibilitychange la emulan). MARCADO (default)
    // = la sesión persiste en localStorage como siempre.
    const cerrarSiNoRecordar = () => {
      try {
        // Reload interno (switch de proyecto, checkout): NO es cierre de pestaña — un
        // signOut en carrera dejaba al usuario sin sesión en pleno trabajo.
        if (esNavInterna()) {
          limpiarNavInterna();
          return;
        }
        if (localStorage.getItem('civilflow_no_recordar') === '1') void supabase.auth.signOut();
      } catch {
        /* storage bloqueado: ignorar */
      }
    };
    // Solo pagehide: NO usar visibilitychange (cambiar de pestaña dispararía el cierre).
    window.addEventListener('pagehide', cerrarSiNoRecordar);

    return () => {
      cancelled = true;
      subscription?.unsubscribe();
      window.removeEventListener('pagehide', cerrarSiNoRecordar);
    };
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      signIn: async (email: string, password: string) => {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        return data;
      },
      signUp: async (
        email: string,
        password: string,
        options?: { data?: Record<string, string> },
      ) => {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { ...options, emailRedirectTo: retornoAuth('/login') },
        });
        if (error) throw error;
        return data;
      },
      resetPassword: async (email: string) => {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: retornoAuth('/restablecer'),
        });
        if (error) throw error;
      },
      /** Cambia la contraseña del usuario con sesión activa (flujo recovery) y CIERRA la sesión:
       *  la sesión de recovery nace de un link de un solo uso y no debe sobrevivir al cambio —
       *  el usuario vuelve a /login con la nueva credencial. */
      updatePassword: async (password: string) => {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        await supabase.auth.signOut().catch(() => {
          /* sesión puede quedar viva ante fallo de red; el cambio de contraseña ya ocurrió */
        });
      },
    }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Lee la sesión (user/loading/signIn/signUp). Ej: `const { user } = useAuth()`. Falla fuera de AuthProvider. */
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
