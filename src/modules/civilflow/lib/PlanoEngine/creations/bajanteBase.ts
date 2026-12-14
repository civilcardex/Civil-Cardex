import type { PlanoLevel, PlanoNodoBase } from '../PlanoState.ts';

/** Campos que todo elemento nuevo de la lista de bajantes comparte al nacer: piso y cota npt (nivel de piso topográfico) del piso actual, UC (Unidades de Consumo) en 0 y etiqueta en (labelX, labelY) — así ningún creador repite este bloque y cada sitio solo suma su id, red, tipo, posición y asociaciones.
 * Ej: `...bajanteBase(engine.nivelActual, px, py + 20)` para una caja recién soltada en (px, py). */
export function bajanteBase(
  nivelActual: PlanoLevel | null | undefined,
  labelX: number,
  labelY: number,
): Pick<
  PlanoNodoBase,
  | 'pisoBase'
  | 'pisoCima'
  | 'nptBase'
  | 'nptCima'
  | 'hVert'
  | 'dNominal'
  | 'recibeDeIds'
  | 'alimentaIds'
  | 'descargaEnId'
  | 'ucAcum'
  | 'ucExtra'
  | 'area_m2'
  | 'desplazamientos'
  | 'lblOffX'
  | 'lblOffY'
  | 'labelAngle'
  | 'labelX'
  | 'labelY'
> {
  return {
    pisoBase: nivelActual?.label ?? '',
    pisoCima: nivelActual?.label ?? '',
    nptBase: nivelActual?.npt ?? 0,
    nptCima: nivelActual?.npt ?? 0,
    hVert: 0,
    dNominal: '',
    recibeDeIds: [],
    alimentaIds: [],
    descargaEnId: null,
    ucAcum: 0,
    ucExtra: 0,
    area_m2: 0,
    desplazamientos: {},
    lblOffX: 0,
    lblOffY: 0,
    labelAngle: 0,
    labelX,
    labelY,
  };
}
