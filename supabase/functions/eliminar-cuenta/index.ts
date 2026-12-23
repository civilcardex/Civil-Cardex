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
//
// La orquestación vive en deleteAccount.ts; aquí queda la entrada Deno.serve.

import { json, preflight } from '../_shared/payment_utils.ts';
import { eliminarCuenta } from './deleteAccount.ts';

Deno.serve(async (req: Request) => {
  // Preflight CORS (permiso previo entre orígenes): functions.invoke manda Authorization/apikey ⇒ el navegador
  // exige OPTIONS antes del POST real (sin esto toda llamada browser muere aquí).
  if (req.method === 'OPTIONS') return preflight(req);
  if (req.method !== 'POST') return json({ error: 'metodo_no_permitido' }, 405, req);
  return eliminarCuenta(req);
});
