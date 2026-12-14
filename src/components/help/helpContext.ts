// Contexto de ayuda (orig. usuario): cada área de trabajo reporta módulo + pestaña activa y
// la navbar muestra el botón AYUDA contextual. Pub-sub mínimo en vez de re-wire de providers:
// la navbar vive FUERA de los providers de las rutas y los componentes que YA conocen su
// pestaña solo la reportan con un useEffect. setAyudaContext es idempotente (compara por
// JSON) para que un emisor repetido no dispare renders.
import { useSyncExternalStore } from 'react';

/** Lo que la pestaña activa reporta a la navbar (botón AYUDA contextual). Ej: {key:'cf:san', modulo:'Civil Flow', seccion:'Sanitaria', intro:'Trazo y verificación de redes sanitarias'}. */
export interface AyudaContexto {
  /** Clave de la guía detallada (cf:<tab> · cf:iso:<sub> · cf:recorte · cm:catalogos:<tab> · cm:<seccion>). */
  key: string;
  /** Módulo visible al usuario («Civil Flow», «Civil Manager»). */
  modulo: string;
  /** Pestaña/sección activa legible («Dibujo de redes», «Análisis de precios unitarios»…). */
  seccion: string;
  /** 1-2 líneas de qué se hace en esa pestaña. */
  intro: string;
  /** Título exacto del grupo de la guía que debe abrirse primero (undefined = primer grupo con título). Ej: 'Requisitos del plano' en cf:planos. */
  focoGrupo?: string;
}

let ctx: AyudaContexto | null = null;
let json = 'null';
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((l) => l());
}

/** Reporta el contexto actual de la pestaña (o null al desmontarse la vista). */
export function setAyudaContext(next: AyudaContexto | null): void {
  const nj = JSON.stringify(next);
  if (nj === json) return;
  json = nj;
  ctx = next;
  emit();
}

function getAyudaContext(): AyudaContexto | null {
  return ctx;
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Suscripción reactiva para la navbar. */
export function useAyudaContext(): AyudaContexto | null {
  return useSyncExternalStore(subscribe, getAyudaContext, getAyudaContext);
}

/** Petición de apertura del panel desde un aviso vivo (deep-link): seq sube en cada pedido para que la navbar detecte el cambio aunque se repita el mismo foco. */
export interface PeticionAyuda {
  /** Contador incremental de pedidos (0 = ninguno todavía). */
  seq: number;
  /** Título exacto del grupo a enfocar, si el pedido traía uno. */
  focoGrupo?: string;
}

let peticion: PeticionAyuda = { seq: 0 };
const peticionListeners = new Set<() => void>();

/** Pide abrir la ayuda enfocando un grupo (ej: un aviso de Visor pide 'Herramientas (barra izquierda)'). La navbar abre el panel pasando focoGrupo en el contexto: {...ctx, focoGrupo}. */
export function solicitarAyuda(focoGrupo?: string): void {
  peticion = { seq: peticion.seq + 1, focoGrupo };
  peticionListeners.forEach((l) => l());
}

function getPeticionAyuda(): PeticionAyuda {
  return peticion;
}

function subscribePeticion(l: () => void): () => void {
  peticionListeners.add(l);
  return () => peticionListeners.delete(l);
}

/** Última petición de apertura (reactivo): la navbar reacciona cuando seq cambia. Ej: usePeticionAyuda().focoGrupo → título a abrir primero. */
export function usePeticionAyuda(): PeticionAyuda {
  return useSyncExternalStore(subscribePeticion, getPeticionAyuda, getPeticionAyuda);
}
