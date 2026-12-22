/**
 * Tests de mezcla de overrides (`mezclarOverrides`) del extractor RCI (Red Contra Incendio), separados de
 * extract.test.ts por escenario (T-EXTRACT): lo amarillo digitado sobrevive a la
 * re-exportación por id estable, con huérfanos sin borrar del prev.
 * Nombres de caso, fixtures y aserciones: idénticos a los del monolito; solo cambia el archivo.
 */
import { describe, expect, it } from 'vitest';
import {} from '../../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../../lib/rci/example.ts';
import type { RawElement } from '../../drawingSyncTypes.ts';
import { extraerGris, mezclarOverrides, RCI_FORMAT_VERSION } from '../extract.ts';
import { docP1, montanteRci, pisosEjemplo } from './extractTestHelpers.ts';

describe('mezclarOverrides — lo amarillo sobrevive por id estable', () => {
  it('primera exportación sin prev: estado gris completo, sin huérfanos, formatVersion 1', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    expect(m1.formatVersion).toBe(RCI_FORMAT_VERSION);
    expect(RCI_FORMAT_VERSION).toBe(1);
    expect(m1.huerfanos).toEqual([]);
    expect(m1.estado.redes['p1'].ramales).toHaveLength(3);
  });

  it('fluyen/diámetro/tanque/notas digitados sobreviven a una re-exportación', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.redes['p1'].ramales[0].fluyen = 3;
    prev.redes['p1'].ramales[0].dn = '1"';
    prev.redes['p1'].ramales[2].S = 3.5;
    prev.redes['p1'].tramos[1].accManual = true;
    prev.redes['p1'].tramos[1].esp = 'DF';
    prev.tanque.vextra = 5;
    prev.notas = 'mis notas';
    prev.pisos.rows[0].riesgo = 'Riesgo ordinario';
    prev.pisos.rows[0].Dmuro = '1.75';
    prev.pisos.rows[0].pisoTipo = 'A';
    prev.pisos.rows[0].zonasInicializadas = true;
    prev.pisos.tipoRep = { A: prev.pisos.rows[0].nombre };

    /* Renombrar en el DIBUJO (code/label): el id interno no cambia. */
    const docRen = docP1();
    (docRen.ramales![2] as RawElement).code = 'R-99';
    (docRen.ramales![2] as RawElement).label = 'ramal renombrado';
    (docRen.bajantes![0] as RawElement).code = 'MRCI-2';
    const g2 = extraerGris(pisosEjemplo(docRen));
    const m2 = mezclarOverrides(g2, prev);

    expect(m2.estado.redes['p1'].ramales[0].fluyen).toBe(3);
    expect(m2.estado.redes['p1'].ramales[0].dn).toBe('1"');
    expect(m2.estado.redes['p1'].ramales[2].S).toBe(3.5);
    expect(m2.estado.redes['p1'].tramos[1].esp).toBe('DF');
    expect(m2.estado.tanque.vextra).toBe(5);
    expect(m2.estado.notas).toBe('mis notas');
    /* El nombre se regenera (no tomó el code renombrado) y el piso renombrado conserva lo digitado. */
    expect(m2.estado.redes['p1'].ramales[0].nombre).toBe('R1');
    expect(m2.estado.pisos.rows[0].nombre).toBe('P1');
    expect(m2.estado.pisos.rows[0].riesgo).toBe('Riesgo ordinario');
    /* DMR digitada por piso sobrevive a la re-extracción (antes caía y sembrarRci
     * re-sembraba la global — el valor "volvía a 2" al re-ingresar). */
    expect(m2.estado.pisos.rows[0].Dmuro).toBe('1.75');
    expect(m2.estado.pisos.rows[0].zonasInicializadas).toBe(true);
    expect(m2.estado.pisos.tipoRep).toEqual(prev.pisos.tipoRep);
    expect(m2.estado.montantes[0].nombre).toBe('MRCI-2');
    expect(m2.huerfanos).toEqual([]);
  });

  it('secciones amarillas completas del ejemplo de verificación sobreviven', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const ej = ejemploVerificacion();
    const prev = {
      ...m1.estado,
      meta: ej.meta,
      clas: ej.clas,
      bomba: ej.bomba,
      sia: ej.sia,
      notas: ej.notas,
    };
    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.meta.proyecto).toContain('Ejemplo de verificación');
    expect(m2.estado.clas.riesgo).toBe('Riesgo leve');
    expect(Number(m2.estado.bomba.margen)).toBe(0.1);
    expect(m2.estado.notas).toContain('T2');
  });

  it('migración: el almacenamiento «Sí» global solo queda en los pisos dueños de fichas', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.clas.almacen = 'Sí';
    prev.clas.zonasAlmacenamiento = [
      {
        id: 'z1',
        piso: String(prev.pisos.rows[0].planId || prev.pisos.rows[0].planta),
        nombre: 'Bodega',
      },
    ];
    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.pisos.rows[0].almacen).toBe('Sí');
    expect(m2.estado.pisos.rows.slice(1).every((f) => f.almacen === '')).toBe(true);
    /* La decisión explícita del piso se respeta aunque el global siga «Sí» (idempotente). */
    prev.pisos.rows[0].almacen = 'No';
    const m3 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m3.estado.pisos.rows[0].almacen).toBe('No');
    /* Sin fichas el «Sí» global no se propaga a ningún piso (arrume histórico aparte). */
    prev.pisos.rows[0].almacen = '';
    prev.clas.zonasAlmacenamiento = [];
    const m4 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m4.estado.pisos.rows.every((f) => f.almacen === '')).toBe(true);
  });

  it('id eliminado del gris → huérfanos con sus datos, sin borrarlos del prev', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.redes['p1'].ramales[2].fluyen = 2;

    const docSin = docP1();
    docSin.ramales = docSin.ramales!.filter((r) => r.id !== 'r3');
    const m3 = mezclarOverrides(extraerGris(pisosEjemplo(docSin)), prev);

    expect(m3.estado.redes['p1'].ramales).toHaveLength(2);
    /* Sin R3 el nudo B desaparece: el tronco se coalesce en un solo T1 (p1|t1) y el row previo
       del T2 (p1|t2) queda sin dueño — la HU exige avisar, no borrar en silencio. */
    expect(m3.huerfanos).toHaveLength(2);
    expect(m3.huerfanos[0]).toMatchObject({ tipo: 'ramal', red: 'p1', id: 'p1|r3', nombre: 'R3' });
    expect(
      m3.huerfanos[0].fila && Number((m3.huerfanos[0].fila as { fluyen: number }).fluyen),
    ).toBe(2);
    expect(m3.huerfanos[1]).toMatchObject({ tipo: 'tramo', red: 'p1', id: 'p1|t2', nombre: 'T2' });
    /* El prev no se muta: los datos digitados siguen vivos en él (la UI decide qué hacer). */
    expect(prev.redes['p1'].ramales[2].fluyen).toBe(2);
    expect(prev.redes['p1'].tramos).toHaveLength(2);
  });

  it('hD digitado del montante sobrevive cuando el dibujo no trae altDeriv, y el dibujo manda cuando sí', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.mont.hD = 3.1;
    /* Dibujo silente: sobrevive lo digitado. */
    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(Number(m2.estado.mont.hD)).toBe(3.1);
    /* Dibujo con altDeriv: manda el dibujo. */
    const doc = docP1();
    doc.bajantes = [montanteRci({ altDeriv: 2.2 })];
    const m3 = mezclarOverrides(extraerGris(pisosEjemplo(doc)), prev);
    expect(Number(m3.estado.mont.hD)).toBe(2.2);
  });

  it('raiz guardada CON salida cede al montante fresco; zRam/cota digitados sobreviven', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.redes['p1'].raiz = 'B'; /* B tiene tramo de salida (B→C): no puede ser derivación */
    prev.redes['p1'].zRam = 4.2;
    prev.redes['p1'].nodos!['C'].z = 2.9;
    delete prev.redes['p1'].nodos!.B; // nudo nuevo para el merge: lo aporta el gris

    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.redes['p1'].raiz).toBe('C');
    expect(Number(m2.estado.redes['p1'].zRam)).toBe(4.2);
    expect(Number(m2.estado.redes['p1'].nodos?.C?.z)).toBe(2.9);
    /* El nudo B reaparece con la cota del dibujo (vacía) y A sigue sin cota digitada. */
    expect(m2.estado.redes['p1'].nodos?.B?.z).toBe('');
    expect(m2.estado.redes['p1'].nodos?.A?.z).toBe('');
  });

  it('raiz guardada con clave muerta en el grafo fresco cede ante la detección fresca', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const raizGris = m1.estado.redes['p1'].raiz;
    const prev = m1.estado;
    prev.redes['p1'].raiz = 'ZZ'; /* clave de esquema viejo: ya no existe en nodos frescos */
    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.redes['p1'].raiz).toBe(raizGris);
  });

  it('accesorios digitados en el modal (accManual) ganan sobre los del dibujo al re-mezclar', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    const ram = prev.redes['p1'].ramales[0];
    ram.accManual = true;
    ram.c90 = 3;
    ram.tee = 2;
    const tra = prev.redes['p1'].tramos[0];
    if (tra) {
      tra.accManual = true;
      tra.c90 = 4;
    }
    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    const ram2 = m2.estado.redes['p1'].ramales.find((r) => r.id === ram.id);
    expect(Number(ram2?.c90)).toBe(3);
    expect(Number(ram2?.tee)).toBe(2);
    if (tra) {
      const tra2 = m2.estado.redes['p1'].tramos.find((t) => t.id === tra.id);
      expect(Number(tra2?.c90)).toBe(4);
    }
  });

  it('red sin prev en el merge (clave nueva) sale completa del gris', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.redes['p1'].zRam = 4.2;
    delete (prev.redes as Record<string, unknown>)['p1'];

    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(Number(m2.estado.redes['p1'].zRam)).toBe(5.3);
    expect(m2.estado.redes['p1'].raiz).toBe('C');
    expect(Number(m2.estado.redes['p1'].nodos?.C?.z)).toBe(2.5);
  });

  it('el orden manual de ramales (moverRamal) sobrevive al re-merge; el gris aporta por id', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    /* [R1(p1|r2), R2(p1|r1), R3(p1|r3)] → [p1|r3, p1|r2, p1|r1] con fluyen digitado. */
    const [a, b, c] = prev.redes['p1'].ramales;
    prev.redes['p1'].ramales = [c, a, b];
    prev.redes['p1'].ramales[0].fluyen = 4;

    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.redes['p1'].ramales.map((r) => r.id)).toEqual(['p1|r3', 'p1|r2', 'p1|r1']);
    expect(Number(m2.estado.redes['p1'].ramales[0].fluyen)).toBe(4);
    /* La geometría gris sigue atada al id (dib 6/5/5) aunque el orden haya cambiado. */
    expect(m2.estado.redes['p1'].ramales.map((r) => Number(r.dib))).toEqual([6, 5, 5]);
    expect(m2.huerfanos).toEqual([]);
  });

  it('el diámetro del plano reemplaza al anterior y se conservan los ajustes de longitud equivalente', () => {
    const m1 = mezclarOverrides(extraerGris(pisosEjemplo()), null);
    const prev = m1.estado;
    prev.ajustesLeqRuta = { 'M1|gab:P3->gab:P2': 0, 'M1|gab:P2->gab:P1': 7.5 };
    prev.seccionesMontante = [
      {
        planId: 'p1',
        piso: 'P1',
        montanteId: 'MRCI1',
        material: 'Acero SCH 10',
        dnNominal: '1/2"',
        modo: 'manual',
        dnResuelto: '1/2"',
      },
    ];
    prev.mont.cuarto = [
      {
        ni: 'Base',
        nf: 'CB',
        mat: 'Acero SCH 10',
        dn: 'auto',
        L: 5,
        tee: 1,
        comp: 1,
        ret: 1,
        zi: 0,
        zf: 0,
        leqManual: 0,
      },
    ];

    const gris = extraerGris(pisosEjemplo());
    gris.estado.seccionesMontante = [
      { ...prev.seccionesMontante[0], dnNominal: '4"', dnResuelto: '4"' },
    ];
    const m2 = mezclarOverrides(gris, prev);
    /* El mapa de ajustes se conserva íntegro, incluido el 0 explícito. */
    expect(m2.estado.ajustesLeqRuta).toEqual(prev.ajustesLeqRuta);
    /* La sección antigua de media pulgada no debe reaparecer. */
    const secP1 = (m2.estado.seccionesMontante || []).filter((s) => s.piso === 'P1');
    expect(secP1).toHaveLength(1);
    expect(secP1[0].dnNominal).toBe('4"');
    expect(secP1[0].modo).toBe('manual');
    /* La fila Base→CB con ajuste manual ya no es el fixture viejo: no se purga. */
    expect(m2.estado.mont.cuarto).toHaveLength(1);
    expect(m2.estado.mont.cuarto[0].leqManual).toBe(0);
  });

  it('ramal nuevo del gris entra al final del orden previo', () => {
    /* El prev se construyó con un dibujo sin R3 (p1|r3); el dibujo de HOY lo trae. */
    const docSin = docP1();
    docSin.ramales = docSin.ramales!.filter((r) => r.id !== 'r3');
    const prev = mezclarOverrides(extraerGris(pisosEjemplo(docSin)), null).estado;

    const m2 = mezclarOverrides(extraerGris(pisosEjemplo()), prev);
    expect(m2.estado.redes['p1'].ramales.map((r) => r.id)).toEqual(['p1|r2', 'p1|r1', 'p1|r3']);
    expect(m2.huerfanos).toEqual([]);
  });
});
