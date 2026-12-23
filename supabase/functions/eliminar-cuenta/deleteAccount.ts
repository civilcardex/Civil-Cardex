// deleteAccount.ts — orquestación completa de la edge eliminar-cuenta.
// Orden del flujo: identidad → parámetros → re-autenticación → listado Storage (sin mutar) →
// reconciliar/registrar fila durable → retiro en lotes → re-listado → auth_pendiente →
// deleteUser con reintentos → limpieza final y cierre de la fila durable.

import { clienteAdmin, json } from '../_shared/payment_utils.ts';
import {
  correoCoincide,
  identificarSolicitante,
  leerCredenciales,
  reautenticar,
  rolDeJwt,
} from './authentication.ts';
import { BUCKET_PDFS, recogerRutasArchivos, retirarPdfs } from './storageCleanup.ts';
import {
  anotarPendiente,
  borrarUsuario,
  cerrarPendiente,
  marcarAuthPendiente,
  reconciliarPendientes,
  registrarPendiente,
} from './pendingDeletion.ts';

/** Orquesta el borrado de cuenta de punta a punta y responde según el contrato de la edge.
 *  Ej: POST con contraseña correcta → { ok: true }; reintento de una cuenta ya borrada → { ok: true, ya_eliminada: true }. */
export async function eliminarCuenta(req: Request): Promise<Response> {
  // 1 · Identidad del solicitante. La clave anónima es un JWT (JSON Web Token) válido (rol 'anon'): sin este check
  //     un atacante sin cuenta quema invocaciones edge + getUser() por request hasta el 401.
  const authHeader = req.headers.get('Authorization') ?? '';
  const rolJwt = rolDeJwt(authHeader);
  if (rolJwt !== 'authenticated') return json({ error: 'no_autenticado' }, 401, req);

  // 2 · Parámetros saneados ANTES de la identidad: el reintento idempotente de
  //     abajo lee el correo y la contraseña del body igual que el flujo normal.
  const credenciales = await leerCredenciales(req);
  if (!credenciales) return json({ error: 'parametros_invalidos' }, 400, req);
  const { email, password } = credenciales;

  const admin = clienteAdmin();

  // 1b · Sesión viva o cuenta ya borrada: getUser() ya no encuentra al titular
  //      tanto si la sesión murió como si la cuenta fue borrada (reintento tras
  //      un timeout del cliente). El `sub` del token, buscado en Auth por la
  //      vía admin, distingue los dos casos sin fiarse de la firma: cuenta que
  //      existe → 401 (que reingrese); cuenta que no existe → ya_eliminada.
  const solicitante = await identificarSolicitante(req, authHeader, admin);
  if (solicitante.tipo === 'no_autenticado') {
    return json({ error: 'no_autenticado' }, 401, req);
  }
  if (solicitante.tipo === 'ya_eliminada') {
    // La cuenta ya no existe: se retoma la limpieza que un intento previo pudo
    // dejar a medias. El gateway (verify_jwt=true en config.toml) ya validó la
    // firma del token, así que `sub` es el titular real y solo se toca SU
    // prefijo; retirar dos veces es inofensivo.
    const sub = solicitante.sub;
    await limpiarTrasBorrado(admin, sub);
    return json({ ok: true, ya_eliminada: true }, undefined, req);
  }
  const user = solicitante.user;

  // El correo confirma CUÁL cuenta se borra (no basta el JWT: es la confirmación tecleada).
  if (!correoCoincide(email, user.email)) {
    return json({ error: 'correo_no_coincide' }, 400, req);
  }

  // 3 · Re-autenticación con la contraseña actual (cliente anónimo: prueba las
  //     credenciales sin session de por medio). Sin contraseña correcta no se
  //     borra nada — ni siquiera el Storage.
  if (!(await reautenticar(email, password, user.id))) {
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
}

/** Con la cuenta YA borrada: reconcilia la fila durable, re-lista el prefijo y retira lo que quede, cerrando la fila al terminar. Nunca lanza; un fallo queda en la fila (o en el log si ni eso).
 *  Ej: un timeout previo dejó 300 PDFs → se retiran y la fila pasa a 'completada'. */
export async function limpiarTrasBorrado(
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
