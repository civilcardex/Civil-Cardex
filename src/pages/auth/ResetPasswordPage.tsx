import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { clasificarRecovery } from '../../lib/legacyEntries.ts';
import { SITE_TARGET, enlaceAbsoluto } from '../../lib/siteOrigins.ts';
import AuthLayout from './AuthLayout.tsx';
import PwdField from './PwdField.tsx';
import FormField from '../../components/FormField.tsx';
import AuthSubmitButton from './AuthSubmitButton.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { usePageMeta } from '../../hooks/usePageMeta.ts';

import { AUTH_ERROR_STYLE } from '../../components/shared/sharedStyles.ts';
const PAGE_OK: React.CSSProperties = {
  color: '#2ff801',
  fontSize: 12,
  fontFamily: 'Geist, monospace',
  textAlign: 'center',
  padding: '8px',
  background: 'rgba(47,248,1,.07)',
  border: '1px solid rgba(47,248,1,.2)',
  borderRadius: 4,
};

/** Espejo de la config GoTrue del proyecto; mantener sincronizado. */
const MIN_PWD = 6;

// Supabase puede limpiar el fragmento antes del primer render. Solo conservamos el tipo y el error.
const entradaInicial =
  typeof window !== 'undefined' && window.location.pathname === '/restablecer'
    ? clasificarRecovery(window.location.search, window.location.hash)
    : null;

/** Restablecimiento de contraseña, doble modo en una página: sin sesión = solicitar el correo de recuperación; con sesión (el link del correo vuelve con sesión
 * recovery y el cliente la detecta en la URL) = formulario de nueva contraseña. */
function ResetPasswordPage() {
  const { user, loading, resetPassword, updatePassword } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [pwd1, setPwd1] = useState('');
  const [pwd2, setPwd2] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [cambiada, setCambiada] = useState(false);
  usePageMeta('Restablecer contraseña', 'Recupere el acceso a su cuenta de CivilCardex.', true);

  // La URL se clasifica UNA vez al montar (lazy init): el hash no cambia durante la vida de la página.
  const { search, hash, key } = useLocation();
  const [estado] = useState(() => {
    const actual = clasificarRecovery(search, hash);
    return actual.tipo === 'sin-link' && key === 'default' && entradaInicial
      ? entradaInicial
      : actual;
  });
  const solicitarEnApp = SITE_TARGET === 'www' && estado.tipo === 'sin-link';
  React.useEffect(() => {
    if (solicitarEnApp) window.location.replace(enlaceAbsoluto('app', '/restablecer'));
  }, [solicitarEnApp]);

  const pedirCorreo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await resetPassword(email);
      setEnviado(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar el correo');
    } finally {
      setBusy(false);
    }
  };

  /** Guarda la contraseña nueva solo si ambas copias coinciden; el pase a login al mostrar «cambiada» lo agenda el efecto de al lado (1,5 s). */
  const guardarNueva = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (pwd1 !== pwd2) {
      setError('Las contraseñas no coinciden');
      return;
    }
    setBusy(true);
    try {
      await updatePassword(pwd1);
      setCambiada(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la contraseña');
    } finally {
      setBusy(false);
    }
  };

  const modoNueva = !loading && !!user && estado.tipo !== 'invalido';

  // Redirige al login tras dejar leer el mensaje; cleanup cancela si el usuario ya se fue.
  React.useEffect(() => {
    if (!cambiada) return;
    const t = window.setTimeout(() => navigate('/login'), 1500);
    return () => window.clearTimeout(t);
  }, [cambiada, navigate]);

  if (solicitarEnApp) return null;

  return (
    <AuthLayout
      titulo={['RESTABLECER', ' CONTRASEÑA']}
      subtituloColor="#6b8cae"
      subtitulo={modoNueva ? 'Defina su nueva contraseña' : 'Recupere el acceso a su cuenta'}
    >
      {estado.tipo === 'invalido' ? (
        <div role="alert" className="px-8 pb-10 text-sm text-center" style={AUTH_ERROR_STYLE}>
          {estado.razon}
        </div>
      ) : loading ? (
        <p role="status" className="px-8 pb-10 text-xs text-center" style={{ color: '#6b8cae' }}>
          Verificando...
        </p>
      ) : cambiada ? (
        <p role="status" className="px-8 pb-10 text-sm text-center" style={PAGE_OK}>
          Contraseña actualizada. Redirigiendo al inicio de sesión...
        </p>
      ) : modoNueva ? (
        <form onSubmit={guardarNueva} className="px-8 pb-6 space-y-5">
          <PwdField
            label="NUEVA CONTRASEÑA"
            value={pwd1}
            onChange={(e) => setPwd1(e.target.value)}
            autoComplete="new-password"
            required
            minLength={MIN_PWD}
            show={showPwd}
            onToggle={() => setShowPwd((prev) => !prev)}
          />
          <FormField
            label="CONFIRMAR CONTRASEÑA"
            type={showPwd ? 'text' : 'password'}
            value={pwd2}
            onChange={(e) => setPwd2(e.target.value)}
            placeholder="••••••••"
            autoComplete="new-password"
            required
            error={pwd2.length > 0 && pwd1 !== pwd2 ? 'Las contraseñas no coinciden' : undefined}
          />
          <AuthSubmitButton busy={busy} label="GUARDAR CONTRASEÑA" busyLabel="GUARDANDO..." />
          {error && (
            <div role="alert" style={AUTH_ERROR_STYLE}>
              {error}
            </div>
          )}
        </form>
      ) : estado.tipo === 'recovery' ? (
        <div role="alert" className="px-8 pb-10 text-sm text-center" style={AUTH_ERROR_STYLE}>
          El enlace no es válido o ya fue utilizado.{' '}
          <a href={enlaceAbsoluto('app', '/restablecer')}>Solicitar otro enlace</a>
        </div>
      ) : enviado ? (
        <p role="status" className="px-8 pb-10 text-sm text-center" style={PAGE_OK}>
          Si el correo está registrado, recibirá un link de restablecimiento en los próximos
          minutos. Reviselo, incluida la carpeta de spam.
        </p>
      ) : (
        <form onSubmit={pedirCorreo} className="px-8 pb-6 space-y-5">
          <FormField
            label="CORREO ELECTRÓNICO"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="usuario@civilcardex.com"
            autoComplete="email"
            required
          />
          <AuthSubmitButton
            busy={busy}
            label="ENVIAR LINK DE RESTABLECIMIENTO"
            busyLabel="ENVIANDO..."
          />
          {error && (
            <div role="alert" style={AUTH_ERROR_STYLE}>
              {error}
            </div>
          )}
        </form>
      )}

      <div className="px-8 py-5 border-t text-center" style={{ borderColor: '#3a494a' }}>
        <p className="text-xs" style={{ color: '#6b8cae' }}>
          Volver a{' '}
          <Link to="/login" className="font-bold hover:underline" style={{ color: '#00dce5' }}>
            Iniciar sesión
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}

export default ResetPasswordPage;
