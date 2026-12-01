/** Contrato del «Nivel tipo» (A, B…): el primero que lo define es el ★, asignar cops los
 *  criterios del ★ y renombrar propaga a todos. Ej: asignar 'A' a P2 copia riesgo/S/L de P3. */
import { describe, expect, it } from 'vitest';
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import type { PisoRow } from '../../../lib/rci/types.ts';
import { pisoDeZona } from '../../../lib/rci/storageZones.ts';
import { sembrarRci } from '../rowsModel/defaults.ts';
import {
  asignarTipo,
  esRepDeTipo,
  inicializarZonasDeTipo,
  normalizarTipo,
  propagarCambioDeBase,
  reactivarZonasDeTipo,
  renombrarTipo,
  repDeTipo,
  tiposDe,
} from '../rciTypes.ts';

/** Estado con dos pisos del tipo 'A' y un tercero sin tipo. */
function conTipo(): ReturnType<typeof ejemploVerificacion> {
  const st = ejemploVerificacion();
  st.pisos.rows[0].pisoTipo = 'A';
  st.pisos.rows[0].riesgo = 'Riesgo ordinario G1';
  st.pisos.rows[0].S = 3.2;
  st.pisos.rows[0].L = 2.8;
  st.pisos.tipoRep = { A: st.pisos.rows[0].nombre };
  return st;
}

describe('nivel tipo:Helpers', () => {
  it('siembra el ★ en carga para proyectos viejos que tenían pisoTipo pero no tipoRep', () => {
    const st = ejemploVerificacion();
    st.pisos.rows[1].pisoTipo = 'A';
    st.pisos.rows[2].pisoTipo = 'A';
    st.pisos.tipoRep = undefined;
    const sembrado = sembrarRci(st);
    expect(sembrado.pisos.tipoRep?.A).toBe(st.pisos.rows[1].nombre);
  });

  it('siembra P mínima = 7 psi (o la global) y conserva valores digitados históricos', () => {
    const st = ejemploVerificacion();
    st.roc.Pmin = 7;
    st.pisos.rows[1].Pmin = 5; // histórico inferior: NO se sobrescribe
    const sembrado = sembrarRci(st);
    expect(sembrado.pisos.rows[0].Pmin).toBe(7);
    expect(sembrado.pisos.rows[1].Pmin).toBe(5);
    const conGlobal = ejemploVerificacion();
    conGlobal.roc.Pmin = 9;
    expect(sembrarRci(conGlobal).pisos.rows[0].Pmin).toBe(9);
  });

  it('normaliza a MAYÚSCULA sin bordes', () => {
    expect(normalizarTipo('  a ')).toBe('A');
    expect(normalizarTipo(null)).toBe('');
  });

  it('el ★ es el PRIMERO que definió el tipo, aunque luego se asignen pisos anteriores', () => {
    const st = ejemploVerificacion();
    /* P1 (índice 2) crea el tipo; después P3 y P2 se asignan. El ★ sigue siendo P1. */
    st.pisos.rows[2].pisoTipo = 'A';
    st.pisos.tipoRep = { A: st.pisos.rows[2].nombre };
    const asignados = asignarTipo(st, 0, 'A');
    const dos = asignarTipo(asignados, 1, 'A');
    expect(repDeTipo(dos, 'A')).toBe(st.pisos.rows[2].nombre);
    expect(esRepDeTipo(dos, 2)).toBe(true);
    expect(esRepDeTipo(dos, 0)).toBe(false);
    expect(tiposDe(dos)).toEqual([{ tipo: 'A', rep: st.pisos.rows[2].nombre, count: 3 }]);
  });

  it('asignar copia todas las características editables sin cambiar la identidad del piso', () => {
    const st = conTipo();
    const destino = st.pisos.rows[1];
    const origen = st.pisos.rows[0];
    Object.assign(origen, {
      uso: 'Bodega',
      almacen: 'Sí',
      riesgo: 'Riesgo ordinario G2',
      sistema: 'Seco',
      htecho: 4.6,
      qr: 'No',
      constr: 'Combustible obstruida',
      techoIncl: 'Sí',
      ocultoComb: 'Sí',
      K: 8,
      Pmin: 9,
      Dmuro: 1.4,
      salida: '2½"',
      vreg: 'Sí',
      vrp: 'No',
    });
    destino.planId = 'plano-propio';
    destino.planta = 'P2';
    destino.almacen = 'No';
    const next = asignarTipo(st, 1, 'a');
    const copiado = next.pisos.rows[1];
    const { nombre, npt, planId, planta, tip } = destino;
    expect(copiado).toEqual({ ...origen, nombre, npt, planId, planta, tip });
  });

  it('reasignar el mismo tipo resincroniza la copia con el ★', () => {
    const st = conTipo();
    const asignado = asignarTipo(st, 1, 'A');
    const modificado: typeof asignado = {
      ...asignado,
      pisos: {
        ...asignado.pisos,
        rows: asignado.pisos.rows.map((r, i) =>
          i === 1 ? ({ ...r, riesgo: 'Riesgo leve', salida: '2½"' } as PisoRow) : r,
        ),
      },
    };
    const resincronizado = asignarTipo(modificado, 1, 'A');
    expect(resincronizado.pisos.rows[1].riesgo).toBe(st.pisos.rows[0].riesgo);
    expect(resincronizado.pisos.rows[1].salida).toBe(st.pisos.rows[0].salida);
  });

  it('copia las fichas del piso base con ids propios y habilita almacenamiento', () => {
    const st = conTipo();
    st.pisos.rows.forEach((p, i) => {
      p.planId = `plano-${i}`;
    });
    st.pisos.rows[0].almacen = 'Sí';
    const origen = pisoDeZona(st.pisos.rows[0]);
    const destino = pisoDeZona(st.pisos.rows[1]);
    const ficha = { id: 'base', piso: origen, nombre: 'Archivo', arrume: '1.5' };
    st.clas.zonasAlmacenamiento = [ficha];
    const next = asignarTipo(st, 1, 'A');
    expect(next.pisos.rows[1]).toMatchObject({ almacen: 'Sí', zonasInicializadas: true });
    expect(next.clas.zonasAlmacenamiento).toHaveLength(2);
    const copia = next.clas.zonasAlmacenamiento?.find((z) => z.piso === destino);
    expect(copia).toMatchObject({ nombre: 'Archivo', arrume: '1.5' });
    expect(copia?.id).not.toBe(ficha.id);
    expect(inicializarZonasDeTipo(next, 1)).toBe(next);

    const sinCopia = { ...next, clas: { ...next.clas, zonasAlmacenamiento: [ficha] } };
    expect(inicializarZonasDeTipo(sinCopia, 1)).toBe(sinCopia);
    expect(sinCopia.clas.zonasAlmacenamiento).toEqual([ficha]);
  });

  it('inicializa pisos ya vinculados pero no pisa una ficha propia ni un No explícito', () => {
    const st = conTipo();
    st.pisos.rows.forEach((p, i) => {
      p.planId = `plano-${i}`;
    });
    st.pisos.rows[0].almacen = 'Sí';
    st.pisos.rows[1].pisoTipo = 'A';
    st.pisos.rows[2].pisoTipo = 'A';
    st.pisos.rows[2].almacen = 'No';
    const origen = pisoDeZona(st.pisos.rows[0]);
    const destino = pisoDeZona(st.pisos.rows[1]);
    const ficha = { id: 'base', piso: origen, nombre: 'Archivo' };
    st.clas.zonasAlmacenamiento = [ficha];
    expect(inicializarZonasDeTipo(st, 1).clas.zonasAlmacenamiento).toHaveLength(2);
    expect(inicializarZonasDeTipo(st, 2)).toBe(st);
    st.clas.zonasAlmacenamiento.push({ id: 'propia', piso: destino, nombre: 'Depósito' });
    expect(inicializarZonasDeTipo(st, 1)).toBe(st);
  });

  it('al cambiar de A a B reemplaza las copias anteriores sin borrar zonas propias', () => {
    const st = conTipo();
    st.pisos.rows.forEach((p, i) => {
      p.planId = `p-${i}`;
    });
    st.pisos.rows[0].almacen = 'Sí';
    st.pisos.rows[2].pisoTipo = 'B';
    st.pisos.rows[2].almacen = 'Sí';
    st.clas.zonasAlmacenamiento = [
      { id: 'a', piso: 'p-0', nombre: 'Archivo A' },
      { id: 'b', piso: 'p-2', nombre: 'Archivo B' },
      { id: 'local', piso: 'p-1', nombre: 'Zona propia' },
    ];
    const conA = asignarTipo(st, 1, 'A');
    const conB = asignarTipo(conA, 1, 'B');
    expect(conB.clas.zonasAlmacenamiento?.filter((z) => z.piso === 'p-1')).toMatchObject([
      { id: 'local', nombre: 'Zona propia' },
      { zonaBaseId: 'b', nombre: 'Archivo B' },
    ]);
    expect(conB.clas.zonasAlmacenamiento?.filter((z) => z.piso === 'p-0')).toEqual([
      { id: 'a', piso: 'p-0', nombre: 'Archivo A' },
    ]);
  });

  it('propaga cambios de campos y zonas a todos los asignados conservando personalizaciones', () => {
    const st = conTipo();
    st.pisos.rows.forEach((p, i) => {
      p.planId = `p-${i}`;
    });
    st.pisos.rows[0].almacen = 'Sí';
    const fichas = [
      { id: 'a', piso: 'p-0', nombre: 'Archivo' },
      { id: 'b', piso: 'p-0', nombre: 'Bodega' },
      { id: 'c', piso: 'p-0', nombre: 'Temporal' },
    ];
    st.clas.zonasAlmacenamiento = fichas;
    const antes = asignarTipo(asignarTipo(st, 1, 'A'), 2, 'A');
    antes.pisos.rows[1].zonasOmitidas = ['c'];
    antes.pisos.rows[1].uso = 'Uso local';
    const zonaLocal = antes.clas.zonasAlmacenamiento?.find(
      (z) => z.piso === 'p-1' && z.zonaBaseId === 'b',
    );
    Object.assign(zonaLocal!, { nombre: 'Bodega editada', personalizada: true });
    const despues = {
      ...antes,
      pisos: { ...antes.pisos, rows: antes.pisos.rows.map((p, j) => (j ? p : { ...p, S: 3.8 })) },
      clas: {
        ...antes.clas,
        zonasAlmacenamiento: [
          { ...fichas[0], nombre: 'Archivo actualizado' },
          { ...fichas[1], nombre: 'Bodega actualizada' },
          fichas[2],
          { id: 'd', piso: 'p-0', nombre: 'Nueva' },
          ...(antes.clas.zonasAlmacenamiento ?? []).filter(
            (z) => z.piso !== 'p-0' && !(z.piso === 'p-1' && z.zonaBaseId === 'c'),
          ),
        ],
      },
    };
    const nuevo = propagarCambioDeBase(antes, despues, 0);
    expect(nuevo.pisos.rows.map((p) => p.S)).toEqual([3.8, 3.8, 3.8]);
    expect(nuevo.pisos.rows[1].uso).toBe('Uso local');
    const nombres = (piso: string) =>
      nuevo.clas.zonasAlmacenamiento?.filter((z) => z.piso === piso).map((z) => z.nombre);
    expect(nombres('p-1')).toEqual(['Archivo actualizado', 'Bodega editada', 'Nueva']);
    expect(nombres('p-2')).toEqual([
      'Archivo actualizado',
      'Bodega actualizada',
      'Temporal',
      'Nueva',
    ]);

    const sinTemporal = {
      ...nuevo,
      clas: {
        ...nuevo.clas,
        zonasAlmacenamiento: nuevo.clas.zonasAlmacenamiento?.filter((z) => z.id !== 'c'),
      },
    };
    const trasBorrar = reactivarZonasDeTipo(sinTemporal, 2);
    expect(trasBorrar.clas.zonasAlmacenamiento?.some((z) => z.zonaBaseId === 'c')).toBe(false);
  });

  it('quitar el tipo limpia el campo y conserva el forzado legado', () => {
    const st = conTipo();
    st.pisos.rows[0].tip = 'T2';
    const next = asignarTipo(st, 0, '');
    expect(next.pisos.rows[0].pisoTipo).toBe('');
    expect(next.pisos.rows[0].tip).toBe('T2');
    expect(next.pisos.tipoRep?.A).toBeUndefined();
  });

  it('renombrar en el ★ propaga a todos y traslada el ★; nombre duplicado se rechaza', () => {
    const st = conTipo();
    const asignado = asignarTipo(st, 1, 'A');
    const renombrado = renombrarTipo(asignado, 'A', 'oficinas');
    expect(renombrado).not.toBeNull();
    expect(renombrado!.pisos.rows.slice(0, 2).map((p) => p.pisoTipo)).toEqual([
      'OFICINAS',
      'OFICINAS',
    ]);
    expect(renombrado!.pisos.tipoRep?.OFICINAS).toBe(st.pisos.rows[0].nombre);
    expect(renombrado!.pisos.tipoRep?.A).toBeUndefined();
    expect(renombrarTipo(asignado, 'A', 'B')).not.toBeNull();
    asignado.pisos.rows[2].pisoTipo = 'B';
    expect(renombrarTipo(asignado, 'A', 'B')).toBeNull();
  });
});
