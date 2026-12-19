// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { act } from 'react';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { PerfilSvg } from './RCISvgProfile.tsx';
import type { Edificio, PisoOut, Tips } from '../../lib/rci/types.ts';

/** Overlay pfhit del perfil: al pasar el cursor por la franja del piso, la tarjeta muestra los
 *  valores calculados de ESE piso (ped. usuario: el overlay del HTML). Un piso sin red
 *  calculada muestra guiones solo en lo que no tiene. */

const piso = (parcial: Partial<PisoOut>): PisoOut =>
  ({
    f: { i: 0, nombre: 'Cubierta', npt: 5.5, salida: 'Sí', sinRoc: false, vreg: '', vrp: '' },
    tId: 'TT1',
    zT: 8,
    zS: 5,
    ...parcial,
  }) as PisoOut;

const edif = (pf: PisoOut[]): Edificio =>
  ({
    pf,
    gov: pf[0],
    Pc: 175,
    zB: 0,
    zBase: 0,
  }) as unknown as Edificio;

const tips = {
  groups: [{ id: 'TT1', tipo: 'AB1', pisos: [0], rep: 0 }],
  tipOf: ['TT1'],
  idx: [0],
  activeId: 'TT1',
} as unknown as Tips;

function pasaCursor(rect: Element) {
  rect.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 300, clientY: 200 }));
}

describe('PerfilSvg — overlay pfhit', () => {
  it('muestra caudal, presiones, holgura y avisos del piso con valores', async () => {
    const r = await renderEnJsdom(
      <PerfilSvg
        edif={edif([
          piso({
            Q: 135.5,
            Preq: 43.6,
            disp: 160,
            holg: 116.4,
            okH: true,
            Pst: 151.4,
            vrp: true,
            vrpSet: 140,
            reg: true,
            res15: 120,
          }),
        ])}
        bomba={{ JkStart: 160, JkStop: 170 }}
        tips={tips}
      />,
    );
    const rects = r.container.querySelectorAll('rect.pfhit');
    expect(rects).toHaveLength(1);
    await act(async () => {
      pasaCursor(rects[0]);
    });
    /* La tarjeta va en portal a <body> (como el HTML): se busca fuera del contenedor. */
    const tip = document.querySelector('.pftip');
    expect(tip).not.toBeNull();
    const texto = tip?.textContent ?? '';
    expect(texto).toContain('Cubierta');
    expect(texto).toContain('AB1');
    expect(texto).toContain('135,5');
    expect(texto).toContain('43,6');
    expect(texto).toContain('+116,4');
    expect(texto).toContain('VRP en la derivación');
    expect(texto).toContain('ajuste a 140 psi');
    expect(texto).toContain('Válvula reguladora');
    await r.unmount();
  });

  it('piso sin red calculada muestra guiones sin romper la tarjeta', async () => {
    const r = await renderEnJsdom(
      <PerfilSvg
        edif={edif([
          piso({
            Q: undefined,
            Preq: undefined,
            disp: undefined,
            holg: undefined,
            Pst: undefined,
            res: undefined,
          }),
        ])}
        tips={tips}
      />,
    );
    const rect = r.container.querySelector('rect.pfhit');
    expect(rect).not.toBeNull();
    await act(async () => {
      pasaCursor(rect as Element);
    });
    const tip = document.querySelector('.pftip');
    expect(tip).not.toBeNull();
    expect(tip?.textContent).toContain('— gpm');
    expect(tip?.textContent).toContain('— psi');
    await r.unmount();
  });
});
