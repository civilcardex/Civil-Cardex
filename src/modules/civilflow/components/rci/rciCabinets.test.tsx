// @vitest-environment jsdom
/** Gabinetes RCI (Red Contra Incendio) sobre el ejemplo de verificación: la ruta del montante
 *  tiene 21 columnas en dos niveles (§2.4), Ø efectivo único por sección del piso inicial, cotas
 *  zi/zf y Leq (Longitud Equivalente, Leq) editable solo en esa tabla (§2.5: manual sustituye la
 *  automática, 0 explícito persiste, vacío vuelve a Auto, inválido no guarda). */
import { useState, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import WriteGuard from '../../../../components/shared/WriteGuard.tsx';
import { clasificar, compute } from '../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../lib/rci/example.ts';
import type { RciState } from '../../lib/rci/types.ts';
import RciGabinetes from './RCICabinets.tsx';
import { NavRciProvider, type RciCtx } from './RCIUI.tsx';

/* La ruta lee los planos para escribir el Ø del montante en el dibujo; en la prueba no hay
 * proyecto cargado (el guardado real se cubre en sus servicios). */
vi.mock('../../context/PlansContext.tsx', () => ({ usePlans: () => ({ plans: [] }) }));

/** React 19 escucha `input` para onChange y `focusout` para onBlur. */
const escribir = (input: HTMLInputElement, valor: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
const salir = (input: HTMLInputElement): void => {
  input.dispatchEvent(new Event('focusout', { bubbles: true }));
};

/** "16,10" → 16.1 (coma decimal es-CO con miles por punto). */
const numDe = (s: string): number => Number(s.replace(/\./g, '').replace(',', '.'));

/** Nav mínima con estado: la sub-pestaña activa vive aquí (sin ella irA es un noop). */
function NavHarness({ children }: { children: ReactNode }) {
  const [sub, setSub] = useState<string | null>(null);
  return (
    <NavRciProvider nav={{ tab: 'gabinetes', sub, irA: (_tab, s) => setSub(s ?? null) }}>
      {children}
    </NavRciProvider>
  );
}

/** Gabinetes con estado vivo: ctx.editar aplica la función y recalcula, como RciDesign. */
function Harness({
  inicial,
  puedeEditar = true,
  alEditar,
}: {
  inicial: RciState;
  puedeEditar?: boolean;
  alEditar?: (fn: (e: RciState) => RciState) => void;
}) {
  const [estado, setEstado] = useState(inicial);
  const tips = clasificar(estado);
  const R = compute(estado, tips);
  const ctx: RciCtx = {
    estado,
    R,
    tips,
    edit: false,
    editar: (fn) => {
      alEditar?.(fn);
      setEstado((prev) => fn(prev));
    },
  };
  const cuerpo = (
    <NavHarness>
      <RciGabinetes ctx={ctx} />
    </NavHarness>
  );
  return puedeEditar ? cuerpo : <WriteGuard puedeEditar={false}>{cuerpo}</WriteGuard>;
}

const tablaRuta = (c: HTMLElement): HTMLTableElement =>
  [...c.querySelectorAll('table')].find(
    (candidate) => candidate.caption?.textContent === 'Ruta del montante',
  )!;

const botonPorTexto = (c: HTMLElement, texto: string): HTMLButtonElement =>
  Array.from(c.querySelectorAll('button')).find((b) => b.textContent?.trim() === texto)!;

const inputsLeq = (c: HTMLElement): HTMLInputElement[] =>
  Array.from(c.querySelectorAll<HTMLInputElement>('input[data-leq]'));

describe('Ruta del montante: 21 columnas (§2.4)', () => {
  it('muestra la velocidad alta con su valor y una ayuda vinculada al botón', async () => {
    const estado = ejemploVerificacion();
    estado.tub.Vmax = 1;
    const { container, unmount } = await renderEnJsdom(<Harness inicial={estado} />);
    try {
      const boton = botonPorTexto(tablaRuta(container), 'Velocidad alta');
      const ayuda = document.getElementById(boton.getAttribute('aria-describedby')!);
      expect(boton.hasAttribute('title')).toBe(false);
      expect(ayuda?.getAttribute('role')).toBe('tooltip');
      expect(ayuda?.textContent).toContain('m/s');
      expect(ayuda?.textContent).toContain('diámetro del tramo');
    } finally {
      await unmount();
    }
  });

  it('encabezado de 2 niveles con grupos, Ø único, cotas y Leq; filas alineadas a 21', async () => {
    const estado = ejemploVerificacion();
    const tips = clasificar(estado);
    const R = compute(estado, tips);
    const { container, unmount } = await renderEnJsdom(
      <RciGabinetes ctx={{ estado, tips, R, edit: false, editar: () => {} }} />,
    );
    try {
      const table = tablaRuta(container);
      /* Grupo (fila 1): texto + colSpan/rowSpan; Accesorios ocupa las dos filas. */
      const grupos = [...table.tHead!.rows[0].cells].map(
        (th) => [th.childNodes[0].textContent?.trim(), th.colSpan, th.rowSpan] as const,
      );
      expect(grupos).toEqual([
        ['Tramo del montante', 2, 1],
        ['Gabinete en el nudo inicial', 2, 1],
        ['Tubería', 3, 1],
        ['Accesorios', 1, 2],
        ['Cotas (m)', 2, 1],
        ['Resultados', 11, 1],
      ]);
      /* Rótulo en el disparador .tip-label del th (InfoPopover): primer nodo del th. */
      const etiquetas = [...table.tHead!.rows[1].cells].map(
        (th) => th.childNodes[0].textContent ?? '',
      );
      expect(etiquetas).toEqual([
        'Desde',
        'Hasta',
        'Salida',
        'Caudal (gpm)',
        'Material',
        'Ø',
        'L (m)',
        'Inicio',
        'Fin',
        'P inicio (psi)',
        'q entra (gpm)',
        'Q (gpm)',
        'C',
        'Leq (m)',
        'L total (m)',
        'Pf (psi)',
        'Pe (psi)',
        'P fin (psi)',
        'V (m/s)',
        'Estado',
      ]);
      /* Orden completo de las 21 columnas (Accesorios de la fila 1 va tras L (m)). */
      const orden = [...etiquetas.slice(0, 7), 'Accesorios', ...etiquetas.slice(7)];
      expect(orden).toHaveLength(21);
      expect(etiquetas).not.toContain('Ø usado');
      expect(etiquetas).not.toContain('Gabinete');

      const rows = [...table.tBodies[0].rows];
      expect(rows).not.toHaveLength(0);
      expect(rows.map((row) => row.cells.length)).toEqual(rows.map(() => 21));
      /* Desde/Hasta separados y cotas zi→zf del ejemplo (§2.8: 13,40 → 7,30). */
      expect(rows[0].cells[0].textContent).toContain('Gab P3');
      expect(rows[0].cells[1].textContent).toContain('Gab P2');
      expect(rows[0].cells[8].textContent).toBe('13,40');
      expect(rows[0].cells[9].textContent).toBe('7,30');
      /* Ø efectivo único (columna 6): el usado por el cálculo, sin columna gemela. */
      expect(rows[0].cells[5].textContent).toBe(R.gab?.rows[0].dnUsed);
      /* Accesorios muestra la Leq efectiva debajo si es positiva (cuarto: 34,53 m) y sin input. */
      expect(rows[3].cells[7].textContent).toContain('Leq 34,53 m');
      expect(rows[3].cells[7].querySelector('input')).toBeNull();
      /* Resumen de 4 métricas con la cota de la salida en la primera; la cota del gabinete usa la
       * altura de salida del montante (1,20 m), no la de la siamesa (0,75 m). */
      expect(container.textContent).toContain(
        'Presión mínima · salida más remota (P3, cota 13,40 m)',
      );
      expect(container.textContent).toContain('Salidas activas');
      expect(container.textContent).toContain('30 min');
      expect(container.textContent).not.toContain('0,75');
      /* Sin secciones por piso, cada nudo Gab/Cambio avisa «Montante pendiente» (§2.6.3). */
      expect(rows[0].cells[20].textContent).toContain('Montante pendiente');
    } finally {
      await unmount();
    }
  });

  it('con secciones en todos los pisos no hay «Montante pendiente»', async () => {
    const estado = ejemploVerificacion();
    estado.seccionesMontante = (['P3', 'P2', 'P1'] as const).map((piso) => ({
      planId: 'A',
      piso,
      material: 'Acero SCH 10',
      dnNominal: '4"',
      modo: 'manual' as const,
      dnResuelto: '4"',
    }));
    const r = await renderEnJsdom(<Harness inicial={estado} />);
    try {
      /* Sin botones de aviso (la frase en la ayuda del encabezado Estado no cuenta). */
      const avisos = Array.from(tablaRuta(r.container).querySelectorAll('button')).filter(
        (b) => b.textContent?.trim() === 'Montante pendiente',
      );
      expect(avisos).toHaveLength(0);
    } finally {
      await r.unmount();
    }
  });
});

describe('Edición de Leq en la Ruta (§2.5)', () => {
  it('manual 10 sustituye la automática, propaga a L total/Pf y Restaurar vuelve a Auto', async () => {
    const r = await renderEnJsdom(<Harness inicial={ejemploVerificacion()} />);
    try {
      const pfAntes = numDe(tablaRuta(r.container).tBodies[0].rows[0].cells[16].textContent!);
      botonPorTexto(r.container, 'EDITAR').click();
      await r.flush();
      const input = inputsLeq(r.container)[0];
      expect(input.getAttribute('aria-label')).toContain('Gab P3 a Gab P2');
      expect(input.getAttribute('aria-label')).toContain('(automática)');
      expect(input.readOnly).toBe(false);
      escribir(input, '10');
      salir(input);
      await r.flush();
      const filas = tablaRuta(r.container).tBodies[0].rows;
      expect(inputsLeq(r.container)[0].value).toBe('10,00');
      expect(inputsLeq(r.container)[0].getAttribute('aria-label')).toContain('(manual)');
      expect(filas[0].cells[14].getAttribute('data-leq-origen')).toBe('manual');
      /* L total = L (6,10) + Leq manual (10) y Pf sube en la misma fila. */
      expect(filas[0].cells[15].textContent).toBe('16,10');
      expect(numDe(filas[0].cells[16].textContent!)).toBeGreaterThan(pfAntes);
      /* La confirmación no es falsa: saliendo de edición el valor manual se sigue viendo. */
      botonPorTexto(r.container, 'LISTO').click();
      await r.flush();
      expect(inputsLeq(r.container)[0].value).toBe('10,00');

      botonPorTexto(r.container, 'EDITAR').click();
      await r.flush();
      const restaurar = Array.from(r.container.querySelectorAll('button')).find((b) =>
        b.getAttribute('aria-label')?.startsWith('Restaurar Leq automática del tramo Gab P3'),
      )!;
      expect(restaurar).toBeTruthy();
      restaurar.click();
      await r.flush();
      const fila0 = tablaRuta(r.container).tBodies[0].rows[0];
      expect(fila0.cells[14].getAttribute('data-leq-origen')).toBe('auto');
      expect(fila0.cells[15].textContent).toBe('6,10');
    } finally {
      await r.unmount();
    }
  });

  it('0 explícito en Base→CB persiste como manual; vaciar la celda vuelve a la automática', async () => {
    const r = await renderEnJsdom(<Harness inicial={ejemploVerificacion()} />);
    try {
      botonPorTexto(r.container, 'EDITAR').click();
      await r.flush();
      const inputCb = inputsLeq(r.container).at(-1)!;
      expect(inputCb.getAttribute('aria-label')).toContain('Base a CB');
      escribir(inputCb, '0');
      salir(inputCb);
      await r.flush();
      let filaCb = tablaRuta(r.container).tBodies[0].rows[3];
      expect(inputsLeq(r.container).at(-1)!.value).toBe('0,00');
      expect(filaCb.cells[14].getAttribute('data-leq-origen')).toBe('manual');
      /* Sin Leq positiva, Accesorios no la muestra debajo; L total queda en la L física. */
      expect(filaCb.cells[7].textContent).not.toContain('Leq');
      expect(filaCb.cells[15].textContent).toBe('3,00');

      escribir(inputsLeq(r.container).at(-1)!, '');
      salir(inputsLeq(r.container).at(-1)!);
      await r.flush();
      filaCb = tablaRuta(r.container).tBodies[0].rows[3];
      expect(filaCb.cells[14].getAttribute('data-leq-origen')).toBe('auto');
      expect(inputsLeq(r.container).at(-1)!.value).toBe('34,53');
      expect(filaCb.cells[7].textContent).toContain('Leq 34,53 m');
    } finally {
      await r.unmount();
    }
  });

  it('inválido/negativo no guarda, mantiene la edición, avisa y refocaliza; coma decimal válido sí', async () => {
    const alEditar = vi.fn();
    const r = await renderEnJsdom(<Harness inicial={ejemploVerificacion()} alEditar={alEditar} />);
    try {
      botonPorTexto(r.container, 'EDITAR').click();
      await r.flush();
      const input = inputsLeq(r.container)[0];
      escribir(input, '-3');
      salir(input);
      await r.flush();
      expect(alEditar).not.toHaveBeenCalled();
      expect(input.value).toBe('-3'); // borrador visible, sin guardar
      expect(r.container.querySelector('[role="alert"]')?.textContent).toContain('Leq inválida');
      expect(document.activeElement).toBe(input);
      /* LISTO con el borrador inválido no sale de la edición ni confirma nada. */
      botonPorTexto(r.container, 'LISTO').click();
      await r.flush();
      expect(botonPorTexto(r.container, 'LISTO')).toBeTruthy();
      expect(alEditar).not.toHaveBeenCalled();

      escribir(input, '10,5');
      salir(input);
      await r.flush();
      expect(alEditar).toHaveBeenCalledTimes(1);
      expect(inputsLeq(r.container)[0].value).toBe('10,50');
      expect(r.container.querySelector('[role="alert"]')).toBeNull();
    } finally {
      await r.unmount();
    }
  });

  it('Escape deshace el borrador local sin guardar y sin tocar otras filas', async () => {
    const alEditar = vi.fn();
    const r = await renderEnJsdom(<Harness inicial={ejemploVerificacion()} alEditar={alEditar} />);
    try {
      botonPorTexto(r.container, 'EDITAR').click();
      await r.flush();
      const input = inputsLeq(r.container)[0];
      escribir(input, '99');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      salir(input);
      await r.flush();
      expect(alEditar).not.toHaveBeenCalled();
      expect(inputsLeq(r.container)[0].value).toBe('0,00');
    } finally {
      await r.unmount();
    }
  });

  it('solo lectura (WriteGuard): sin EDITAR, sin restaurar y ningún tecleo llega a editar', async () => {
    const alEditar = vi.fn();
    const r = await renderEnJsdom(
      <Harness inicial={ejemploVerificacion()} puedeEditar={false} alEditar={alEditar} />,
    );
    try {
      expect(botonPorTexto(r.container, 'EDITAR')).toBeFalsy();
      const input = inputsLeq(r.container)[0];
      expect(input.readOnly).toBe(true);
      escribir(input, '10');
      salir(input);
      await r.flush();
      expect(alEditar).not.toHaveBeenCalled();
    } finally {
      await r.unmount();
    }
  });
});

describe('Siamesa: 7 columnas sin arrastrar las 21 (§2.4)', () => {
  const pfinSiamesa = async (inicial: RciState): Promise<number> => {
    const r = await renderEnJsdom(<Harness inicial={inicial} />);
    try {
      /* El chip de sub-pestaña lleva el número de orden delante del título («2Siamesa»). */
      Array.from(r.container.querySelectorAll('button'))
        .find((b) => b.textContent?.includes('Siamesa'))!
        .click();
      await r.flush();
      const tabla = [...r.container.querySelectorAll('table')].find(
        (t) => t.caption?.textContent === 'Ruta a la siamesa',
      )!;
      const titulos = [...tabla.tHead!.rows[0].cells].map(
        (th) => th.childNodes[0].textContent ?? '',
      );
      expect(titulos).toEqual([
        'Tramo',
        'Q (gpm)',
        'Ø',
        'L (m)',
        'Pf (psi)',
        'Pe (psi)',
        'P fin (psi)',
      ]);
      const filas = [...tabla.tBodies[0].rows];
      /* Hasta Base compartida y de ahí a la Siamesa: el tramo Base→CB del cuarto no entra. */
      expect(filas.at(-1)!.cells[0].textContent).toContain('Siamesa');
      expect(tabla.textContent).not.toContain('CB');
      return numDe(filas.at(-1)!.cells[6].textContent!);
    } finally {
      await r.unmount();
    }
  };

  it('la Leq manual hasta Base se refleja en la siamesa; la del cuarto no', async () => {
    const base = ejemploVerificacion();
    const clave = compute(base, clasificar(base)).edif.gabRows[0].rutaId!;
    const pBase = await pfinSiamesa(ejemploVerificacion());

    const conManual = ejemploVerificacion();
    conManual.ajustesLeqRuta = { [clave]: 10 };
    expect(await pfinSiamesa(conManual)).toBeGreaterThan(pBase);

    const conCuarto = ejemploVerificacion();
    conCuarto.mont.cuarto[0].leqManual = 0;
    expect(await pfinSiamesa(conCuarto)).toBeCloseTo(pBase, 6);
  });
});

describe('Tramo Base → CB del cuarto', () => {
  it('el chip de reguladora refleja el estado del piso: incluida o falta', async () => {
    const pinta = async (vreg: string): Promise<string> => {
      const estado = ejemploVerificacion();
      estado.pisos.rows.forEach((r) => (r.vreg = vreg));
      const tips = clasificar(estado);
      const R = compute(estado, tips);
      const r = await renderEnJsdom(
        <RciGabinetes ctx={{ estado, tips, R, edit: false, editar: () => {} }} />,
      );
      try {
        return tablaRuta(r.container).textContent || '';
      } finally {
        await r.unmount();
      }
    };
    const auto = await pinta('auto');
    expect(auto).not.toContain('Falta reguladora');
    expect(auto).not.toContain('Válvula reguladora');
    expect(await pinta('No')).toContain('Falta reguladora');
  });

  it('con el cuarto vacío la ruta muestra la fila final y «Crear tramo» la persiste', async () => {
    const estado = ejemploVerificacion();
    estado.mont.cuarto = [];
    const r = await renderEnJsdom(<Harness inicial={estado} />);
    try {
      const ultima = () => {
        const filas = [...tablaRuta(r.container).tBodies[0].rows];
        return filas[filas.length - 1];
      };
      expect(ultima().cells[0].textContent).toContain('Base');
      expect(ultima().cells[1].textContent).toContain('CB');
      expect(ultima().textContent).toContain('Sin tramo');
      botonPorTexto(ultima(), 'Crear tramo').click();
      await r.flush();
      const filas = [...tablaRuta(r.container).tBodies[0].rows];
      const cb = filas.filter(
        (f) => f.cells[0].textContent?.includes('Base') && f.cells[1].textContent?.includes('CB'),
      );
      expect(cb).toHaveLength(1);
      expect(cb[0].textContent).not.toContain('Sin tramo');
      /* El tramo creado ya es una fila calculada de 21 celdas. */
      expect(cb[0].cells).toHaveLength(21);
    } finally {
      await r.unmount();
    }
  });

  it('en EDITAR el Ø del tramo es editable y persiste', async () => {
    let cambio: RciState | null = null;
    const r = await renderEnJsdom(
      <Harness
        inicial={ejemploVerificacion()}
        alEditar={(fn) => {
          cambio = fn(ejemploVerificacion());
        }}
      />,
    );
    try {
      const antes = [...tablaRuta(r.container).tBodies[0].rows]
        .at(-1)!
        .querySelector('select[aria-label^="Diámetro del tramo"]');
      expect(antes).toBeNull();
      botonPorTexto(r.container, 'EDITAR').click();
      await r.flush();
      const filas = [...tablaRuta(r.container).tBodies[0].rows];
      const sel = filas
        .at(-1)!
        .querySelector<HTMLSelectElement>('select[aria-label^="Diámetro del tramo"]');
      expect(sel).toBeTruthy();
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(sel, '6"');
      sel!.dispatchEvent(new Event('change', { bubbles: true }));
      await r.flush();
      expect(cambio!.mont.cuarto[0].dn).toBe('6"');
    } finally {
      await r.unmount();
    }
  });

  it('en solo lectura la fila se ve pero el botón no crea nada', async () => {
    const estado = ejemploVerificacion();
    estado.mont.cuarto = [];
    const r = await renderEnJsdom(<Harness inicial={estado} puedeEditar={false} />);
    try {
      const filas = [...tablaRuta(r.container).tBodies[0].rows];
      const ultima = filas[filas.length - 1];
      expect(ultima.textContent).toContain('Sin tramo');
      expect(botonPorTexto(ultima, 'Crear tramo').disabled).toBe(true);
    } finally {
      await r.unmount();
    }
  });

  it('la fila creada nace con 3 tee de giro, 2 compuertas y 1 retención', async () => {
    const estado = ejemploVerificacion();
    estado.mont.cuarto = [];
    const r = await renderEnJsdom(<Harness inicial={estado} />);
    try {
      const filas = [...tablaRuta(r.container).tBodies[0].rows];
      botonPorTexto(filas[filas.length - 1], 'Crear tramo').click();
      await r.flush();
      const cb = [...tablaRuta(r.container).tBodies[0].rows].at(-1)!;
      expect(cb.textContent).toContain('3 tee');
      expect(cb.textContent).toContain('2 comp');
      expect(cb.textContent).toContain('1 ret');
    } finally {
      await r.unmount();
    }
  });

  it('en EDITAR, la celda de accesorios abre el modal y guarda los conteos en el cuarto', async () => {
    const r = await renderEnJsdom(<Harness inicial={ejemploVerificacion()} />);
    try {
      botonPorTexto(r.container, 'EDITAR').click();
      await r.flush();
      const antes = [...tablaRuta(r.container).tBodies[0].rows].at(-1)!.textContent;
      const abrir = [
        ...tablaRuta(r.container).querySelectorAll<HTMLButtonElement>(
          'button[aria-label^="Accesorios del tramo"]',
        ),
      ].at(-1)!;
      abrir.click();
      await r.flush();
      const inputTee = document.querySelector<HTMLInputElement>(
        'input[aria-label^="Cantidad de Tee"]',
      );
      expect(inputTee).toBeTruthy();
      escribir(inputTee!, '4');
      botonPorTexto(document.body, 'Guardar').click();
      await r.flush();
      const despues = [...tablaRuta(r.container).tBodies[0].rows].at(-1)!.textContent;
      expect(despues).toContain('4 tee');
      /* La Leq efectiva cambia al cambiar los accesorios (no es solo un texto de resumen). */
      expect(despues).not.toBe(antes);
    } finally {
      await r.unmount();
    }
  });
});

describe('Completar salidas por clase (proyectos viejos)', () => {
  it('aplica la propuesta solo a los pisos sin decidir y no toca «Ninguna» manual', async () => {
    const estado = ejemploVerificacion();
    estado.pisos.rows[0].salida = '';
    estado.pisos.rows[1].salida = 'Ninguna';
    estado.pisos.rows[2].salida = '';
    const r = await renderEnJsdom(<Harness inicial={estado} />);
    try {
      const boton = Array.from(r.container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Completar salidas por clase'),
      )!;
      expect(boton).toBeTruthy();
      expect(boton.textContent).toContain('(2 sin decidir)');
      boton.click();
      await r.flush();
      /* Aparece la ruta con P3 y P1 (propuesta Clase III); P2 sigue sin salida. */
      const filas = [...tablaRuta(r.container).tBodies[0].rows];
      expect(filas.map((f) => f.cells[0].textContent)).toEqual(['Gab P3', 'Gab P1', 'Base']);
      expect(tablaRuta(r.container).textContent).not.toContain('Gab P2');
    } finally {
      await r.unmount();
    }
  });
});
