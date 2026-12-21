// Lista cerrada del lote sintético descrito en README. Cambiar de lote requiere revisión.
export const STAGING = 'https://saecaqetnmytqcdplral.supabase.co';
export const PROYECTO = '1162bcf5-0480-4593-a2b5-22222603111e';
export const CUENTA = 'perf-staging@civilcardex.com';

export function validarLote(env, escenario, vus) {
  if (![STAGING, STAGING + '/'].includes(env.SUPABASE_URL) || env.K6_CONFIRMA_STAGING !== '1')
    throw new Error('Se requiere CivilCardex-Staging y K6_CONFIRMA_STAGING=1');
  if (env.TEST_EMAIL !== CUENTA || env.STAGING_PROYECTO_ID !== PROYECTO)
    throw new Error('Cuenta o proyecto fuera del lote sintético');
  if (!['autosave', 'manager', 'rci'].includes(escenario)) throw new Error('Escenario desconocido');
  if (!Number.isSafeInteger(vus) || vus < 1) throw new Error('Cantidad de usuarios inválida');
  if (escenario !== 'autosave') return [];

  if (env.STAGING_PLANO_ID !== undefined)
    throw new Error('Sustituye STAGING_PLANO_ID por STAGING_PLANO_IDS con el lote explícito');
  if (![undefined, '0', '1'].includes(env.STAGING_PLANO_POR_VU))
    throw new Error('STAGING_PLANO_POR_VU debe ser 0 o 1');
  const ids = (env.STAGING_PLANO_IDS || '').split(',').map((s) => {
    if (!/^[1-9]\d*$/.test(s) || !Number.isSafeInteger(Number(s)))
      throw new Error('STAGING_PLANO_IDS requiere identificadores enteros positivos');
    return Number(s);
  });
  if (new Set(ids).size !== ids.length) throw new Error('Planos duplicados');
  const distribuidos = env.STAGING_PLANO_POR_VU === '1';
  if (distribuidos ? ids.length < vus : ids.length !== 1)
    throw new Error('El lote debe cubrir a cada usuario o contener un único plano compartido');
  return ids;
}

// Solo lecturas antes de habilitar cualquier escritura. Compara por identidad, no por orden.
export function comprobarDestinos(escenario, ids, cuenta, leer) {
  if (!cuenta?.id || cuenta.email !== CUENTA) throw new Error('Sesión ajena al lote');
  const tabla = escenario === 'manager' ? 'cm_proyectos' : 'cf_proyectos';
  const proyectos = leer(tabla + '?select=id,user_id&id=eq.' + PROYECTO);
  if (proyectos.length !== 1 || proyectos[0].id !== PROYECTO || proyectos[0].user_id !== cuenta.id)
    throw new Error('Proyecto ausente o de otro propietario');
  for (let i = 0; i < ids.length; i += 100) {
    const bloque = ids.slice(i, i + 100);
    const pendientes = new Set(bloque);
    const filas = leer('cf_planos?select=id,user_id,proyecto_id&id=in.(' + bloque.join(',') + ')');
    for (const fila of filas) {
      if (
        fila.user_id !== cuenta.id ||
        fila.proyecto_id !== PROYECTO ||
        !pendientes.delete(fila.id)
      )
        throw new Error('Plano fuera del lote sintético');
    }
    if (pendientes.size) throw new Error('Faltan planos del lote sintético');
  }
}

export function planoParaUsuario(ids, vu) {
  const id = ids[ids.length === 1 ? 0 : vu - 1];
  if (!Number.isSafeInteger(id)) throw new Error('Usuario sin plano autorizado');
  return id;
}
