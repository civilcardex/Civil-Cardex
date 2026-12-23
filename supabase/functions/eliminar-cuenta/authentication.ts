// authentication.ts — identidad del solicitante, parámetros y re-autenticación de eliminar-cuenta.
// El correo y la contraseña del body NUNCA se loguean (solo mensajes de error de servidor).
// Contrato de errores que delegan estas funciones en deleteAccount.ts:
//   body inválido / sin email o password → 400 parametros_invalidos
//   JWT no autenticado o sesión muerta     → 401 no_autenticado
//   correo del body ≠ correo de la cuenta → 400 correo_no_coincide
//   contraseña incorrecta                 → 401 credenciales_invalidas

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { clienteUsuario } from '../_shared/payment_utils.ts';
import type { clienteAdmin } from '../_shared/payment_utils.ts';
import { esUsuarioNoEncontrado } from './storageCleanup.ts';

/** Rol guardado en un JWT (JSON Web Token): distingue una cuenta autenticada de la clave anónima.
 *  Ej: token con role 'authenticated' → 'authenticated'; la anon key → 'anon'. */
export { rolDeJwt } from '../_shared/auth.ts';

/** Lee el `sub` (identidad del titular) de un JWT (JSON Web Token) sin verificar la firma: solo sirve como clave de búsqueda contra Auth por la vía admin — si la cuenta existe no se actúa, y si no existe, «ya eliminada» es un hecho de la BD, no una fe en el token.
 *  Ej: un JWT de una cuenta ya borrada trae sub 'uid-1', que ya no está en auth.users. */
export function idDelJwt(authHeader: string): string | undefined {
  const seg = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
  const payloadSeg = seg.split('.')[1];
  if (!payloadSeg) return undefined;
  try {
    const b64 = payloadSeg.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))) as {
      sub?: string;
    };
    return payload.sub;
  } catch {
    return undefined;
  }
}

/** Lee y sanea el correo (trim + minúsculas) y la contraseña del body JSON; null si falta alguno o no es JSON.
 *  Ej: { email: ' Ana@X.com ', password: 'secreta' } → { email: 'ana@x.com', password: 'secreta' }. */
export async function leerCredenciales(
  req: Request,
): Promise<{ email: string; password: string } | null> {
  let body: { email?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return null;
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) return null;
  return { email, password };
}

/** ¿El correo tecleado coincide con el de la cuenta? (trim + minúsculas): confirma CUÁL cuenta se borra.
 *  Ej: ('ana@x.com', ' Ana@X.com ') → true; ('otro@x.com', 'ana@x.com') → false. */
export function correoCoincide(email: string, correoCuenta: string | null | undefined): boolean {
  return email === (correoCuenta ?? '').trim().toLowerCase();
}

/** Re-autentica la contraseña actual con un cliente anónimo (sin sesión) y exige que devuelva el mismo usuario del JWT.
 *  Ej: correo y contraseña correctos de 'uid-1' → true; contraseña incorrecta → false (401 credenciales_invalidas). */
export async function reautenticar(
  email: string,
  password: string,
  usuarioId: string,
): Promise<boolean> {
  const anon = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    {
      auth: { persistSession: false },
    },
  );
  const { data: reauth, error: errReauth } = await anon.auth.signInWithPassword({
    email,
    password,
  });
  return !(errReauth || !reauth.user || reauth.user.id !== usuarioId);
}

/** Resuelve la sesión del solicitante: usuario vivo, cuenta ya eliminada (por el `sub` del JWT) o no autenticado.
 *  Ej: token de una cuenta borrada → { tipo: 'ya_eliminada', sub: 'uid-1' }; sesión muerta de una cuenta viva → no_autenticado. */
export async function identificarSolicitante(
  req: Request,
  authHeader: string,
  admin: ReturnType<typeof clienteAdmin>,
): Promise<
  | { tipo: 'autenticado'; user: { id: string; email?: string | null } }
  | { tipo: 'ya_eliminada'; sub: string }
  | { tipo: 'no_autenticado' }
> {
  const supaUser = clienteUsuario(req);
  const {
    data: { user },
  } = await supaUser.auth.getUser();
  if (user) return { tipo: 'autenticado', user };
  const sub = idDelJwt(authHeader);
  if (!sub) return { tipo: 'no_autenticado' };
  const { data: encontrado, error: errBuscado } = await admin.auth.admin.getUserById(sub);
  if (encontrado?.user) return { tipo: 'no_autenticado' };
  if (errBuscado && !esUsuarioNoEncontrado(errBuscado)) return { tipo: 'no_autenticado' };
  return { tipo: 'ya_eliminada', sub };
}
