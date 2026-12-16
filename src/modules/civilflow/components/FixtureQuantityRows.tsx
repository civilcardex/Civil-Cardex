/** Filas de cantidad del panel de aparatos: la grilla +/− por aparato (UC (Unidades de Consumo)/UD (Unidades de Desague)) con su evento de cambio, dentro del envoltorio atenuado si no hay destino o viene propagado.
 * Ej: RAF1 con 2 lavamanos muestra la celda "2" y el +/− escribe vía `inc`/`dec` en la clave del plano visible. */
import FixtureGrid from './fixtures/FixtureGrid.tsx';
import type { AparatoItem } from './fixtures/panelItems.ts';
import { FIXTURES_NOTA, gridWrapperStyle } from './fixtures/panelStyles.ts';

/** Props de las filas de cantidad: lectura (`currentMap`) + evento de cambio (`inc`/`dec`). */
export interface FixtureQuantityRowsProps {
  /** ¿El elemento es el contador (sin sección de aparatos)? */
  esContador: boolean;
  items: AparatoItem[];
  currentMap: Record<string, number>;
  unitKey: string | null;
  unidadLbl: string;
  inc: (apId: string) => void;
  dec: (apId: string) => void;
  targetId: string | null;
  accent: string;
  /** ¿Tramo propagado/heredado? Atenúa el envoltorio (solo consulta). */
  esPropagado: boolean;
  /** Solo lectura de la grilla (bajante/espejo/propagado o gas sin manual propio). */
  disabled: boolean;
}

/** Bloque visual de cantidades que vivía inline en FixturesPanel: contador sin aparatos, grilla con su aviso de red vacía, mismo envoltorio y textos. */
export default function FixtureQuantityRows({
  esContador,
  items,
  currentMap,
  unitKey,
  unidadLbl,
  inc,
  dec,
  targetId,
  accent,
  esPropagado,
  disabled,
}: FixtureQuantityRowsProps) {
  return (
    <div style={gridWrapperStyle(!!targetId, esPropagado)}>
      {esContador ? (
        <div style={FIXTURES_NOTA}>La sección de aparatos no aplica para el contador.</div>
      ) : (
        <>
          <FixtureGrid
            items={items}
            currentMap={currentMap}
            unitKey={unitKey}
            unidadLbl={unidadLbl}
            inc={inc}
            dec={dec}
            targetId={targetId}
            accent={accent}
            disabled={disabled}
          />

          {items.length === 0 && (
            <div style={FIXTURES_NOTA}>
              No hay aparatos en esta red. Dibuje ramales en el visor para agregarlos.
            </div>
          )}
        </>
      )}
    </div>
  );
}
