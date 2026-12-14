/** Lee el rol guardado en un JWT (JSON Web Token, credencial de la cuenta) de Supabase para distinguir una cuenta autenticada de un visitante anónimo, sin decir qué licencias tiene.
 *  El segmento del medio va en base64url (alfabeto '-'/'_' sin relleno), así que se pasa a base64 estándar antes de atob(), que no acepta esos caracteres.
 *  Ej: 'Bearer a.eyJyb2xlIjoiYXV0aGVudGljYXRlZCJ9.b' → 'authenticated'.
 * @param authHeader Encabezado Authorization ('Bearer ...'; sin ese prefijo, el texto tal cual se usa como token).
 * @returns El valor de `role` que traiga el payload, o undefined si falta el segundo segmento, no es JSON válido o no trae `role`. */
export function rolDeJwt(authHeader: string): string | undefined {
  const seg = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;
  const payloadSeg = seg.split('.')[1];
  if (!payloadSeg) return undefined;
  try {
    const b64 = payloadSeg.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))) as {
      role?: string;
    };
    return payload.role;
  } catch {
    return undefined;
  }
}
