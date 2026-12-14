// eliminar-cuenta — edge function de borrado de cuenta (Supabase Edge).
//
// Contrato con el cliente (ajustes de la cuenta):
//   body:  { email: string, password: string }   ← la contraseña actual se pide de nuevo
//                                                  (re-autenticación) antes de borrar nada.
//   200:   { ok: true }                          borrado hecho en esta llamada
//   200:   { ok: true, ya_eliminada: true }      reintento tras un borrado ya hecho
//                                                  (p. ej. el cliente cortó por timeout a los 20 s
//                                                  mientras el servidor sí borraba).
//   error: { error: 'metodo_no_permitido' | 'no_autenticado' | 'parametros_invalidos' |
//                    'correo_no_coincide' | 'credenciales_invalidas' | 'error_interno' }
//          405 / 401 / 400 / 400 / 401 / 500 respectivamente.
//
// Flujo (en este orden) — H-02: ninguna mutación destructiva antes de saber que
// el borrado del usuario va a poder hacerse:
//   1 · JWT (JSON Web Token, credencial de la cuenta) del solicitante: rol
//       'authenticated' + getUser(); sin eso, 401 (la anon key sola es un JWT
//       válido de rol 'anon' — sin este check cualquiera quema invocaciones).
//       Idempotencia: si el JWT trae rol authenticated pero getUser() ya no
//       encuentra la cuenta, se mira el `sub` del token contra Auth por la vía
//       admin: si esa cuenta ya no existe, la respuesta es
//       { ok: true, ya_eliminada: true } y no un error opaco. Si la cuenta
//       SÍ existe (sesión muerta), sigue siendo 401 no_autenticado.
//   2 · Parámetros: email/password presentes y string; el correo del body debe
//       coincidir con el de la cuenta (trim + minúsculas) — borrar la cuenta
//       equivocada por un correo tecleado mal es irreversible.
//   3 · RE-AUTENTICACIÓN: signInWithPassword con un cliente anónimo y la
//       contraseña del body. Si falla → 401 credenciales_invalidas y NO se
//       toca nada (un JWT robado sin la contraseña no borra la cuenta).
//   4 · LISTADO de Storage (solo lectura): se recorren los objetos del bucket
//       plan_pdfs bajo el prefijo del usuario — ruta real en la app:
//       {userId}/{proyectoId}/{planId}.pdf (pdfStorageService.ts) — SOLO para
//       conocerlos. Si el listado falla → 500 sin mutar nada (la cuenta queda
//       intacta y el reintento puede funcionar).
//   5 · auth.admin.deleteUser(id): el ÚNICO paso destructivo de BD y va primero.
//       No hace falta preparar nada antes porque las FK reales ya resuelven:
//       app_pagos.user_id es ON DELETE SET NULL (migración 20261212000001: el
//       ledger se conserva anonimizado) y app_suscripciones_miembros cuelga
//       por CASCADE de auth.users y de app_suscripciones (si este usuario era
//       el titular, su suscripción cae y arrastra las membresías; si era un
//       miembro, cae su fila de miembro; asignado_por también es CASCADE).
//       Todo eso ocurre en la misma sentencia que borra el usuario: o todo o
//       nada. Por eso el RPC de preparación previo ya NO se llama: anonimizar
//       pagos y borrar membresías antes de deleteUser dejaba la cuenta viva
//       pero mutilada e irreversible si el borrado fallaba (H-02).
//       Un «usuario no encontrado» aquí (borrado concurrente) se trata como
//       éxito: es el estado final buscado.
//   6 · Limpieza de Storage DESPUÉS de borrar el usuario: se re-lista el
//       prefijo (por si entró algo entre el listado y el borrado) y se retiran
//       los objetos. Si algo de esto falla, la cuenta YA está borrada y no se
//       puede «desandar»: las rutas quedan registradas en la tabla persistente
//       app_eliminacion_pendientes (service_role, deny-all al cliente) para
//       reintento por el operador, y la respuesta sigue siendo ok — nunca se
//       sigue como si nada, el fallo queda en disco.
//   CONTEXTO: el correo y la contraseña del body NUNCA se loguean (solo
//   mensajes de error de servidor). Preflight CORS (permiso previo entre
//   orígenes) + cabeceras en toda respuesta.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { clienteAdmin, clienteUsuario, json, preflight } from '../_shared/payment_utils.ts';
import { rolDeJwt } from '../_shared/auth.ts';

const BUCKET_PDFS = 'plan_pdfs';
const TABLA_PENDIENTES = 'app_eliminacion_pendientes';

/** Lee el `sub` (identidad del titular) de un JWT (JSON Web Token) sin verificar la firma: solo sirve como clave de búsqueda contra Auth por la vía admin — si la cuenta existe no se actúa, y si no existe, «ya eliminada» es un hecho de la BD, no una fe en el token.
 *  Ej: un JWT de una cuenta ya borrada trae sub 'uid-1', que ya no está en auth.users. */
function idDelJwt(authHeader: string): string | undefined {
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

/** Dice si un error de la API de Auth es «esa cuenta ya no existe» (404): el estado final buscado al reintentar un borrado ya hecho. */
function esUsuarioNoEncontrado(err: { status?: number; message?: string } | null): boolean {
  if (!err) return false;
  if (err.status === 404) return true;
  return /user not found|not found/i.test(err.message ?? '');
}

/** Recorre un prefijo del bucket y junta las rutas de TODOS los archivos que hay debajo (las carpetas en Storage son prefijos virtuales: un list() devuelve carpetas y archivos mezclados, y cada carpeta se baja un nivel más).
 *  Ej: prefijo 'uid-1' con 'uid-1/proy/501.pdf' → ['uid-1/proy/501.pdf'].
 *  Ante un error de listado LANZA: quien llama debe abortar sin mutar nada
 *  (nada de degradar en silencio a «lo que se alcanzó a juntar»). */
async function recogerRutasArchivos(
  admin: ReturnType<typeof clienteAdmin>,
  bucket: string,
  prefijoRaiz: string,
): Promise<string[]> {
  const rutas: string[] = [];
  const pendientes: string[] = [prefijoRaiz];
  while (pendientes.length > 0) {
    const actual = pendientes.pop() as string;
    let offset = 0;
    // list() pagina de 1000 en 1000: sin esto, una cuenta con >1000 planos dejaría PDFs huérfanos.
    for (;;) {
      const { data, error } = await admin.storage
        .from(bucket)
        .list(actual, { limit: 1000, offset });
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) break;
      for (const entrada of data) {
        const ruta = `${actual}/${entrada.name}`;
        // En Storage, una "carpeta" llega con id null; un archivo trae su id.
        if (entrada.id === null) pendientes.push(ruta);
        else rutas.push(ruta);
      }
      if (data.length < 1000) break;
      offset += data.length;
    }
  }
  return rutas;
}

/** Deja constancia persistente de unos objetos de Storage que no se pudieron retirar tras borrar la cuenta, para reintento del operador (service_role). Nunca lanza: si ni el registro funciona, queda el log — la cuenta ya está borrada y responder error no la resucita. */
async function registrarPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  usuarioId: string,
  rutas: string[],
  detalle: string,
): Promise<void> {
  const { error } = await admin.from(TABLA_PENDIENTES).insert({
    usuario_id: usuarioId,
    bucket: BUCKET_PDFS,
    rutas,
    detalle: detalle.slice(0, 500),
  });
  if (error) {
    console.error(
      'eliminar-cuenta: FALLÓ el registro de limpieza pendiente (operador: revisar a mano):',
      error.message,
    );
  }
}

Deno.serve(async (req: Request) => {
  // Preflight CORS (permiso previo entre orígenes): functions.invoke manda Authorization/apikey ⇒ el navegador
  // exige OPTIONS antes del POST real (sin esto toda llamada browser muere aquí).
  if (req.method === 'OPTIONS') return preflight(req);
  if (req.method !== 'POST') return json({ error: 'metodo_no_permitido' }, 405, req);

  // 1 · Identidad del solicitante. La clave anónima es un JWT (JSON Web Token) válido (rol 'anon'): sin este check
  //     un atacante sin cuenta quema invocaciones edge + getUser() por request hasta el 401.
  const authHeader = req.headers.get('Authorization') ?? '';
  const rolJwt = rolDeJwt(authHeader);
  if (rolJwt !== 'authenticated') return json({ error: 'no_autenticado' }, 401, req);

  // 2 · Parámetros saneados ANTES de la identidad: el reintento idempotente de
  //     abajo lee el correo y la contraseña del body igual que el flujo normal.
  let body: { email?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'parametros_invalidos' }, 400, req);
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) return json({ error: 'parametros_invalidos' }, 400, req);

  const admin = clienteAdmin();

  // 1b · Sesión viva o cuenta ya borrada: getUser() ya no encuentra al titular
  //      tanto si la sesión murió como si la cuenta fue borrada (reintento tras
  //      un timeout del cliente). El `sub` del token, buscado en Auth por la
  //      vía admin, distingue los dos casos sin fiarse de la firma: cuenta que
  //      existe → 401 (que reingrese); cuenta que no existe → ya_eliminada.
  const supaUser = clienteUsuario(req);
  const {
    data: { user },
  } = await supaUser.auth.getUser();
  if (!user) {
    const sub = idDelJwt(authHeader);
    if (!sub) return json({ error: 'no_autenticado' }, 401, req);
    const { data: encontrado, error: errBuscado } = await admin.auth.admin.getUserById(sub);
    if (encontrado?.user) return json({ error: 'no_autenticado' }, 401, req);
    if (errBuscado && !esUsuarioNoEncontrado(errBuscado)) {
      return json({ error: 'no_autenticado' }, 401, req);
    }
    return json({ ok: true, ya_eliminada: true }, undefined, req);
  }

  // El correo confirma CUÁL cuenta se borra (no basta el JWT: es la confirmación tecleada).
  const correoCuenta = (user.email ?? '').trim().toLowerCase();
  if (email !== correoCuenta) return json({ error: 'correo_no_coincide' }, 400, req);

  // 3 · Re-autenticación con la contraseña actual (cliente anónimo: prueba las
  //     credenciales sin session de por medio). Sin contraseña correcta no se
  //     borra nada — ni siquiera el Storage.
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
  if (errReauth || !reauth.user || reauth.user.id !== user.id) {
    return json({ error: 'credenciales_invalidas' }, 401, req);
  }

  // 4 · LISTADO de Storage (solo lectura): conocer las rutas es lo único que
  //     este paso hace. Si falla, se aborta con la cuenta INTACTA: todavía no
  //     se borró ningún PDF ni ninguna fila. Los de proyectos AJENOS donde el
  //     usuario era miembro viven bajo el prefijo del DUEÑO y quedan intactos.
  let rutasPrevias: string[];
  try {
    rutasPrevias = await recogerRutasArchivos(admin, BUCKET_PDFS, user.id);
  } catch (e) {
    console.error(
      'eliminar-cuenta: storage list:',
      e instanceof Error ? e.message : 'error desconocido',
    );
    return json({ error: 'error_interno' }, 500, req);
  }

  // 5 · Borrado del usuario en Auth: las FK resuelven todo en la misma
  //     sentencia (SET NULL anonimiza el ledger de pagos, CASCADE arrastra
  //     suscripciones, membresías y el resto del contenido). Si esto falla,
  //     no se tocó nada más: la cuenta sigue viva y completa.
  const { error: errDel } = await admin.auth.admin.deleteUser(user.id);
  if (errDel && !esUsuarioNoEncontrado(errDel)) {
    console.error('eliminar-cuenta: deleteUser:', errDel.message);
    return json({ error: 'error_interno' }, 500, req);
  }

  // 6 · Limpieza de Storage ya con la cuenta borrada. Se re-lista el prefijo
  //     por si entró algo entre el paso 4 y el borrado; ante cualquier fallo
  //     del retiro, las rutas quedan registradas para reintento del operador.
  let rutasFinales = rutasPrevias;
  let detalleFallo: string | null = null;
  try {
    const frescas = await recogerRutasArchivos(admin, BUCKET_PDFS, user.id);
    rutasFinales = [...new Set([...rutasPrevias, ...frescas])];
  } catch (e) {
    detalleFallo = `re-listado tras el borrado: ${e instanceof Error ? e.message : 'error desconocido'}`;
  }
  if (!detalleFallo && rutasFinales.length > 0) {
    try {
      const { error: errRemove } = await admin.storage.from(BUCKET_PDFS).remove(rutasFinales);
      if (errRemove) detalleFallo = errRemove.message;
    } catch (e) {
      detalleFallo = e instanceof Error ? e.message : 'error desconocido';
    }
  }
  if (detalleFallo) {
    console.error('eliminar-cuenta: limpieza de storage tras el borrado:', detalleFallo);
    await registrarPendiente(admin, user.id, rutasFinales, detalleFallo);
  }

  return json({ ok: true }, undefined, req);
});
