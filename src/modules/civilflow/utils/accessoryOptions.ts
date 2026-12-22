import { ACCESORIOS_HIDRO, SAN_ACCESORIOS, GAS_ACCESORIOS } from '../constants';
import { ESP_DEF, type EspAcc } from '../lib/rci/tables.ts';
import { ESP_CORTOS } from './rci/rowsModel/brazoAccessories.ts';

/**
 * Accesorios EXCLUSIVOS de rci (Red Contra Incendio): los rociadores (colgante, montante,
 * colgante seco, de pared, oculto, que fluye) y los soportes/riostras sísmicas, incluidos los
 * legados que se siguen LEYENDO del dibujo. En el resto de redes no significan nada y se
 * ocultan de los selectores y de las tablas de af/ac.
 * Ej: el panel de af no muestra "Soporte sísmico transversal".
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
  'colganteTransversal',
  'colganteLongitudinal',
  'colgante',
]);

/** Variantes legadas que el MENÚ ya no ofrece (el dibujo viejo se conserva y se lee igual):
 *  colganteLongitudinal → riostra longitudinal; colgante (colgante de gravedad) se retiró del
 *  menú a pedido del usuario. No se borran del catálogo para no perder piezas existentes. */
const RCI_MENU_LEGADO = new Set<string>(['colganteLongitudinal', 'colgante']);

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
    /* RCI en cuerpo de ramal (ped. usuario): MISMA lista que el modal de accesorios del
     * brazo (NFPA 13 · longitudes equivalentes): primero los 6 estáticos (FIT_INFO en
     * brazoAccessories.ts), después los especiales del catálogo del proyecto (Entradas,
     * dinámicos; sin catEsp explícito, los de ESP_DEF como hace el modal) con la misma
     * etiqueta «Nombre (COD)», y al final los rociadores y riostras propios de rci, que
     * solo existen en el dibujo. Fuera: el resto del catálogo HIDRO genérico y las
     * variantes teeLado/teeLlaveTerminal/codo90rm (siguen contando si ya están puestas). */
    const ESTATICOS_RCI: { value: string; label: string }[] = [
      { value: 'codo45rc', label: 'Codo 45°' },
      { value: 'codo90rc', label: 'Codo 90°' },
      { value: 'codo90rl', label: 'Codo 90° radio largo' },
      { value: 'teeDirecto', label: 'Tee' },
      /* La mariposa va como especial del catálogo (VM): una sola entrada en el desplegable. */
      { value: 'valvCompuerta', label: 'Válvula compuerta' },
      { value: 'valvCheque', label: 'Válvula retención' },
    ];
    const base: { value: string; label: string }[] = [];
    const agregar = (value: string, label: string): void => {
      if (!base.some((o) => o.value === value)) base.push({ value, label });
    };
    for (const o of ESTATICOS_RCI) agregar(o.value, o.label);
    for (const e of catEsp ?? ESP_DEF()) {
      const cod = String(e.cod ?? '')
        .trim()
        .toUpperCase();
      if (!cod) continue;
      const nombre = ESP_CORTOS[cod] || String(e.nombre ?? '').trim() || cod;
      agregar(cod, `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} (${cod})`);
    }
    for (const a of ACCESORIOS_HIDRO.filter(
      (x) => RCI_ACCESORIOS.has(x.id) && !RCI_MENU_LEGADO.has(x.id),
    ))
      agregar(a.id, a.nombre);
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
