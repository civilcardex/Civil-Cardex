/**
 * El bloque RCI (Red Contra Incendio) del Informe corre el motor sobre el estado guardado
 * y lo aplana a una tabla Concepto/Valor. Con el ejemplo de verificación (edificio
 * completo, todo calculable) debe salir la tabla completa: tipologías, derivación, bomba,
 * tanque y el conteo de verificaciones. Con un estado degenerado NO debe tirar la pestaña
 * Informe: null y listo. Ej: bomba «500 gpm @ ... psi · Motor ... HP», reserva en m³.
 */
import { describe, it, expect } from 'vitest';
import { construirInformeRci, type RciInforme } from '../RCIReport.ts';
import {} from '../../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import type { RciState, ZonaAlmacenamientoRci } from '../../../lib/rci/types.ts';

describe('construirInformeRci', () => {
  it('ejemplo de verificación: tabla completa con tipología, bomba y verificaciones', () => {
    const inf = construirInformeRci(ejemploVerificacion());
    expect(inf).not.toBeNull();
    expect(inf!.tabla.title).toBe('Red contra incendio (RCI)');
    expect(inf!.tabla.headers).toEqual(['Concepto', 'Valor']);
    for (const fila of inf!.tabla.rows) expect(fila).toHaveLength(2);

    const valor = (concepto: string): string => {
      const f = inf!.tabla.rows.find((r) => r[0] === concepto);
      expect(f, `fila ${concepto} presente`).toBeTruthy();
      return String(f![1]);
    };
    // Resumen por tipología: T1 agrupa los 3 pisos del ejemplo (misma planta/riesgo).
    expect(valor('Proyecto')).toContain('Ejemplo de verificación');
    expect(valor('Normativa')).toContain('NFPA 101');
    expect(inf!.tabla.rows.some((r) => String(r[0]).startsWith('Tipología T1'))).toBe(true);
    expect(valor('Bomba')).toMatch(/500 gpm @ .* psi · Motor .* HP/);
    expect(valor('Reserva contra incendio')).toMatch(/m³$/);
    expect(valor('Tanque (volumen útil total)')).toMatch(/m³$/);
    expect(valor('Verificaciones')).toMatch(/^\d+ de \d+ CUMPLE$/);
    // Sin zonas ni pisos con almacenamiento no se agrega la tabla de zonas.
    expect(inf!.tablaZonas).toBeNull();
  });

  it('zonas: tabla horizontal por ficha, piso «Sí» sin zonas y huérfanas', () => {
    const base = ejemploVerificacion();
    const fila = base.pisos.rows[0];
    const completa: ZonaAlmacenamientoRci = {
      id: 'z1',
      piso: 'piso-1',
      nombre: 'Archivo',
      tipo: 'Misceláneo',
      mercancia: 'Clase I',
      disposicion: 'Apilado en bloque sobre piso',
      embalaje: 'En cartón',
      estiba: 'Madera',
      arrume: '2',
      recinto: '100',
      area: '50',
      pila: '20',
      unaPila: 'Sí',
    };
    const st: RciState = {
      ...base,
      pisos: {
        ...base.pisos,
        rows: [
          {
            ...fila,
            nombre: 'P1',
            planId: 'piso-1',
            planta: 'A',
            almacen: 'Sí',
            riesgo: 'Riesgo ordinario G2',
            htecho: 4.5,
          },
          {
            ...fila,
            nombre: 'P2',
            planId: 'piso-2',
            planta: 'B',
            almacen: 'Sí',
            riesgo: 'Riesgo ordinario G2',
            htecho: 5,
          },
          {
            ...fila,
            nombre: 'P3',
            planId: 'piso-3',
            planta: 'C',
            almacen: 'No',
            riesgo: 'Riesgo ordinario G2',
            htecho: 6,
          },
        ],
      },
      clas: {
        ...base.clas,
        zonasAlmacenamiento: [
          completa,
          // Formato anterior: el informe la normaliza aunque el blob no haya pasado por load.
          { id: 'z2', piso: 'piso-1', nombre: 'Vieja', pale: 'Sin palé' },
          { id: 'z3', piso: 'piso-borrado', nombre: 'Fantasma' },
        ],
      },
    };
    const inf = construirInformeRci(st)!;
    expect(inf.tablaZonas).not.toBeNull();
    expect(inf.tablaZonas!.headers).toEqual([
      'Piso',
      'Zona',
      'Tipo',
      'Mercancía',
      'Disposición',
      'Estiba',
      'Arrume (m)',
      'Techo (m)',
      'Estado',
    ]);
    const filas = inf.tablaZonas!.rows;
    // P1: sus dos fichas, con el estado de evaluarZona y la estiba normalizada.
    expect(filas.filter((r) => r[0] === 'P1')).toHaveLength(2);
    expect(filas.find((r) => r[1] === 'Archivo')).toEqual([
      'P1',
      'Archivo',
      'Misceláneo',
      'Clase I',
      'Apilado en bloque sobre piso',
      'Madera',
      '2',
      '4.5',
      'Datos completos · requiere revisión técnica',
    ]);
    expect(filas.find((r) => r[1] === 'Vieja')![5]).toBe('Sin estiba');
    // P2 tiene almacenamiento «Sí» pero ninguna ficha: fila con «Sin zonas».
    expect(filas).toContainEqual(['P2', 'Sin zonas', '—', '—', '—', '—', '—', '—', '—']);
    // P3 no tiene almacenamiento ni fichas: no aparece.
    expect(filas.some((r) => r[0] === 'P3')).toBe(false);
    // La ficha cuyo piso ya no existe va al final como huérfana.
    expect(filas.at(-1)!.slice(0, 2)).toEqual(['Huérfana', 'Fantasma']);
  });

  it('estado degenerado (sin pisos): no lanza — y sin nombres de piso inventados', () => {
    const roto = { ...ejemploVerificacion(), pisos: { ...ejemploVerificacion().pisos, rows: [] } };
    // Caja mutable: TS no sigue asignaciones dentro de callbacks (una `let` local quedaría
    // estrechada a null y el acceso posterior saldría `never`).
    const caja: { informe: RciInforme | null } = { informe: null };
    expect(() => {
      caja.informe = construirInformeRci(roto);
    }).not.toThrow();
    // El motor arma la tipología implícita de Entradas: si queda fila de tipología, sus pisos
    // (índices sin row en el estado roto) salen '—' — jamás un nombre inventado.
    for (const r of caja.informe?.tabla.rows ?? [])
      if (String(r[0]).startsWith('Tipología')) expect(String(r[0])).not.toMatch(/P\d/);
  });
});
