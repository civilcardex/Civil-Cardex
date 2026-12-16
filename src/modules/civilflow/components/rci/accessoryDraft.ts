/** Borrador de accesorios del modal RCI (Red Contra Incendio): cómo nace desde la fila
 *  y cómo vuelve a `AccChanges` al guardar. El estado vive en el modal; aquí solo hay
 *  conversiones sin React. Ej: fila con c90=1 y leqOtros=2 → counts.c90='1', leqOtrosTxt='2'. */
import { num, parseEsp } from '../../lib/rci/hydraulics.ts';
import type { EspAcc } from '../../lib/rci/tables.ts';
import {
  detalleAccesoriosBrazo,
  espDesdeConteos,
  type AccDetalle,
} from '../../utils/rci/RCIRowsModel.ts';
import type { FilaRamalRci, FilaTramoRci } from '../../utils/rci/RCIRowsModel.ts';

export type AccChanges = Record<string, string>;

export type FilaAccModal = Pick<FilaRamalRci | FilaTramoRci, 'dn' | 'dnUsado' | 'mat' | 'esp'> &
  Partial<Pick<FilaRamalRci, 'c45' | 'c90' | 'clr' | 'tee' | 'mar' | 'comp' | 'ret' | 'leqOtros'>>;

/** Cantidades en texto tal como se teclean: `''` = sin contar todavía, no cero. */
export interface BorradorAccesorios {
  counts: Record<string, string>;
  espCounts: Record<string, string>;
  leqOtrosTxt: string;
  matSel: string;
}

const conteosTxtDesdeFilas = (filas: { cod: string; n: number }[]): Record<string, string> =>
  Object.fromEntries(filas.map((f) => [f.cod, f.n > 0 ? String(f.n) : '']));

const leqOtrosTxtDesdeFila = (fila: FilaAccModal): string => {
  const v = num(fila.leqOtros);
  return v === null ? '' : String(v);
};

/** Borrador inicial desde la fila y su detalle ya calculado; se crea una vez al abrir. */
export const borradorInicial = (detalle: AccDetalle, fila: FilaAccModal): BorradorAccesorios => ({
  counts: conteosTxtDesdeFilas(detalle.fit),
  espCounts: conteosTxtDesdeFilas(detalle.esp),
  leqOtrosTxt: leqOtrosTxtDesdeFila(fila),
  matSel: String(fila.mat ?? ''),
});

/** Códigos ilegibles de la fila original: salen con `bad` del parser y no suman pérdida. */
export const codigosInvalidosDesdeEsp = (esp: unknown): string[] =>
  parseEsp(esp)
    .filter((x) => x.bad)
    .map((x) => x.cod);

const espNumsDesdeConteos = (espCounts: Record<string, string>): Record<string, number> => {
  const espNums: Record<string, number> = {};
  for (const [cod, v] of Object.entries(espCounts)) espNums[cod] = num(v) ?? 0;
  return espNums;
};

/** Detalle en vivo del borrador: misma fila con los conteos tecleados y el material elegido. */
export const detalleDesdeBorrador = (
  fila: FilaAccModal,
  borrador: BorradorAccesorios,
  sistema: string,
  catEsp?: EspAcc[],
  esRamal?: boolean,
): AccDetalle => {
  const borradorFila = {
    ...fila,
    c45: num(borrador.counts.c45) ?? null,
    c90: num(borrador.counts.c90) ?? null,
    clr: num(borrador.counts.clr) ?? null,
    tee: num(borrador.counts.tee) ?? null,
    mar: num(borrador.counts.mar) ?? null,
    comp: num(borrador.counts.comp) ?? null,
    ret: num(borrador.counts.ret) ?? null,
    esp: espDesdeConteos(espNumsDesdeConteos(borrador.espCounts), String(fila.esp ?? '')),
    leqOtros: borrador.leqOtrosTxt === '' ? null : (num(borrador.leqOtrosTxt) ?? null),
    ...(esRamal ? { mat: borrador.matSel } : {}),
  };
  return detalleAccesoriosBrazo(borradorFila, sistema, catEsp);
};

/** Cambios para guardar: vacío al guardar = 0 explícito, porque si quedara `''` el merge
 *  caería al conteo del dibujo y quitar un accesorio desde el modal no persistiría. */
export const cambiosDesdeBorrador = (
  fila: FilaAccModal,
  borrador: BorradorAccesorios,
  esRamal?: boolean,
): AccChanges => {
  const cnt = (v: string | undefined): string => {
    const t = (v ?? '').trim();
    return t === '' ? '0' : t;
  };
  return {
    c45: cnt(borrador.counts.c45),
    c90: cnt(borrador.counts.c90),
    clr: cnt(borrador.counts.clr),
    tee: cnt(borrador.counts.tee),
    mar: cnt(borrador.counts.mar),
    comp: cnt(borrador.counts.comp),
    ret: cnt(borrador.counts.ret),
    esp: espDesdeConteos(espNumsDesdeConteos(borrador.espCounts), String(fila.esp ?? '')),
    leqOtros: borrador.leqOtrosTxt,
    ...(esRamal ? { mat: borrador.matSel } : {}),
  };
};
