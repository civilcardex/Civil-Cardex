import { useEffect, useSyncExternalStore } from 'react';
import type { EspAcc } from '../../lib/rci/tables.ts';
import {
  getActiveProyectoId,
  loadFromStorage,
  saveToStorage,
} from '../../services/storageService.ts';
import { loadRciDatos } from '../../services/projectDataService.ts';

let actual: { proyecto: string; esp: EspAcc[] } | undefined;
const clave = (id: string) => 'rci_catalogo_' + id;
const oyentes = new Set<() => void>();
function suscribir(fn: () => void) {
  oyentes.add(fn);
  return () => {
    oyentes.delete(fn);
  };
}

/** Comparte el catálogo de Entradas con el dibujo aunque se cierre la tabla antes del guardado.
 * Por ejemplo, un detector nuevo aparece al abrir el menú del ramal. */
export function publicarCatalogo(proyecto: string, esp: EspAcc[]) {
  if (proyecto !== getActiveProyectoId() || !Array.isArray(esp)) return;
  if (actual?.proyecto === proyecto && actual.esp === esp) return;
  actual = { proyecto, esp };
  saveToStorage(clave(proyecto), esp);
  oyentes.forEach((fn) => fn());
}

export function useCatalogoProyecto(activo: boolean) {
  const proyecto = activo ? getActiveProyectoId() : null;
  const esp = useSyncExternalStore(suscribir, () =>
    actual?.proyecto === proyecto ? actual?.esp : undefined,
  );
  useEffect(() => {
    if (!proyecto || esp) return;
    // Si se abrió directamente el plano, recuperar Entradas sin depender del piso activo.
    let cancelado = false;
    void loadRciDatos(proyecto)
      .then((estado) => {
        if (!cancelado && actual?.proyecto !== proyecto && estado?.esp)
          publicarCatalogo(proyecto, estado.esp);
      })
      .catch(() => {
        // Sin conexión se conserva la copia local y se reintenta al reabrir el menú.
      });
    return () => {
      cancelado = true;
    };
  }, [proyecto, esp]);
  if (esp || !proyecto) return esp;
  const guardado = loadFromStorage<EspAcc[] | null>(clave(proyecto), null);
  return Array.isArray(guardado) ? guardado : undefined;
}
