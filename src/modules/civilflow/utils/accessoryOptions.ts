import { ACCESORIOS_HIDRO, SAN_ACCESORIOS, GAS_ACCESORIOS } from '../constants';
import type { EspAcc } from '../lib/rci/tables.ts';

/**
 * Accesorios EXCLUSIVOS de rci (Red Contra Incendio): los 5 rociadores (colgante, montante,
 * colgante seco, de pared, oculto, que fluye) y las 3 riostras sísmicas. En el resto de redes
 * no significan nada y se ocultan de los selectores y de las tablas de af/ac.
 * Ej: el panel de af no muestra "Riostra sísmica transversal".
 */
export const RCI_ACCESORIOS = new Set<string>([
  'rociador',
  'rociadorMontante',
  'rociadorSeco',
  'rociadorOculto',
  'rociadorArea',
  'riostraLat',
  'riostraLon',
  'riostra4v',
]);

/**
 * Opciones del dropdown de accesorios según la red: cada red admite un subconjunto del catálogo
 * (san (Sanitaria) sin codos de ventilación; vent (Ventilacion) sin sifón; af/ac sin tees directas...).
 * @param netId código de red (af, ac, san, ll, gas, vent, rci...).
 * @returns lista `{value, label}` para el selector; vacía si la red no admite cuerpos.
 */
export function getAccessoryOptions(netId: string, catEsp?: EspAcc[]) {
  if (netId === 'san') {
    return SAN_ACCESORIOS.filter(
      (a) =>
        a.id === 'codo90rmSube' ||
        a.id === 'codo90rmBaja' ||
        a.id === 'codoReventilado' ||
        a.id === 'sifon',
    ).map((a) => ({ value: a.id, label: a.nombre }));
  }
  if (netId === 'vent') {
    // La ventilación no admite sifón ni codo reventilado (ambos son de la rama sanitaria).
    // 'tapon' (Tapón de limpieza) fuera de los CUERPOS (orig. usuario pt. 7) — sigue existiendo
    // como accesorio de extremo/menú.
    return SAN_ACCESORIOS.filter(
      (a) => a.id !== 'sifon' && a.id !== 'codoReventilado' && a.id !== 'tapon',
    ).map((a) => ({ value: a.id, label: a.nombre }));
  }
  if (netId === 'll') {
    // 'tapon' (Tapón de limpieza) fuera de los CUERPOS (orig. usuario pt. 7).
    return SAN_ACCESORIOS.filter((a) => a.id !== 'tapon').map((a) => ({
      value: a.id,
      label: a.nombre,
    }));
  }
  if (netId === 'gas') {
    // PUNTO 7b: 'teeTapon' ("Tapón soldado") fuera de los cuerpos de gas también.
    return GAS_ACCESORIOS.filter((a) => a.id !== 'teeTapon').map((a) => ({
      value: a.id,
      label: a.nombre,
    }));
  }
  if (netId === 'rci') {
    /* RCI en cuerpo de ramal (ped. usuario): SOLO los accesorios típicos del modal de
     * accesorios del brazo (codo 45°, codo 90° corto/medio/largo y tee), los rociadores y
     * riostras propios, y los especiales del catálogo del proyecto (Entradas). Fuera:
     * válvulas de agua, reducciones y el resto del catálogo HIDRO genérico. */
    const TIPICOS_RCI = new Set([
      'codo45rc',
      'codo90rc',
      'codo90rm',
      'codo90rl',
      'teeDirecto',
      'teeLado',
      'teeLlaveTerminal',
    ]);
    const porId = new Map(ACCESORIOS_HIDRO.map((a) => [a.id, a]));
    const base: { value: string; label: string }[] = [];
    const agregar = (value: string, label: string): void => {
      if (!base.some((o) => o.value === value)) base.push({ value, label });
    };
    for (const id of TIPICOS_RCI) {
      const a = porId.get(id);
      if (a) agregar(a.id, a.id === 'codo90rm' ? 'Codo medio 90°' : a.nombre);
    }
    for (const a of ACCESORIOS_HIDRO.filter((x) => RCI_ACCESORIOS.has(x.id)))
      agregar(a.id, a.nombre);
    for (const e of catEsp ?? []) {
      const cod = String(e.cod ?? '')
        .trim()
        .toUpperCase();
      if (cod) agregar(cod, String(e.nombre ?? '').trim() || cod);
    }
    return base;
  }
  if (['af', 'ac', 'rec'].includes(netId)) {
    // AF/AC (cuerpos, ped. usuario 2026-10-29): SIN reducción/ampliación/otros (cat 'Otros'),
    // SIN llave terminal pelada (solo teeLlaveTerminal). Los codos sube/baja SÍ se ofrecen en
    // cuerpo (la polaridad la resuelve el pase geométrico) — igual que teeSube/teeBaja.
    // teeDirecto excluida: la detecta el pase geométrico. teeTapon/teeReduccion/teeLado
    // excluidas de este dropdown.
    // 'rociador' + riostras sísmicas SOLO rci (Red Contra Incendio): los rociadores son el
    // terminal de descarga que la extracción de diseño cuenta — en af/ac/rec no significan nada
    // y no se ofrecen. En rci se siguen viendo además las válvulas de agua (comportamiento
    // actual intacto).
    return ACCESORIOS_HIDRO.filter(
      (a) =>
        (a.cat !== 'Otros' && a.cat !== 'Codos' && a.cat !== 'Tees' && a.id !== 'tapon') ||
        a.id === 'codo90rm' ||
        a.id === 'codo90rmSube' ||
        a.id === 'codo90rmBaja' ||
        a.id === 'teeSube' ||
        a.id === 'teeBaja' ||
        a.id === 'teeLlaveTerminal',
    )
      .filter((a) => a.id !== 'llaveTerminal')
      .filter((a) => netId === 'rci' || !RCI_ACCESORIOS.has(a.id))
      .map((a) =>
        a.id === 'codo90rm'
          ? { value: a.id, label: 'Codo medio 90°' }
          : a.id === 'codo90rmSube'
            ? { value: a.id, label: 'Codo 90° sube' }
            : a.id === 'codo90rmBaja'
              ? { value: a.id, label: 'Codo 90° baja' }
              : { value: a.id, label: a.nombre },
      );
  }
  return [];
}
