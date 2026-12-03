/** Fuentes RCI (Red Contra Incendio): la lista de pisos (uno por plano confirmado) que alimenta
 *  a extraerGris. Módulo PURO (sin React ni window) que concentra la lógica que vivía inline en
 *  RCIDesign: acumular los EV_TRAZOS_SAVED agrupados entre renders, decidir qué fuentes se
 *  re-leen del storage y podar las de planos borrados. Ej: dos guardados (planos 3 y 7) antes
 *  del render → los DOS se re-leen; antes una marca escalar pisaba al primero y el plano 3
 *  quedaba con su doc de trazos rancio. */
import type { DrawingData } from '../drawingSyncTypes.ts';
import type { TrazosSavedDetail } from '../fixtureEvents.ts';
import type { Piso } from '../../lib/shared/projectTypes.ts';
import { pisoLbl } from '../../constants/index.ts';
import type { PisoRciFuente } from './extract.ts';

/** Plano mínimo que seleccionarFuentes necesita (estructural con PlanItem de PlansContext):
 *  solo identidad y confirmación — el consumidor pasa su lista de planos tal cual. */
export interface PlanoRciEntrada {
  id: number;
  name: string;
  nivel: number | null;
  status: string;
}

/** Entrada del índice de fuentes por plano: su firma de identidad y la fuente ya leída.
 *  Ej: { firma: 'p1|1|Planta|1|0', fuente: { planId: '5', … } }. */
export interface EntradaFuenteRci {
  firma: string;
  fuente: PisoRciFuente;
}

/** Acumulador de eventos EV_TRAZOS_SAVED agrupados entre renders: reemplaza a la marca escalar
 *  que solo recordaba el ÚLTIMO plano (los eventos previos del grupo se perdían). Ej: con
 *  cambiados {'3','7'} la selección re-lee 3 y 7 y reutiliza el resto. */
export interface AcumuladorTrazos {
  /** Ids de plano (como texto) tocados por eventos de ESTE proyecto en el grupo actual. */
  cambiados: Set<string>;
  /** Llegó un evento SIN identidad (emisor antiguo): re-leer TODAS las fuentes del proyecto. */
  invalidarTodas: boolean;
}

/** Acumulador vacío, listo para registrar eventos. */
export function nuevoAcumulador(): AcumuladorTrazos {
  return { cambiados: new Set<string>(), invalidarTodas: false };
}

/** Acumula un EV_TRAZOS_SAVED: sin identidad (detalle null) marca invalidarTodas (prevalece
 *  sobre la lista); de OTRO proyecto lo ignora y devuelve false; válido apunta el plano en
 *  cambiados (ACUMULA: A+B antes del render → ambos re-leen) y devuelve true.
 *  Ej: registrarEvento(acc, { proyectoId: 'p1', planoId: 3 }, 'p1') → cambiados {'3'}. */
export function registrarEvento(
  acumulador: AcumuladorTrazos,
  detalle: TrazosSavedDetail | null,
  proyectoActivo: string,
): boolean {
  if (!detalle) {
    acumulador.invalidarTodas = true;
    return true;
  }
  if (detalle.proyectoId !== proyectoActivo) return false;
  acumulador.cambiados.add(String(detalle.planoId));
  return true;
}

/** Firma de identidad de la fuente de un plano: proyecto, nivel, nombre y piso (n y npt
 *  (Nivel de Piso Topografico)). Cambia cualquiera y la entrada se re-lee (nunca queda rancia).
 *  Ej: renombrar el piso o su npt cambia la firma aunque el plano sea el mismo. */
export function firmaFuente(
  plano: PlanoRciEntrada,
  piso: Piso | undefined,
  proyecto: string,
): string {
  return `${proyecto}|${plano.nivel}|${plano.name}|${piso?.n}|${piso?.npt}`;
}

/** Selecciona las fuentes de los planos CONFIRMADOS: reutiliza la caché (clave
 *  `${proyecto}|${id}`) mientras la firma no cambie y el plano no esté marcado; con
 *  invalidarTodas re-lee TODAS. Cada re-lectura pasa por leerDoc (el consumidor inyecta su
 *  loadFromStorage — aquí no se toca storage) y actualiza la caché; al final poda las claves
 *  de planos ya inexistentes (poda por clave COMPLETA: con dos proyectos no borra la del otro
 *  por id coincidente). Ej: eventos de 3 y 7 → leerDoc se llama para 3 y 7, el resto sale de
 *  caché con la MISMA referencia de fuente. */
export function seleccionarFuentes(
  acumulador: AcumuladorTrazos,
  planes: readonly PlanoRciEntrada[],
  pisos: readonly Piso[],
  cacheFuentes: Map<string, EntradaFuenteRci>,
  leerDoc: (planId: number) => DrawingData | null,
  proyectoActivo: string,
): PisoRciFuente[] {
  const pisoPorNivel = new Map<string, Piso>();
  for (const p of pisos) pisoPorNivel.set(String(p.n), p);
  const out: PisoRciFuente[] = [];
  const clavesVivas = new Set<string>();
  for (const plano of planes) {
    if (!plano || plano.status !== 'confirmed') continue;
    const clave = `${proyectoActivo}|${plano.id}`;
    clavesVivas.add(clave);
    const piso = pisoPorNivel.get(String(plano.nivel));
    const firma = firmaFuente(plano, piso, proyectoActivo);
    const previa = cacheFuentes.get(clave);
    const marcado = acumulador.invalidarTodas || acumulador.cambiados.has(String(plano.id));
    if (previa && previa.firma === firma && !marcado) {
      out.push(previa.fuente);
      continue;
    }
    const fuente: PisoRciFuente = {
      planId: String(plano.id),
      label: piso ? pisoLbl(piso.n) : plano.name,
      npt: Number(piso?.npt) || 0,
      doc: leerDoc(plano.id),
    };
    cacheFuentes.set(clave, { firma, fuente });
    out.push(fuente);
  }
  // Plano borrado o desconfirmado: su entrada sale del índice.
  for (const clave of [...cacheFuentes.keys()]) {
    if (!clavesVivas.has(clave)) cacheFuentes.delete(clave);
  }
  return out;
}

/** Limpia el acumulador DESPUÉS del render (el memo ya usó la marca): sin esto un remontaje
 *  reusaría marcas viejas y se saltaría re-lecturas. Ej: tras render, consumir(acc) deja
 *  cambiados vacío e invalidarTodas false → la próxima selección sin eventos sale de caché. */
export function consumir(acumulador: AcumuladorTrazos): void {
  acumulador.cambiados.clear();
  acumulador.invalidarTodas = false;
}
