import { perfilRciDe } from '../../constants/rciCountryStandards.ts';
import type { RciState } from '../../lib/rci/types.ts';

/* PAÍS → NORMATIVA (ped. usuario): corre en la CARGA del estado, no en un efecto aparte — al
 * montar estadoRef es null y el efecto no volvería a correr (país nunca aplicado); también
 * corre al cambiar el país con el módulo abierto (proy.pais es dep del efecto de carga). */
/** Aplica la normativa del país del proyecto: si meta.pais difiere, reemplaza el perfil local
 *  por el del país; si coincide, solo resuelve los exige vacíos o «Por determinar» y conserva
 *  lo digitado. Ej: proyecto 'Perú' con estado de 'Colombia' → codLocal, refRoc, exigeSP y
 *  sismo del perfil peruano y meta.pais = 'Perú'; segunda pasada → solo resuelve vacíos. */
export function aplicarPerfilPais(e: RciState, pais: string | undefined): RciState {
  const nuevo = (pais || 'Colombia').trim();
  const p = perfilRciDe(nuevo);
  if ((e.meta.pais || '').trim() === nuevo) {
    const { exigeSP, exigeRoc, reqSismo } = e.local;
    /* Sin «Por determinar»: vacío o valor heredado viejo se resuelve con el perfil del país. */
    const exige = (v: string | undefined, def: 'Sí' | 'No') =>
      v === '' || v == null || v === 'Por determinar' ? def : v;
    return {
      ...e,
      local: {
        ...e.local,
        exigeSP: exige(exigeSP, p.exigeSP),
        exigeRoc: exige(exigeRoc, p.exigeRoc),
        reqSismo: reqSismo === '' || reqSismo == null ? (p.reqSismo ? 'Sí' : 'No') : reqSismo,
      },
    };
  }
  const L = { ...e.local };
  L.codLocal = p.codLocal;
  L.exigeRoc = p.exigeRoc;
  L.refRoc = p.refRoc;
  L.exigeSP = p.exigeSP;
  L.refSP = p.refSP;
  L.adopNac = p.adopNac;
  L.normElec = p.normElec;
  /* Sísmico: el perfil manda en las dos direcciones — país con regla sísmica la enciende con
   * su norma/parámetro; país sin regla la apaga (antes quedaba encendido del país anterior). */
  L.reqSismo = p.reqSismo ? 'Sí' : 'No';
  if (p.reqSismo) {
    L.normSis = p.normSis || L.normSis;
    L.parSismo = p.parLabel || L.parSismo;
  }
  return { ...e, meta: { ...e.meta, pais: nuevo }, local: L };
}
