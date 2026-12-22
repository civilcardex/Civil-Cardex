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
// Flujo (en este orden) — H-02/H-5: Supabase no deja borrar una cuenta que todavía
// es dueña de objetos en Storage, así que Storage se retira ANTES de deleteUser;
// pero cada retiro queda respaldado por UNA fila durable que los reintentos
// REUTILIZAN y reconcilian (nunca una fila nueva huérfana por reintento), y el
// borrado de Auth se reintenta. Un fallo a mitad nunca queda sin constancia.
//   1 · JWT (JSON Web Token, credencial de la cuenta) del solicitante: rol
//       'authenticated' + getUser(); sin eso, 401 (la anon key sola es un JWT
//       válido de rol 'anon' — sin este check cualquiera quema invocaciones).
//       Idempotencia: si el JWT trae rol authenticated pero getUser() ya no
//       encuentra la cuenta, se mira el `sub` del token contra Auth por la vía
//       admin: si esa cuenta ya no existe, se reconcilia la limpieza pendiente
//       de SU prefijo y la respuesta es { ok: true, ya_eliminada: true }.
//       Si la cuenta SÍ existe (sesión muerta), sigue siendo 401 no_autenticado.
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
//   5 · RECONCILIACIÓN + RETIRO: si hay filas pendientes de intentos anteriores
//       se FUSIONAN en una sola (la más antigua) y se les suma el listado nuevo;
//       después se retira en lotes de ≤1000 objetos (límite de Supabase Storage
//       por request) anotando tras cada lote SOLO lo que falta. Si un lote falla
//       → 500 con la cuenta intacta y lo pendiente anotado; el reintento vuelve
//       a fusionar y continuar (retirar dos veces es inofensivo). Antes de
//       borrar la cuenta se re-lista una vez para recoger lo subido mientras se
//       retiraba.
//   6 · auth.admin.deleteUser(id) con hasta 3 intentos (espera creciente): el
//       paso destructivo de BD. Las FK reales resuelven en la misma sentencia:
//       app_pagos.user_id es ON DELETE SET NULL (migración 20261212000001: el
//       ledger se conserva anonimizado) y app_suscripciones_miembros cuelga
//       por CASCADE de auth.users y de app_suscripciones (si este usuario era
//       el titular, su suscripción cae y arrastra las membresías; si era un
//       miembro, cae su fila de miembro; asignado_por también es CASCADE).
//       Antes de intentarlo, la fila se sobresmarca como «auth_pendiente»
//       (Storage ya retirado): si deleteUser falla repetidamente, la cuenta aún
//       activa pero marcada deja constancia trazable y el siguiente intento
//       retoma aquí; un «usuario no encontrado» se trata como éxito (404).
//   7 · LIMPIEZA FINAL: con la cuenta ya borrada (o si el borrado previo la
//       dejó así), se reconcilia otra vez la fila durable, se re-lista Storage
//       y se retira lo que quede (por si entró un PDF entre el último listado y
//       el borrado). Aquí ya no hay nada que «desandar»: un fallo se anota y la
//       respuesta sigue siendo ok; el reintento del cliente la vuelve a retomar.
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
/** Intentos del borrado de Auth: un fallo transitorio (red, BD) no debe dejar el trabajo a medias. */
const INTENTOS_AUTH = 3;

/** Estados abiertos de la fila durable: si está en uno de ellos, la eliminación está en curso y el reintento la retoma/fusiona (migración 20261222000001).
 *  Ej: 'auth_pendiente' = PDFs ya retirados, falta el borrado de Auth. */
const ESTADOS_ABIERTOS = ['pendiente', 'en_curso', 'auth_pendiente'];

/** Fila mínima de app_eliminacion_pendientes que usa la reconciliación. */
type FilaPendiente = {
  id: number;
  rutas: string[] | null;
  intentos: number | null;
  estado?: string | null;
  actualizada_en?: string | null;
};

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

/** Fusiona las filas pendientes del usuario en UNA sola (la más antigua): une sus rutas sin repetir, suma un intento y descarta las duplicadas. Devuelve la fila activa o null si no había ninguna. LANZA si la lectura/actualización de la fila activa falla: sin constancia durable no se retira nada.
 *  Ej: filas [7: a,b] y [9: c] → fila 7 con [a,b,c], fila 9 'descartada'. */
async function reconciliarPendientes(
  admin: ReturnType<typeof clienteAdmin>,
  usuarioId: string,
): Promise<{ id: number; rutas: string[] } | null> {
  const { data, error } = await admin
    .from(TABLA_PENDIENTES)
    .select('id, rutas, intentos')
    .eq('usuario_id', usuarioId)
    .eq('bucket', BUCKET_PDFS)
    .in('estado', ESTADOS_ABIERTOS)
    .order('id', { ascending: true });
  if (error) throw new Error(error.message);
  const filas = (data ?? []) as FilaPendiente[];
  if (filas.length === 0) return null;
  const activa = filas[0];
  const rutas = [...new Set(filas.flatMap((fila) => fila.rutas ?? []))];
  const ahora = new Date().toISOString();
  const { error: errActiva } = await admin
    .from(TABLA_PENDIENTES)
    .update({ rutas, intentos: (activa.intentos ?? 0) + 1, actualizada_en: ahora })
    .eq('id', activa.id);
  if (errActiva) throw new Error(errActiva.message);
  for (const duplicada of filas.slice(1)) {
    const { error: errDuplicada } = await admin
      .from(TABLA_PENDIENTES)
      .update({
        estado: 'descartada',
        rutas: [],
        detalle: `fusionada en la fila ${activa.id}`,
        actualizada_en: ahora,
      })
      .eq('id', duplicada.id);
    if (errDuplicada) {
      console.error(
        'eliminar-cuenta: no se pudo descartar la fila duplicada:',
        errDuplicada.message,
      );
    }
  }
  return { id: activa.id, rutas };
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
    .insert({
      usuario_id: usuarioId,
      bucket: BUCKET_PDFS,
      rutas,
      estado: 'en_curso',
      detalle: detalle.slice(0, 500),
    })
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

/** Lee la fila durable por id para operar con compare-and-set (CAS, guardar si llega al valor leído). */
async function leerFilaPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  pendienteId: number,
): Promise<FilaPendiente | null> {
  const { data, error } = await admin
    .from(TABLA_PENDIENTES)
    .select('id, rutas, estado, actualizada_en')
    .eq('id', pendienteId);
  if (error) {
    console.error('eliminar-cuenta: FALLÓ la lectura del pendiente:', error.message);
    return null;
  }
  return ((data ?? [])[0] as FilaPendiente | undefined) ?? null;
}

/** Deja en la fila durable las rutas que siguen pendientes, FUSIONANDO con lo que haya en la fila (nunca pisa lo que otro request concurrente sumó: H-12).
 *  Compara y escribe (CAS, por `actualizada_en`): si otra request anotó en medio, la escritura no pisa y se reintenta sobre lo de ella.
 *  `rutasRetiradas` dice qué rutas YA salieron de Storage: esas sí se restan; las demás se conservan. Nunca lanza.
 *  Ej: la fila tiene [a] y otro request suma [b]; esta anota restantes [c] → queda [a,c] (b no se pierde). */
async function anotarPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  pendienteId: number,
  rutasRestantes: string[],
  detalle: string,
  rutasRetiradas: string[] = [],
): Promise<void> {
  const retiradas = new Set(rutasRetiradas);
  for (let intento = 0; intento < 3; intento++) {
    const fila = await leerFilaPendiente(admin, pendienteId);
    if (!fila) return;
    // Fila ya cerrada/descartada por otro request: no resucitarla.
    if (!ESTADOS_ABIERTOS.includes(fila.estado ?? '')) return;
    const fusion = [
      ...new Set([...(fila.rutas ?? []).filter((ruta) => !retiradas.has(ruta)), ...rutasRestantes]),
    ];
    const { data, error } = await admin
      .from(TABLA_PENDIENTES)
      .update({
        rutas: fusion,
        detalle: detalle.slice(0, 500),
        actualizada_en: new Date().toISOString(),
      })
      .eq('id', pendienteId)
      .eq('actualizada_en', fila.actualizada_en)
      .select('id');
    if (error) {
      console.error('eliminar-cuenta: FALLÓ la actualización del pendiente:', error.message);
      return;
    }
    if (data && data.length > 0) return;
    // Otro request anotó en medio (CAS fallido): se reintenta fusionando sobre lo suyo.
  }
  console.error(
    'eliminar-cuenta: FALLÓ la actualización del pendiente tras 3 intentos (concurrencia):',
    `id ${pendienteId}`,
  );
}

/** Marca la fila durable como completada SOLO si sigue abierta y no quedan rutas (con compare-and-set: si otro request sumó rutas en medio, no se cierra). Nunca lanza.
 *  Ej: otro request sumó un PDF tras tu retiro → la fila queda abierta y el reintento la retoma. */
async function cerrarPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  pendienteId: number,
): Promise<void> {
  for (let intento = 0; intento < 3; intento++) {
    const fila = await leerFilaPendiente(admin, pendienteId);
    if (!fila) return;
    if (!ESTADOS_ABIERTOS.includes(fila.estado ?? '')) return;
    if ((fila.rutas ?? []).length > 0) return;
    const ahora = new Date().toISOString();
    const { data, error } = await admin
      .from(TABLA_PENDIENTES)
      .update({ estado: 'completada', rutas: [], resuelta_en: ahora, actualizada_en: ahora })
      .eq('id', pendienteId)
      .eq('actualizada_en', fila.actualizada_en)
      .in('estado', ESTADOS_ABIERTOS)
      .select('id');
    if (error) {
      console.error('eliminar-cuenta: FALLÓ el cierre del pendiente:', error.message);
      return;
    }
    if (data && data.length > 0) return;
    // Otro request tocó la fila entre la lectura y el cierre: se re-lee antes de cerrar.
  }
  console.error('eliminar-cuenta: FALLÓ el cierre del pendiente tras 3 intentos (concurrencia)');
}

/** Sobresmarca la fila durable como 'auth_pendiente': Storage ya retirado, pendiente solo el borrado de Auth. Al siguiente intento la reanudación es automática (reconciliar la recoge por su estado). No toca `rutas` (fusión monotónica). Nunca lanza.
 *  Ej: deleteUser falló tras retirar → 'auth_pendiente'; el reintento entra, retira [] y reintenta Auth. */
async function marcarAuthPendiente(
  admin: ReturnType<typeof clienteAdmin>,
  pendienteId: number,
  detalle: string,
): Promise<void> {
  const { error } = await admin
    .from(TABLA_PENDIENTES)
    .update({
      estado: 'auth_pendiente',
      detalle: detalle.slice(0, 500),
      actualizada_en: new Date().toISOString(),
    })
    .eq('id', pendienteId)
    .in('estado', ESTADOS_ABIERTOS);
  if (error) {
    console.error('eliminar-cuenta: FALLÓ el marcado de auth pendiente:', error.message);
  }
}

/** Borra la cuenta en Auth con hasta `intentos` intentos y espera creciente. «No encontrado» cuenta como éxito (un intento anterior pudo borrarla y perderse la respuesta). Devuelve null si quedó borrada o el último mensaje de error.
 *  Ej: primer intento con error de red, segundo 404 → null (borrada). */
async function borrarUsuario(
  admin: ReturnType<typeof clienteAdmin>,
  usuarioId: string,
  intentos = INTENTOS_AUTH,
): Promise<string | null> {
  let ultimo: string | null = null;
  for (let intento = 1; intento <= intentos; intento++) {
    const { error } = await admin.auth.admin.deleteUser(usuarioId);
    if (!error || esUsuarioNoEncontrado(error)) return null;
    ultimo = error.message;
    console.error(`eliminar-cuenta: deleteUser (intento ${intento}/${intentos}):`, error.message);
    if (intento < intentos) await new Promise((r) => setTimeout(r, 250 * intento));
  }
  return ultimo ?? 'error desconocido';
}

/** Con la cuenta YA borrada: reconcilia la fila durable, re-lista el prefijo y retira lo que quede, cerrando la fila al terminar. Nunca lanza; un fallo queda en la fila (o en el log si ni eso).
 *  Ej: un timeout previo dejó 300 PDFs → se retiran y la fila pasa a 'completada'. */
async function limpiarTrasBorrado(
  admin: ReturnType<typeof clienteAdmin>,
  usuarioId: string,
): Promise<void> {
  let trabajo: { id: number; rutas: string[] } | null;
  try {
    trabajo = await reconciliarPendientes(admin, usuarioId);
  } catch (e) {
    // Sin reconciliación no se crea una fila nueva: duplicaría el trabajo previo.
    console.error(
      'eliminar-cuenta: reconciliación tras el borrado:',
      e instanceof Error ? e.message : 'error desconocido',
    );
    return;
  }
  let frescas: string[];
  try {
    frescas = await recogerRutasArchivos(admin, BUCKET_PDFS, usuarioId);
  } catch (e) {
    console.error(
      'eliminar-cuenta: re-listado tras el borrado:',
      e instanceof Error ? e.message : 'error desconocido',
    );
    return;
  }
  const todas = [...new Set([...(trabajo?.rutas ?? []), ...frescas])];
  if (todas.length === 0) {
    if (trabajo) await cerrarPendiente(admin, trabajo.id);
    return;
  }
  const pendienteId =
    trabajo?.id ??
    (await registrarPendiente(admin, usuarioId, todas, 'limpieza tras el borrado de auth'));
  if (pendienteId === null) return;
  // La fila reutilizada se actualiza ANTES de retirar: si la función muere a
  // mitad, el pendiente ya incluye lo re-listado ahora.
  if (trabajo) await anotarPendiente(admin, pendienteId, todas, 'limpieza tras el borrado');
  const fallo = await retirarPdfs(admin, todas, pendienteId);
  if (fallo) {
    console.error('eliminar-cuenta: limpieza de storage tras el borrado:', fallo);
    return;
  }
  await cerrarPendiente(admin, pendienteId);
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
        rutas.slice(0, fallo ? i : i + lote.length),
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
    // La cuenta ya no existe: se retoma la limpieza que un intento previo pudo
    // dejar a medias. El gateway (verify_jwt=true en config.toml) ya validó la
    // firma del token, así que `sub` es el titular real y solo se toca SU
    // prefijo; retirar dos veces es inofensivo.
    await limpiarTrasBorrado(admin, sub);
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

  // 5 · RECONCILIACIÓN + REGISTRO DURABLE + RETIRO antes de borrar Auth: si un
  //     intento anterior dejó pendientes, se reutiliza SU fila (nunca una nueva
  //     huérfana) y se le suman las rutas del listado actual. Si la función
  //     muere a mitad (timeout, caída), la fila dice exactamente qué falta y el
  //     reintento continúa (retirar dos veces es inofensivo).
  let previo: { id: number; rutas: string[] } | null;
  try {
    previo = await reconciliarPendientes(admin, user.id);
  } catch (e) {
    console.error(
      'eliminar-cuenta: reconciliación de pendientes:',
      e instanceof Error ? e.message : 'error desconocido',
    );
    return json({ error: 'error_interno' }, 500, req);
  }
  const aRetirar = [...new Set([...(previo?.rutas ?? []), ...rutasPrevias])];
  let pendienteId: number | null = previo?.id ?? null;
  // La fila durable se crea SIEMPRE al arrancar la eliminación (H-1): aunque la
  // cuenta no tenga PDFs, un deleteUser que falle deja registro trazable con
  // estado 'en_curso' y el siguiente intento lo retoma; sin ella, un fallo de
  // Auth no dejaba constancia de que la eliminación había empezado.
  if (pendienteId === null) {
    pendienteId = await registrarPendiente(
      admin,
      user.id,
      aRetirar,
      'eliminación iniciada (retiro previo al borrado de auth)',
    );
    if (pendienteId === null) return json({ error: 'error_interno' }, 500, req);
  } else if (aRetirar.length > 0) {
    await anotarPendiente(admin, pendienteId, aRetirar, 'retiro previo al borrado de auth');
  }
  if (aRetirar.length > 0) {
    const falloRetiro = await retirarPdfs(admin, aRetirar, pendienteId);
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

  // 6 · Borrado del usuario en Auth (con reintentos), ya sin objetos propios en
  //     Storage. La fila queda sobresmarcada como 'auth_pendiente' ANTES de
  //     intentarlo: si deleteUser falla repetidamente, la cuenta (aún activa pero
  //     ya marcada en curso) deja constancia trazable y el siguiente intento
  //     retoma aquí sin perder estado. Un «no encontrado» es éxito (H-12: 404).
  if (pendienteId !== null) {
    await marcarAuthPendiente(admin, pendienteId, 'retiro completado; borrado de auth en curso');
  }
  const falloAuth = await borrarUsuario(admin, user.id);
  if (falloAuth) {
    if (pendienteId !== null) {
      await marcarAuthPendiente(
        admin,
        pendienteId,
        `storage retirado; auth pendiente: ${falloAuth}`,
      );
    }
    return json({ error: 'error_interno' }, 500, req);
  }

  // 7 · Limpieza final con la cuenta borrada (carrera del último instante),
  //     reconciliando la fila durable y cerrándola. Ya no hay nada que
  //     «desandar»: un fallo se anota y la respuesta sigue siendo ok.
  await limpiarTrasBorrado(admin, user.id);

  return json({ ok: true }, undefined, req);
});
