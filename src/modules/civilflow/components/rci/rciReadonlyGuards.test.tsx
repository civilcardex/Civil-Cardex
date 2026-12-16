// @vitest-environment jsdom
/** Guardas H-01/H-03 en RciGroupField y commitTipo: en solo lectura ningún blur/foco/cambio
 *  escribe ni normaliza, y un numérico inválido sin rango nunca llega al setter del padre. */
import { describe, expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { convertirNumero, RciGroupField } from './RciGroupField.tsx';
import type { DefCampo } from './RCIGroupTable.tsx';
import { TablaPisos } from './RCIFloorsTable.tsx';
import type { RciCtx } from './RCIUI.tsx';
import { clasificar, compute } from '../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../lib/rci/example.ts';
import { filasTipologias } from '../../utils/rci/RCIRowsModel.ts';

/** React 19 escucha `input` para onChange y `focusout` para onBlur. */
const escribir = (input: HTMLInputElement, valor: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const salir = (input: HTMLInputElement): void => {
  input.dispatchEvent(new Event('focusout', { bubbles: true }));
};
const elegir = (sel: HTMLSelectElement, valor: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  setter?.call(sel, valor);
  sel.dispatchEvent(new Event('change', { bubbles: true }));
};

const defNumSinRango: DefCampo = { path: 'tub.Vmax', lbl: 'Velocidad máxima', ayu: '', num: true };
const defNumConRango: DefCampo = {
  path: 'roc.S',
  lbl: 'Separación S',
  ayu: '',
  num: true,
  rango: () => ({ min: 0, max: 10 }),
};
const defSelect: DefCampo = {
  path: 'clas.sistema',
  lbl: 'Sistema',
  ayu: '',
  opts: ['Sí', 'No'],
};

describe('RciGroupField: H-01/H-03', () => {
  it('valida el formato de miles antes de aplicar el rango y conserva el tecleo parcial', () => {
    const estado = ejemploVerificacion();
    const resultado = compute(estado);
    const campo = { ...defNumConRango, rango: () => ({ min: 0, max: 1200 }) };
    const convertir = (v: string) => convertirNumero(campo, v, estado, resultado);
    expect(convertir('1.066,20')).toEqual({ valido: true, valor: '1066.20' });
    expect(convertir('2,')).toEqual({ valido: true, valor: '2.' });
    expect(convertir('3.5,2').valido).toBe(false);
    expect(convertir('1.200,01').valido).toBe(false);
    expect(convertir('').valido).toBe(true);
  });

  it('sin rango: inválido no persiste; válido persiste crudo y el blur normaliza lo editado', async () => {
    const alCambiar = vi.fn();
    const r = await renderEnJsdom(
      <RciGroupField
        def={defNumSinRango}
        valor="2,50"
        valorMostrado="2,50"
        editable
        estiloControl={{}}
        conError={false}
        alCambiar={alCambiar}
        alCambiarNumero={vi.fn()}
        alSalirNumero={vi.fn()}
      />,
    );
    try {
      const input = r.container.querySelector<HTMLInputElement>('[data-campo="tub.Vmax"]')!;
      escribir(input, 'abc');
      salir(input);
      expect(alCambiar).not.toHaveBeenCalled();
      escribir(input, '5,8');
      expect(alCambiar).toHaveBeenCalledWith('5,8');
      salir(input);
      expect(alCambiar).toHaveBeenCalledWith('5,80');
    } finally {
      await r.unmount();
    }
  });

  it('con rango: blur con error previo del padre no normaliza (habiaError)', async () => {
    const alCambiarNumero = vi.fn();
    const alSalirNumero = vi.fn();
    const r = await renderEnJsdom(
      <RciGroupField
        def={defNumConRango}
        valor="2,50"
        valorMostrado="2,50"
        editable
        estiloControl={{}}
        conError
        alCambiar={vi.fn()}
        alCambiarNumero={alCambiarNumero}
        alSalirNumero={alSalirNumero}
      />,
    );
    try {
      const input = r.container.querySelector<HTMLInputElement>('[data-campo="roc.S"]')!;
      escribir(input, '2,5');
      expect(alCambiarNumero).toHaveBeenCalledTimes(1);
      salir(input);
      expect(alSalirNumero).toHaveBeenCalledTimes(1);
      /* Sin segunda llamada: el blur no reescribe el valor ya tecleado cuando había error. */
      expect(alCambiarNumero).toHaveBeenCalledTimes(1);
    } finally {
      await r.unmount();
    }
  });

  it('select en solo lectura: el cambio programático no invoca alCambiar', async () => {
    const alCambiar = vi.fn();
    const r = await renderEnJsdom(
      <RciGroupField
        def={defSelect}
        valor="Sí"
        valorMostrado="Sí"
        editable={false}
        estiloControl={{}}
        conError={false}
        alCambiar={alCambiar}
        alCambiarNumero={vi.fn()}
        alSalirNumero={vi.fn()}
      />,
    );
    try {
      const sel = r.container.querySelector<HTMLSelectElement>('[data-campo="clas.sistema"]')!;
      elegir(sel, 'No');
      expect(alCambiar).not.toHaveBeenCalled();
    } finally {
      await r.unmount();
    }
  });

  it('numérico en solo lectura: foco+blur sin teclear no escribe ni invoca salidas', async () => {
    const alCambiar = vi.fn();
    const alCambiarNumero = vi.fn();
    const alSalirNumero = vi.fn();
    const r = await renderEnJsdom(
      <RciGroupField
        def={defNumSinRango}
        valor="3.456"
        valorMostrado="3.456"
        editable={false}
        estiloControl={{}}
        conError={false}
        alCambiar={alCambiar}
        alCambiarNumero={alCambiarNumero}
        alSalirNumero={alSalirNumero}
      />,
    );
    try {
      const input = r.container.querySelector<HTMLInputElement>('[data-campo="tub.Vmax"]')!;
      input.focus();
      salir(input);
      expect(alCambiar).not.toHaveBeenCalled();
      expect(alCambiarNumero).not.toHaveBeenCalled();
      /* El guard H-03 retorna antes de blurNum: salir del campo no normaliza lo guardado. */
      expect(alSalirNumero).not.toHaveBeenCalled();
    } finally {
      await r.unmount();
    }
  });
});

/** Stub mínimo para TablaPisos: solo lee clas.zonasAlmacenamiento y el estado. */
function ctxStub(ctxEstado: ReturnType<typeof ejemploVerificacion>): RciCtx {
  return {
    estado: ctxEstado,
    R: null,
    tips: null,
    edit: false,
    editar: () => {},
  } as unknown as RciCtx;
}

describe('TablaPisos: commitTipo en solo lectura', () => {
  it('sin EDITAR: teclear el nivel tipo y salir no renombra ni asigna', async () => {
    const st = ejemploVerificacion();
    st.pisos.rows[0].pisoTipo = 'A';
    st.pisos.tipoRep = { A: st.pisos.rows[0].nombre };
    const filas = filasTipologias(st, clasificar(st)).slice(0, 2);
    const renombrar = vi.fn(() => null);
    const asignar = vi.fn();
    const r = await renderEnJsdom(
      <TablaPisos
        ctx={ctxStub(st)}
        filas={filas}
        nota="2 piso(s)"
        tipos={[{ tipo: 'A', rep: 'P3', count: 2 }]}
        asignar={asignar}
        renombrar={renombrar}
        globalEstado={st}
        setPiso={(() => () => {}) as never}
      />,
    );
    try {
      const input = Array.from(r.container.querySelectorAll('input')).find(
        (el) => el.getAttribute('aria-label') === `Nivel tipo de ${st.pisos.rows[0].nombre}`,
      ) as HTMLInputElement;
      escribir(input, 'oficinas');
      salir(input);
      expect(renombrar).not.toHaveBeenCalled();
      expect(asignar).not.toHaveBeenCalled();
    } finally {
      await r.unmount();
    }
  });
});
