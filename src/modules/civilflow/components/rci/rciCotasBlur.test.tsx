// @vitest-environment jsdom
/** Cotas de nudo (origen/destino) y de la derivación en Tramos del piso (sub Hidráulica
 *  RCI, Red Contra Incendio): enfocar y salir sin teclear —o consultar, donde la celda
 *  editable fuerza el blur— no debe escribir nada ni redondear lo guardado («3.456»
 *  llegaba a «3,46»); lo válido con coma o punto se guarda tal cual al teclear, borrar
 *  hereda (vacío) y el texto inválido nunca se persiste. Ej: foco en «3.456» + salir →
 *  cero llamadas a setZNudo. */
import { describe, expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { RciTramosTable } from './RCITramosTable.tsx';
import { HydraulicFloorTables } from './HydraulicFloorTables.tsx';
import type { RciCtx } from './RCIUI.tsx';
import type { FilaTramoRci } from '../../utils/rci/RCIRowsModel.ts';
import type { Red } from '../../lib/rci/types.ts';

/** React 19 escucha `input` para onChange y `focusout` para onBlur. */
const escribir = (input: HTMLInputElement, valor: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const salir = (input: HTMLInputElement): void => {
  input.dispatchEvent(new Event('focusout', { bubbles: true }));
};
const cota = (contenedor: HTMLElement, etiqueta: string): HTMLInputElement =>
  contenedor.querySelector<HTMLInputElement>(`[aria-label="${etiqueta}"]`)!;

/** Tramo A→B de fábrica: nulos de cálculo (solo se ejercitan las cotas A y B). */
const tramo: FilaTramoRci = {
  id: '1|RRCI9',
  nombre: 'RRCI9',
  de: 'A',
  a: 'B',
  iniDibujo: '',
  finDibujo: '',
  mat: 'Acero SCH 40',
  dn: '4"',
  L: 3,
  desgPlanta: 3,
  desgBajada: null,
  dnUsado: '4"',
  Q: null,
  Pf: null,
  Pe: null,
  Pfin: null,
  V: null,
  Qpropio: null,
  Qotros: null,
  Pini: null,
  ok: false,
};

/** Red mínima con cotas digitadas de precisión: A «3.456» y B «2.5». */
const redMin: Red = {
  ramales: [],
  tramos: [],
  nodos: { A: { z: '3.456' }, B: { z: '2.5' } },
};

function montarTramos(editTram: boolean, guardarZ: (nodo: string, v: string) => void) {
  return renderEnJsdom(
    <RciTramosTable
      trams={[tramo]}
      fijosT={new Map()}
      red={redMin}
      editTram={editTram}
      setTramo={() => () => {}}
      setZNudo={(nodo) => (v) => guardarZ(nodo, v)}
      zRamTxt="5"
      raiz="B"
      altDeriv={2.5}
      sistema="Húmedo"
    />,
  );
}

/** Stub mínimo para HydraulicFloorTables: solo lee montantes y especiales del estado. */
const ctxStub = {
  estado: { montantes: [], esp: [] },
  R: null,
  tips: null,
  edit: false,
  editar: () => {},
} as unknown as RciCtx;

function montarRaiz(editTram: boolean, guardarZ: (nodo: string, v: string) => void) {
  return renderEnJsdom(
    <HydraulicFloorTables
      ctx={ctxStub}
      subActiva="tramos"
      planId="p1"
      editRam={false}
      toggleEditRam={() => {}}
      editTram={editTram}
      toggleEditTram={() => {}}
      matRamales=""
      C={null}
      sinSistema={false}
      sistemaRamales="Húmedo"
      zRamTxt="5"
      rams={[]}
      rd={null}
      setRamal={() => () => {}}
      okN={false}
      roc={{ Nreq: 1, Nramal: 1, Llargo: 1 }}
      strip={null}
      trams={[]}
      fijosT={new Map()}
      red={redMin}
      setTramo={() => () => {}}
      setZNudo={(nodo) => (v) => guardarZ(nodo, v)}
      setRedK={() => () => {}}
      setTramoAcc={() => {}}
      raiz="B"
      raizMontante="B"
      nudosLista={['A', 'B']}
      altDeriv={2.5}
      zRaizTxt="3.456"
      onVerVrp={() => {}}
    />,
  );
}

describe('RciTramosTable: cotas de origen y destino', () => {
  it('en consulta: enfocar y salir (blur forzado) y teclear no escribe', async () => {
    const guardarZ = vi.fn();
    const r = await montarTramos(false, guardarZ);
    try {
      const input = cota(r.container, 'Cota del nudo A');
      input.focus();
      await r.flush();
      salir(input);
      await r.flush();
      escribir(input, '9,9');
      await r.flush();
      salir(input);
      await r.flush();
      expect(guardarZ).not.toHaveBeenCalled();
    } finally {
      await r.unmount();
    }
  });

  it('editable: enfocar «3.456» y salir sin teclear no escribe ni redondea', async () => {
    const guardarZ = vi.fn();
    const r = await montarTramos(true, guardarZ);
    try {
      const input = cota(r.container, 'Cota del nudo A');
      input.focus();
      await r.flush();
      expect(input.value).toBe('3.456');
      salir(input);
      await r.flush();
      expect(guardarZ).not.toHaveBeenCalled();
    } finally {
      await r.unmount();
    }
  });

  it('editable: válido con coma o punto se guarda tal cual al teclear; el blur no reescribe', async () => {
    const guardarZ = vi.fn();
    const r = await montarTramos(true, guardarZ);
    try {
      const origen = cota(r.container, 'Cota del nudo A');
      origen.focus();
      await r.flush();
      escribir(origen, '4,567');
      await r.flush();
      salir(origen);
      await r.flush();
      const destino = cota(r.container, 'Cota del nudo B');
      destino.focus();
      await r.flush();
      escribir(destino, '4.567');
      await r.flush();
      salir(destino);
      await r.flush();
      expect(guardarZ.mock.calls).toEqual([
        ['A', '4,567'],
        ['B', '4.567'],
      ]);
    } finally {
      await r.unmount();
    }
  });

  it('editable: borrar persiste vacío (hereda) y el blur no agrega otra escritura', async () => {
    const guardarZ = vi.fn();
    const r = await montarTramos(true, guardarZ);
    try {
      const input = cota(r.container, 'Cota del nudo A');
      input.focus();
      await r.flush();
      escribir(input, '');
      await r.flush();
      salir(input);
      await r.flush();
      expect(guardarZ.mock.calls).toEqual([['A', '']]);
    } finally {
      await r.unmount();
    }
  });

  it('editable: el texto inválido no se persiste; al teclear un válido sí', async () => {
    const guardarZ = vi.fn();
    const r = await montarTramos(true, guardarZ);
    try {
      const input = cota(r.container, 'Cota del nudo A');
      input.focus();
      await r.flush();
      escribir(input, 'abc');
      await r.flush();
      expect(guardarZ).not.toHaveBeenCalled();
      escribir(input, '7,5');
      await r.flush();
      salir(input);
      await r.flush();
      expect(guardarZ.mock.calls).toEqual([['A', '7,5']]);
    } finally {
      await r.unmount();
    }
  });
});

describe('HydraulicFloorTables: cota de la derivación (raíz)', () => {
  it('en consulta: enfocar y salir (blur forzado) y teclear no escribe', async () => {
    const guardarZ = vi.fn();
    const r = await montarRaiz(false, guardarZ);
    try {
      const input = cota(r.container, 'Cota de la derivación');
      input.focus();
      await r.flush();
      salir(input);
      await r.flush();
      escribir(input, '9,9');
      await r.flush();
      salir(input);
      await r.flush();
      expect(guardarZ).not.toHaveBeenCalled();
    } finally {
      await r.unmount();
    }
  });

  it('editable: enfocar «3.456» y salir sin teclear no escribe ni redondea', async () => {
    const guardarZ = vi.fn();
    const r = await montarRaiz(true, guardarZ);
    try {
      const input = cota(r.container, 'Cota de la derivación');
      input.focus();
      await r.flush();
      expect(input.value).toBe('3.456');
      salir(input);
      await r.flush();
      expect(guardarZ).not.toHaveBeenCalled();
    } finally {
      await r.unmount();
    }
  });

  it('editable: válido con punto o coma se guarda tal cual al teclear; el blur no reescribe', async () => {
    const guardarZ = vi.fn();
    const r = await montarRaiz(true, guardarZ);
    try {
      const input = cota(r.container, 'Cota de la derivación');
      input.focus();
      await r.flush();
      escribir(input, '5.256');
      await r.flush();
      salir(input);
      await r.flush();
      input.focus();
      await r.flush();
      escribir(input, '6,50');
      await r.flush();
      salir(input);
      await r.flush();
      expect(guardarZ.mock.calls).toEqual([
        ['B', '5.256'],
        ['B', '6,50'],
      ]);
    } finally {
      await r.unmount();
    }
  });

  it('editable: el texto inválido no se persiste y borrar persiste vacío (hereda)', async () => {
    const guardarZ = vi.fn();
    const r = await montarRaiz(true, guardarZ);
    try {
      const input = cota(r.container, 'Cota de la derivación');
      input.focus();
      await r.flush();
      escribir(input, 'xyz');
      await r.flush();
      expect(guardarZ).not.toHaveBeenCalled();
      escribir(input, '');
      await r.flush();
      salir(input);
      await r.flush();
      expect(guardarZ.mock.calls).toEqual([['B', '']]);
    } finally {
      await r.unmount();
    }
  });
});
