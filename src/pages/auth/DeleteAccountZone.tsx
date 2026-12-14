import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { ModalShell } from '../../components/shared/ModalShell.tsx';
import { supabase } from '../../lib/supabase.ts';

const TEXTO_IRREVERSIBLE =
  'Elimina tu cuenta y, con ella, tus proyectos, planos y datos. Los registros de pago se conservan anonimizados por obligación legal. Si eres titular de un equipo, tus miembros perderán el acceso a tus proyectos.';

/** Aviso del timeout local de 20 s: el corte es solo del navegador — no prueba que el servidor haya fallado (pudo borrar igual). Reintentar es seguro: si la cuenta ya no existe, la edge responde ya_eliminada y se sale igual. */
const TEXTO_TIMEOUT =
  'La solicitud tardó demasiado y no se confirmó el borrado: no significa que haya fallado. Inténtalo de nuevo para comprobarlo; si la cuenta ya fue eliminada, entrarás igual.';

/** Lee el cuerpo JSON del error de la edge de borrado: FunctionsHttpError real (context Response) o un error con `context.json()` (fixtures). Un body no-JSON → null (cae al mensaje genérico). */
async function cuerpoDeError(err: unknown): Promise<{ error?: string } | null> {
  if (err instanceof FunctionsHttpError) {
    try {
      return (await err.context.json()) as { error?: string };
    } catch {
      return null;
    }
  }
  const contexto = (err as { context?: { json?: () => Promise<unknown> } } | null)?.context;
  if (contexto && typeof contexto.json === 'function') {
    try {
      return (await contexto.json()) as { error?: string };
    } catch {
      return null;
    }
  }
  return null;
}

/** Traduce el código de error de la edge `eliminar-cuenta` a un mensaje para la persona. Ej: 'credenciales_invalidas' → «La contraseña no coincide con tu cuenta.». */
function mensajeParaCodigo(codigo: string | undefined): string {
  switch (codigo) {
    case 'credenciales_invalidas':
      return 'La contraseña no coincide con tu cuenta.';
    case 'correo_no_coincide':
      return 'El correo escrito no coincide con el de tu sesión.';
    case 'no_autenticado':
      return 'Tu sesión expiró: inicia sesión de nuevo.';
    case 'cuenta_ya_eliminada':
      return 'Tu cuenta ya fue eliminada.';
    default:
      return 'No se pudo eliminar la cuenta. Inténtalo de nuevo o escribe a soporte@civilcardex.com.';
  }
}

type ResultadoEliminar = { data: { ok?: boolean } | null; error: unknown };

/** Llama a la edge `eliminar-cuenta` con corte a 20 s (race local, mismo patrón que el timeout de pagos): un edge colgado no deja el modal en «Eliminando…» para siempre. El timeout es solo local: la petición puede seguir viva en el servidor y borrar igual, así que NO se presenta como fallo — el reintento es idempotente (la edge responde ya_eliminada si la cuenta ya no existe). Ej: eliminarCuentaConTimeout('ana@x.com', 'secreto'). */
async function eliminarCuentaConTimeout(
  email: string,
  password: string,
): Promise<ResultadoEliminar> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<ResultadoEliminar>((resolve) => {
    timer = setTimeout(
      () => resolve({ data: null, error: { message: 'timeout-eliminar-cuenta' } }),
      20_000,
    );
  });
  try {
    return await Promise.race([
      supabase.functions.invoke<{ ok?: boolean }>('eliminar-cuenta', {
        body: { email, password },
      }) as Promise<ResultadoEliminar>,
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Zona de peligro del perfil: botón «Eliminar mi cuenta» y modal (ModalShell) que confirma escribiendo el correo de la sesión (precargado, editable) y la contraseña; la edge `eliminar-cuenta` revalida ambos antes de borrar. Ej: con ana@x.com precargado, el botón final se habilita al escribir su contraseña. */
export function DeleteAccountZone({ correoUsuario }: { correoUsuario: string }) {
  const navigate = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const [correo, setCorreo] = useState('');
  const [password, setPassword] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sin correo de sesión no hay nada que coincidir: la zona ni se pinta (el candado real es server-side).
  if (!correoUsuario.trim()) return null;

  const usuarioNormalizado = correoUsuario.trim().toLowerCase();
  const puedeEliminar = correo.trim().toLowerCase() === usuarioNormalizado && password.length > 0;

  function abrir() {
    setCorreo(correoUsuario);
    setPassword('');
    setError(null);
    setAbierto(true);
  }

  function cerrar() {
    if (enviando) return;
    setAbierto(false);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!puedeEliminar || enviando) return;
    setEnviando(true);
    setError(null);
    try {
      const { error: errorInvoke } = await eliminarCuentaConTimeout(correo.trim(), password);
      if (!errorInvoke) {
        // La cuenta ya está borrada en el servidor: la sesión local puede venir inválida; se navega igual.
        try {
          await supabase.auth.signOut();
        } catch {
          // Sin sesión que cerrar: la navegación a '/' deja atrás el perfil de todos modos.
        }
        navigate('/', { replace: true });
        return;
      }
      const esTimeout =
        (errorInvoke as { message?: string } | null)?.message === 'timeout-eliminar-cuenta';
      if (esTimeout) {
        setError(TEXTO_TIMEOUT);
        setEnviando(false);
        return;
      }
      const cuerpo = await cuerpoDeError(errorInvoke);
      setError(mensajeParaCodigo(cuerpo?.error));
    } catch {
      setError(mensajeParaCodigo(undefined));
    }
    setEnviando(false);
  }

  return (
    <>
      <section
        aria-labelledby="delete-account-heading"
        className="border border-error bg-surface-container p-6"
      >
        <h2
          id="delete-account-heading"
          className="text-[11px] font-bold tracking-widest uppercase text-error mb-2"
        >
          Zona de peligro
        </h2>
        <p className="text-[13px] text-on-surface-variant mb-4 max-w-2xl">{TEXTO_IRREVERSIBLE}</p>
        <button
          type="button"
          onClick={abrir}
          className="px-5 py-2 text-xs font-bold tracking-widest uppercase bg-error text-on-error hover:opacity-85 transition-opacity"
          style={{ fontFamily: 'Geist, monospace' }}
        >
          Eliminar mi cuenta
        </button>
      </section>

      {abierto && (
        <ModalShell
          ariaLabel="Eliminar mi cuenta"
          onClose={cerrar}
          dismissOnBackdrop={false}
          nativeInitialFocus
        >
          <form noValidate onSubmit={(event) => void handleSubmit(event)}>
            <h3 className="dialog-title">Eliminar tu cuenta</h3>
            <p id="delete-account-warning" className="dialog-lead">
              {TEXTO_IRREVERSIBLE}
            </p>
            <div className="flex flex-col gap-3">
              <div>
                <label
                  htmlFor="delete-account-email"
                  className="block text-[11px] font-bold tracking-widest uppercase text-on-surface-variant mb-1"
                >
                  Correo electrónico
                </label>
                <input
                  id="delete-account-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={correo}
                  disabled={enviando}
                  aria-describedby="delete-account-warning"
                  onChange={(e) => setCorreo(e.target.value)}
                  className="project-create-dialog-input"
                />
              </div>
              <div>
                <label
                  htmlFor="delete-account-password"
                  className="block text-[11px] font-bold tracking-widest uppercase text-on-surface-variant mb-1"
                >
                  Contraseña
                </label>
                <input
                  id="delete-account-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  disabled={enviando}
                  aria-describedby="delete-account-warning"
                  onChange={(e) => setPassword(e.target.value)}
                  className="project-create-dialog-input"
                />
              </div>
            </div>
            {error && (
              <p role="alert" className="text-[12px] text-error mt-3">
                {error}
              </p>
            )}
            <div className="dialog-actions">
              <button
                type="button"
                disabled={enviando}
                onClick={cerrar}
                className="dialog-btn dialog-btn-ghost disabled:opacity-60 disabled:cursor-default"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!puedeEliminar || enviando}
                className="dialog-btn dialog-btn-danger disabled:opacity-50 disabled:cursor-default"
              >
                {enviando ? 'Eliminando…' : 'Eliminar definitivamente'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </>
  );
}
