import { describe, expect, it } from 'vitest';
import { propagarSanDiametroAguasAbajo } from '../drawingFlow.ts';
import { writeDiametroToDrawing } from '../../../utils/writeDiameterToDrawing.ts';
import {
  cadenaLargaTroncoPartido,
  datosRealesRS1RS2RS3,
  datosStorageRS,
  dosTributariosAlReceptor,
  nuncaBajaReceptorMayor,
  receptorVacioLlegadores,
  tributarioReceptorDeRamal,
} from './diameterCopyFixtures.ts';

/* ── Diámetros: propagación al mayor (ítem 11) — herencia simple ── */

describe('propagación de diámetros al mayor', () => {
  it('dos tributarios llegan a un tributario: el receptor sube al mayor de los asignados', () => {
    const { t1, t2, t3, ramales } = dosTributariosAlReceptor();
    // El usuario asigna 4" a T1 (panel): T3 sube EN VIVO al mayor de los asignados.
    t1.diametro = '4"';
    propagarSanDiametroAguasAbajo(ramales as never, 'T1');
    expect(t3.diametro).toBe('4"');
    // T2 luego a 3": el mayor sigue siendo 4" — T3 no baja.
    t2.diametro = '3"';
    propagarSanDiametroAguasAbajo(ramales as never, 'T2');
    expect(t3.diametro).toBe('4"');
  });

  it('cadena larga trib→ramal(tronco partido)→ramal→ramal: el mayor se propaga hasta el final', () => {
    const { t1, a, b, c, t2, ramales } = cadenaLargaTroncoPartido();
    // T1 = 4": baja en RS1a → RS1a sube y el mayor continúa por b y c EN VIVO — T2 sin
    // diámetro no bloquea (regla max-de-asignados).
    t1.diametro = '4"';
    propagarSanDiametroAguasAbajo(ramales as never, 'T1');
    expect(a.diametro).toBe('4"');
    expect(b.diametro).toBe('4"');
    expect(c.diametro).toBe('4"');
    // Luego asigna 3" a T2: el mayor sigue 4" — no baja.
    t2.diametro = '3"';
    propagarSanDiametroAguasAbajo(ramales as never, 'T2');
    expect(c.diametro).toBe('4"');
    // Un ramal NUNCA alimenta a un tributario: T9 receptor de ramal no cambia.
    const { tR, rUp2 } = tributarioReceptorDeRamal();
    propagarSanDiametroAguasAbajo([tR, rUp2] as never, 'RS10');
    expect(tR.diametro).toBe('2"');
  });

  it('nunca baja: receptor mayor conserva su diámetro', () => {
    const { a, t1 } = nuncaBajaReceptorMayor();
    propagarSanDiametroAguasAbajo([a, t1] as never, 'RS1');
    expect(t1.diametro).toBe('3"');
  });

  it('receptor VACÍO hereda el mayor de los llegadores (caso RS1/RS2→RS3 del usuario)', () => {
    const { rs1, rs2, rs3 } = receptorVacioLlegadores();
    propagarSanDiametroAguasAbajo([rs1, rs2, rs3] as never, 'RS2');
    // La asignación del último llegador dispara: RS3 adopta el mayor (4") aunque estaba vacío.
    expect(rs3.diametro).toBe('4"');
    // Orden de array inverso (receptor elegido directo): mismo resultado.
    const { rs1: rs1b, rs2: rs2b, rs3: rs3b } = receptorVacioLlegadores();
    propagarSanDiametroAguasAbajo([rs3b, rs2b, rs1b] as never, 'RS2');
    expect(rs3b.diametro).toBe('4"');
  });

  it('asignación desde la TABLA de diseño propaga al receptor vacío (ruta storage)', () => {
    // La tabla escribe DIRECTO al storage (sin updateElementById): writeDiametroToDrawing debe
    // disparar propagarSanDiametroAguasAbajo sobre los datos persistidos (orig. usuario).
    localStorage.clear();
    (globalThis as unknown as { localStorage: Storage }).localStorage.setItem(
      'civilflow_trazos_p1',
      JSON.stringify(datosStorageRS()),
    );
    const plans = [{ id: 'p1', status: 'confirmed' }] as unknown as Parameters<
      typeof writeDiametroToDrawing
    >[3];
    // Asignar RS1 = 4" desde la tabla: solo RS1 cambia (falta RS2).
    expect(writeDiametroToDrawing('RS1-p1', 'san', '4"', plans).ok).toBe(true);
    const read = (): Record<string, string> => {
      const data = JSON.parse(
        (globalThis as unknown as { localStorage: Storage }).localStorage.getItem(
          'civilflow_trazos_p1',
        ) || '{}',
      ) as { ramales: Array<{ id: string; diametro?: string }> };
      return Object.fromEntries(data.ramales.map((r) => [r.id, r.diametro || '']));
    };
    expect(read().RS1).toBe('4"');
    // RS3 hereda en la primera escritura (max-de-asignados: RS1 ya aporta 4").
    expect(read().RS3).toBe('4"');
    // Asignar RS2 = 2" (último llegador faltante): el mayor sigue 4" — no baja.
    expect(writeDiametroToDrawing('RS2-p1', 'san', '2"', plans).ok).toBe(true);
    const byId = read();
    expect(byId.RS2).toBe('2"');
    expect(byId.RS3).toBe('4"');
  });

  it('datos reales del usuario: fin cruzados por split + hermano en la unión (RS1/RS2→RS3)', () => {
    const { rs1, rs2, rs3 } = datosRealesRS1RS2RS3();
    propagarSanDiametroAguasAbajo([rs1, rs2, rs3] as never, 'RS2');
    expect(rs3.diametro).toBe('4"');
    // El hermano RS2 no es "engullido" por RS1: conserva su propio diámetro.
    expect(rs2.diametro).toBe('2"');
  });
});
