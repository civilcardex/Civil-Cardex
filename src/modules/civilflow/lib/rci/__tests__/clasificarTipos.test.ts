/** Clasificación por «Nivel tipo»: pisos del mismo tipo y criterios comparten UNA red aunque
 *  estén en planos distintos; un piso con criterios distintos se separa como variante y usa su
 *  propia red. Ej: P3 (plano A) y P2 (plano B) tipo 'A' → un TT1 con red del plano A. */
import { describe, expect, it } from 'vitest';
import { clasificar } from '../index';
import { ejemploVerificacion } from '../example.ts';

/** Dos pisos del tipo A en planos distintos, con los mismos criterios. */
function dosTipos(): ReturnType<typeof ejemploVerificacion> {
  const st = ejemploVerificacion();
  st.pisos.rows[0].pisoTipo = 'A';
  st.pisos.rows[1].pisoTipo = 'A';
  st.pisos.rows[0].planta = 'A';
  st.pisos.rows[1].planta = 'B';
  st.pisos.tipoRep = { A: st.pisos.rows[0].nombre };
  return st;
}

describe('clasificar con Nivel tipo', () => {
  it('mismo tipo + mismos criterios en planos distintos → una tipología con la red del ★', () => {
    const tips = clasificar(dosTipos());
    /* Los dos pisos del tipo forman TT1; el tercero (sin tipo) queda en su grupo Auto T1. */
    expect(tips.groups).toHaveLength(2);
    const g = tips.groups.find((x) => x.tipo === 'A')!;
    expect(g.id).toBe('TT1');
    expect(g.variante).toBe(false);
    expect(g.pisos).toEqual([1, 0]);
    expect(g.rep).toBe(0);
    expect(g.planta).toBe('A');
    expect(tips.tipOf.slice(0, 2)).toEqual(['TT1', 'TT1']);
  });

  it('un piso del tipo con criterios distintos se separa como variante', () => {
    const st = dosTipos();
    st.pisos.rows[1].riesgo = 'Riesgo ordinario G2';
    const tips = clasificar(st);
    /* TT1 principal + su variante + el piso sin tipo en Auto. */
    expect(tips.groups).toHaveLength(3);
    const main = tips.groups.find((g) => g.tipo === 'A' && g.rep === 0)!;
    const variante = tips.groups.find((g) => g.variante)!;
    expect(main.tipo).toBe('A');
    expect(main.variante).toBe(false);
    expect(variante.tipo).toBe('A');
    expect(variante.planta).toBe('B');
    expect(variante.pisos).toEqual([1]);
  });

  it('Pmin distinta separa tipologías; vacía y global siguen juntas', () => {
    const st = dosTipos();
    st.roc.Pmin = 7;
    st.pisos.rows[0].Pmin = '';
    st.pisos.rows[1].Pmin = 7;
    expect(clasificar(st).groups.find((g) => g.tipo === 'A')!.pisos).toEqual([1, 0]);
    st.pisos.rows[1].Pmin = 12;
    const tips = clasificar(st);
    const grupoSiete = tips.groups.find((g) => g.tipo === 'A' && g.pisos.includes(0))!;
    const grupoDoce = tips.groups.find((g) => g.tipo === 'A' && g.pisos.includes(1))!;
    expect(grupoSiete.pisos).toEqual([0]);
    expect(grupoDoce.pisos).toEqual([1]);
  });

  it('DMR vacío y DMR global escrita no separan pisos del mismo tipo', () => {
    const st = dosTipos();
    st.roc.Dmuro = 4.2;
    st.pisos.rows[0].Dmuro = '';
    st.pisos.rows[1].Dmuro = 4.2;
    const tips = clasificar(st);
    const g = tips.groups.find((x) => x.tipo === 'A')!;
    expect(g.pisos).toEqual([1, 0]);
  });

  it('un activo legado T1 se resuelve por el nombre de su ★ cuando pasó a TTn', () => {
    const st = ejemploVerificacion();
    st.pisos.rows[0].pisoTipo = 'A';
    st.pisos.rows[1].pisoTipo = 'A';
    st.pisos.rows[2].pisoTipo = 'B';
    st.pisos.tipoRep = { A: st.pisos.rows[0].nombre, B: st.pisos.rows[2].nombre };
    st.pisos.activa = 'T1';
    st.pisos.rep = { T1: st.pisos.rows[2].nombre };
    const tips = clasificar(st);
    const b = tips.groups.find((g) => g.tipo === 'B')!;
    expect(tips.activeId).toBe(b.id);
  });

  it('sin nivel tipo se mantiene el agrupamiento clásico (ids Tn)', () => {
    const tips = clasificar(ejemploVerificacion());
    expect(tips.groups).toHaveLength(1);
    expect(tips.groups[0].id).toBe('T1');
    expect(tips.groups[0].tipo).toBeUndefined();
  });

  it('un forzado legado T1 no se mezcla con un tipo recién creado', () => {
    const st = ejemploVerificacion();
    st.pisos.rows[0].pisoTipo = 'A';
    st.pisos.tipoRep = { A: st.pisos.rows[0].nombre };
    st.pisos.rows[2].tip = 'T1';
    const tips = clasificar(st);
    const tipos = tips.groups.filter((g) => g.tipo === 'A');
    expect(tipos).toHaveLength(1);
    expect(tipos[0].pisos).toEqual([0]);
    expect(tips.groups.some((g) => !g.tipo && g.pisos.includes(2))).toBe(true);
  });
});
