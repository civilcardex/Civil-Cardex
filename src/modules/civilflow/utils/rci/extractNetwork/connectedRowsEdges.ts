// Registro de aristas explícitas de la red conectada RCI (Red Contra Incendio): se
// capturan al emitir cada fila con la conectividad que su productor acaba de resolver.
// Extraído de connectedRows.ts (etapa 9.1) sin cambio de comportamiento.
import type { TuberiaRow } from '../../../lib/rci/types.ts';

/** Listas vivas de aristas y registradores por tipo de fila (tramos y ramales). */
export interface RegistroAristas {
  aristasTramos: Array<{ de: string; a: string }>;
  aristasRamales: Array<{ de: string; a: string }>;
  aristaDeFilaEntera: Map<TuberiaRow, { de: string; a: string }>;
  registrarAristaTramo: (row: TuberiaRow) => void;
  registrarAristaRamal: (row: TuberiaRow) => { de: string; a: string };
}

/** Crea el registro vacío; las listas se llenan al emitir filas.
 *  Ej: sección partida con nudoEntrada='B' y con='A' → registrarAristaRamal devuelve {de:'B', a:'A'}. */
export function crearRegistroAristas(): RegistroAristas {
  const aristasTramos: { de: string; a: string }[] = [];
  const aristasRamales: { de: string; a: string }[] = [];
  const aristaDeFilaEntera = new Map<TuberiaRow, { de: string; a: string }>();
  const registrarAristaTramo = (row: TuberiaRow): void => {
    if (row.sinConexion) return;
    aristasTramos.push({ de: String(row.de || ''), a: String(row.a || '') });
  };
  const registrarAristaRamal = (row: TuberiaRow): { de: string; a: string } => {
    const arista = { de: row.nudoEntrada || '', a: String(row.con || '') };
    aristasRamales.push(arista);
    return arista;
  };
  return {
    aristasTramos,
    aristasRamales,
    aristaDeFilaEntera,
    registrarAristaTramo,
    registrarAristaRamal,
  };
}
