/** Prepara el accesorio que se instala en la punta del ramal. Ej: un rociador nuevo empieza sin flujo hasta que se active. */
import { matchDiamOption } from '../../utils/diamOptionMatch.ts';
import { valorRociadorNuevo } from '../../lib/PlanoEngine/RCIAutoDraw.ts';

/** Campo del extremo del ramal donde va el accesorio: inicio o fin del trazo. Ej: punta inicial -> 'accesorioInicio'. */
export type EndAccessoryField = 'accesorioInicio' | 'accesorioFin';

/** Ramal mínimo que la transición necesita: qué accesorio había y su diámetro. Ej: ramal de 1/2" sin accesorio en el fin -> el nuevo hereda 1/2". */
export interface EndAccessorySelElement {
  net?: string;
  diametro?: string;
  accesorioInicio?: string;
  accesorioFin?: string;
}

/** Entrada pura del cambio de extremo. Ej: net 'san' (Sanitaria) con val 'sifon' en Fin se rechaza. */
export interface PrepararCambioExtremoInput {
  net: string;
  field: EndAccessoryField;
  val: string;
  selElement: EndAccessorySelElement;
  diamList: Array<{ n: string }>;
  /** Booleano ya calculado por el componente (nivel entre ramales prohibido). Ej: false en un tee apaga el codo. */
  esCodoNivelPermitido?: boolean;
  /** Booleano ya calculado por el componente (tee de ventilación salta polaridad). Ej: true en un tee deja pasar. */
  esVentTee?: boolean;
  /** Booleano ya calculado por el componente (polaridad del codo frente al flujo). Ej: false con sube pide invertir. */
  polaridadOk?: boolean;
}

/** Resultado del cambio de extremo: actualizaciones listas para escribir, o rechazo con su alerta. Ej: sifón en Fin que recibe flujo -> rechazo sin tocar el ramal. */
export type PrepararCambioExtremoResult =
  | { ok: true; updates: Record<string, unknown>; valor: string; oldVal: string }
  | { ok: false; titulo: string; mensaje: string };

const CODOS_SUBE_BAJA = new Set(['codoSube', 'codoBaja', 'codo90rmSube', 'codo90rmBaja']);

/** Decide el accesorio de un extremo (san (Sanitaria) sifón, llave terminal y polaridad) y sus diámetros. Ej: ramal sin accesorio y con 1/2" hereda ese diámetro en el accesorio nuevo. */
export function prepararCambioExtremo(
  input: PrepararCambioExtremoInput,
): PrepararCambioExtremoResult {
  const { field, val, selElement, diamList } = input;
  const net = input.net || selElement.net || '';
  if (val === 'sifon' && net === 'san') {
    if (field === 'accesorioFin') {
      return {
        ok: false,
        titulo: 'Revisar ubicación del sifón',
        mensaje: 'El sifón no puede recibir flujo.',
      };
    }
  }
  if ((val === 'llaveTerminal' || val === 'teeLlaveTerminal') && field === 'accesorioInicio') {
    return {
      ok: false,
      titulo: 'Revisar ubicación llave terminal',
      mensaje: 'La llave terminal debe recibir el flujo.',
    };
  }
  if (CODOS_SUBE_BAJA.has(val)) {
    if (input.esCodoNivelPermitido === false) {
      return {
        ok: false,
        titulo: 'Codo de nivel no permitido aquí',
        mensaje:
          'Los codos sube/baja solo pueden ubicarse entre el cuerpo del ramal y sus extremos, no en intersecciones entre ramales.',
      };
    }
    if (!input.esVentTee && input.polaridadOk === false) {
      const isSube = val === 'codoSube' || val === 'codo90rmSube';
      return {
        ok: false,
        titulo: 'Polaridad de codo incorrecta',
        mensaje: isSube
          ? 'El codo 90° sube exige que la cola de la flecha apunte a este extremo (el flujo debe salir de aquí hacia el codo). Invierte la dirección del ramal o usa "baja".'
          : 'El codo 90° baja exige que la cabeza de la flecha apunte a este extremo (el flujo debe llegar aquí desde el codo). Invierte la dirección del ramal o usa "sube".',
      };
    }
  }
  const oldVal = selElement[field] || '';
  /* RCI (Red Contra Incendio): rociador nuevo = «No fluye» — también cuando reemplaza OTRO accesorio (codo →
     rociador). Al cambiar de tipo un rociador existente se conserva su estado. */
  const valor = net === 'rci' && !/rociador/i.test(oldVal) ? valorRociadorNuevo(val) : val;
  const updates: Record<string, unknown> = { [field]: valor };
  const fieldDiam: 'diametroInicio' | 'diametroFin' =
    field === 'accesorioInicio' ? 'diametroInicio' : 'diametroFin';
  // Al asignar accesorio: sifón siempre 2", resto hereda o 2"
  if (valor && !oldVal) {
    if (valor === 'sifon') updates[fieldDiam] = '2"';
    else {
      const resolvedFromRamal = matchDiamOption(diamList, selElement.diametro);
      updates[fieldDiam] = resolvedFromRamal || '2" — 50 mm';
    }
  }
  // Propagar el diámetro del accesorio al ramal si este estaba vacío.
  if (valor && !selElement.diametro) {
    const accDiam = updates[fieldDiam] as string | undefined;
    if (accDiam) updates.diametro = accDiam;
  }
  return { ok: true, updates, valor, oldVal };
}
