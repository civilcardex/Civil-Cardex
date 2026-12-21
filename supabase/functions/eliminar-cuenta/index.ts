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
// Flujo (en este orden) — H-5: Storage se trata ANTES de borrar el usuario, con
// registro durable, porque Supabase puede rechazar el borrado de una cuenta que
// todavía tiene objetos en Storage (y entonces la limpieza nunca llegaría):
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
//       {userId}/{proyectoId}/{planId}.pdf (pdfStorageService.ts). Si el
//       listado falla → 500 sin mutar nada (la cuenta queda intacta).
//   5 · REGISTRO DURABLE + RETIRO (H-5/H-10): si hay PDFs, se inserta una fila
//       en app_eliminacion_pendientes con TODAS las rutas ANTES de retirar
//       nada (sin constancia durable no hay borrado: 500 si el registro falla)
//       y se retiran en lotes de ≤1000 objetos (límite de Supabase Storage por
//       request). Tras cada lote la fila se actualiza a SOLO lo pendiente.
//       Si un lote falla → 500 con la cuenta INTACTA y lo pendiente anotado;
//       el reintento vuelve a listar y continúa (retirar dos veces es
//       inofensivo). Antes de borrar la cuenta se re-lista una vez para
//       recoger lo subido mientras se retiraba.
//   6 · auth.admin.deleteUser(id): el paso destructivo de BD, ya con Storage
//       limpio. Las FK reales resuelven en la misma sentencia:
//       app_pagos.user_id es ON DELETE SET NULL (migración 20261212000001: el
//       ledger se conserva anonimizado) y app_suscripciones_miembros cuelga
//       por CASCADE de auth.users y de app_suscripciones (si este usuario era
//       el titular, su suscripción cae y arrastra las membresías; si era un
//       miembro, cae su fila de miembro; asignado_por también es CASCADE).
//       Un «usuario no encontrado» aquí (borrado concurrente) se trata como
//       éxito: es el estado final buscado. Si falla, la cuenta sigue viva y la
//       fila durable queda anotada para el operador.
//   7 · BARRIDO FINAL de Storage (por si entró un PDF entre el último listado
//       y el borrado) y CIERRE de la fila durable. Aquí ya no hay nada que
//       «desandar»: los fallos se anotan (nueva fila pendiente) y se responde
//       ok igual.
//   CONTEXTO: el correo y la contraseña del body NUNCA se loguean (solo
//   mensajes de error de servidor). Preflight CORS (permiso previo entre
//   orígenes) + cabeceras en toda respuesta.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { clienteAdmin, clienteUsuario, json, preflight } from '../_shared/payment_utils.ts';
import { rolDeJwt } from '../_shared/auth.ts';

const BUCKET_PDFS = 'plan_pdfs';
const TABLA_PENDIENTES = 'app_eliminacion_pendientes';
/** Objetos máximos por request de retiro: Supabase Storage rechaza `remove` con más de 1000 (H-10). */
const LOTE_RETIRO = 1000;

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

/** Anota en app_eliminacion_pendientes (tabla del operador, service_role) las rutas por retirar y devuelve el id de la fila para ir anotando el avance; null si no se pudo registrar (quien llama ABORTA sin retirar nada: sin constancia durable no hay borrado).
 *  Ej: 3 PDFs listados → fila pendiente id 7 con esas rutas. */
async function registrarPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  usuarioId: string,
  rutas: string[],
  detalle: string,
): Promise<number | null> {
  const { data, error } = await admin
    .from(TABLA_PENDIENTES)
    .insert({ usuario_id: usuarioId, bucket: BUCKET_PDFS, rutas, detalle: detalle.slice(0, 500) })
    .select('id')
    .single();
  if (error) {
    console.error(
      'eliminar-cuenta: FALLÓ el registro de limpieza pendiente (operador: revisar a mano):',
      error.message,
    );
    return null;
  }
  return (data as { id: number }).id;
}

/** Deja en la fila durable SOLO las rutas que siguen pendientes (las ya retiradas no se repiten). Nunca lanza: si la anotación falla queda la anterior, y reintentar un retiro ya hecho es inofensivo.
 *  Ej: lote 1 de 2 retirado → quedan las 900 rutas del lote 2. */
async function anotarPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  pendienteId: number,
  rutasRestantes: string[],
  detalle: string,
): Promise<void> {
  const { error } = await admin
    .from(TABLA_PENDIENTES)
    .update({
      rutas: rutasRestantes,
      detalle: detalle.slice(0, 500),
      actualizada_en: new Date().toISOString(),
    })
    .eq('id', pendienteId);
  if (error) {
    console.error('eliminar-cuenta: FALLÓ la actualización del pendiente:', error.message);
  }
}

/** Marca la fila durable como completada. Nunca lanza: la cuenta puede estar ya borrada y responder error no la resucita; si el cierre falla, el operador ve un pendiente sin rutas.
 *  Ej: retiro total + auth borrado → estado 'completada'. */
async function cerrarPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  pendienteId: number,
): Promise<void> {
  const ahora = new Date().toISOString();
  const { error } = await admin
    .from(TABLA_PENDIENTES)
    .update({ estado: 'completada', rutas: [], resuelta_en: ahora, actualizada_en: ahora })
    .eq('id', pendienteId);
  if (error) {
    console.error('eliminar-cuenta: FALLÓ el cierre del pendiente:', error.message);
  }
}

/** Retira los PDFs en lotes de ≤ LOTE_RETIRO (Supabase Storage rechaza requests con más de 1000 objetos, H-10) y tras cada lote deja anotado SOLO lo pendiente. Devuelve null si retiró todo o el mensaje del fallo (lo no retirado ya quedó anotado).
 *  Ej: 2500 rutas → 3 lotes (1000/1000/500); si el lote 2 falla, el pendiente queda con 1500. */
async function retirarPdfs(
  admin: ReturnType<typeof clienteAdmin>,
  rutas: string[],
  pendienteId: number | null,
): Promise<string | null> {
  for (let i = 0; i < rutas.length; i += LOTE_RETIRO) {
    const lote = rutas.slice(i, i + LOTE_RETIRO);
    let fallo: string | null = null;
    try {
      const { error } = await admin.storage.from(BUCKET_PDFS).remove(lote);
      if (error) fallo = error.message;
    } catch (e) {
      fallo = e instanceof Error ? e.message : 'error desconocido';
    }
    const restantes = fallo ? rutas.slice(i) : rutas.slice(i + lote.length);
    if (pendienteId !== null) {
      await anotarPendiente(
        admin,
        pendienteId,
        restantes,
        fallo ? `retiro falló: ${fallo}` : 'retiro en curso',
      );
    }
    if (fallo) return fallo;
  }
  return null;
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

  // 4 · LISTADO de Storage (solo lectura): si falla, se aborta con la cuenta
  //     INTACTA: todavía no se retiró ningún PDF ni se borró ninguna fila. Los
  //     de proyectos AJENOS donde el usuario era miembro viven bajo el prefijo
  //     del DUEÑO y quedan intactos.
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

  // 5 · REGISTRO DURABLE + RETIRO antes de borrar Auth (H-5): si la función
  //     muere a mitad (timeout, caída), la fila pendiente dice exactamente qué
  //     falta y el reintento continúa (retirar dos veces es inofensivo).
  let pendienteId: number | null = null;
  if (rutasPrevias.length > 0) {
    pendienteId = await registrarPendiente(
      admin,
      user.id,
      rutasPrevias,
      'retiro previo al borrado de auth',
    );
    if (pendienteId === null) return json({ error: 'error_interno' }, 500, req);
    const falloRetiro = await retirarPdfs(admin, rutasPrevias, pendienteId);
    if (falloRetiro) {
      console.error('eliminar-cuenta: retiro de storage previo al borrado:', falloRetiro);
      return json({ error: 'error_interno' }, 500, req);
    }
    // Carrera: un PDF subido mientras se retiraba. Se recoge antes de borrar
    // la cuenta para que deleteUser no choque con objetos en Storage.
    try {
      const frescas = await recogerRutasArchivos(admin, BUCKET_PDFS, user.id);
      if (frescas.length > 0) {
        const falloFrescas = await retirarPdfs(admin, frescas, pendienteId);
        if (falloFrescas) {
          console.error('eliminar-cuenta: retiro de sobrantes previo al borrado:', falloFrescas);
          return json({ error: 'error_interno' }, 500, req);
        }
      }
    } catch (e) {
      console.error(
        'eliminar-cuenta: re-listado previo al borrado:',
        e instanceof Error ? e.message : 'error desconocido',
      );
      await anotarPendiente(admin, pendienteId, [], 're-listado previo al borrado falló');
      return json({ error: 'error_interno' }, 500, req);
    }
  }

  // 6 · Borrado del usuario en Auth, con Storage ya tratado. Si esto falla, la
  //     cuenta sigue viva: la fila durable queda anotada para el operador y el
  //     reintento (que re-lista Storage) continúa donde quedó.
  const { error: errDel } = await admin.auth.admin.deleteUser(user.id);
  if (errDel && !esUsuarioNoEncontrado(errDel)) {
    console.error('eliminar-cuenta: deleteUser:', errDel.message);
    if (pendienteId !== null) {
      await anotarPendiente(admin, pendienteId, [], 'storage limpio; falló el borrado de auth');
    }
    return json({ error: 'error_interno' }, 500, req);
  }

  // 7 · Barrido final con la cuenta borrada (carrera del último instante) y
  //     cierre del registro durable. Ya no hay nada que deshacer: un fallo se
  //     anota para el operador y la respuesta sigue siendo ok.
  let detalleFallo: string | null = null;
  try {
    const sobrantes = await recogerRutasArchivos(admin, BUCKET_PDFS, user.id);
    if (sobrantes.length > 0) {
      const idSobrantes = await registrarPendiente(
        admin,
        user.id,
        sobrantes,
        'sobrantes tras el borrado',
      );
      detalleFallo = await retirarPdfs(admin, sobrantes, idSobrantes);
      if (!detalleFallo && idSobrantes !== null) await cerrarPendiente(admin, idSobrantes);
    }
  } catch (e) {
    detalleFallo = `re-listado tras el borrado: ${e instanceof Error ? e.message : 'error desconocido'}`;
    await registrarPendiente(admin, user.id, [], detalleFallo);
  }
  if (detalleFallo) {
    console.error('eliminar-cuenta: limpieza de storage tras el borrado:', detalleFallo);
  }
  if (pendienteId !== null) await cerrarPendiente(admin, pendienteId);

  return json({ ok: true }, undefined, req);
});
