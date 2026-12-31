// @vitest-environment jsdom
/** Regresión del «Nivel tipo»: el input muestra el dato DIGITADO (pisoTipo), no la `planta`
 *  que el motor rellena sola. El cambio se confirma al salir del input (blur), no por tecla,
 *  para no crear/renombrar tipos intermedios mientras se escribe. */
import { expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { TablaPisos } from './RCIFloorsTable.tsx';
import type { RciCtx } from './RCIUI.tsx';
import { clasificar } from '../../lib/rci/index.ts';
import { ejemploVerificacion } from '../../lib/rci/example.ts';
import { filasTipologias } from '../../utils/rci/RCIRowsModel.ts';
import { asignarTipo } from '../../utils/rci/rciTypes.ts';

/** React 19 escucha `input` para onChange y `focusout` para onBlur. */
const escribir = (input: HTMLInputElement, valor: string): void => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, valor);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
/** Sale del input (focusout): dispara el onBlur que confirma el tipo digitado. */
const salir = (input: HTMLInputElement): void => {
  input.dispatchEvent(new Event('focusout', { bubbles: true }));
};

/** Monta TablaPisos con el tipo 'A' (rep P3, 2 pisos) ya sembrado en `tipos`. */
function montarTabla(
  ctx: RciCtx,
  filas: ReturnType<typeof filasTipologias>,
  asignar: (i: number, v: string) => void,
  renombrar: (viejo: string, nuevo: string) => string | null,
  setPisoSpy?: (i: number, k: string) => (v: string) => void,
) {
  return renderEnJsdom(
    <TablaPisos
      ctx={ctx}
      filas={filas}
      nota="2 piso(s)"
      tipos={[{ tipo: 'A', rep: 'P3', count: 2 }]}
      asignar={asignar}
      renombrar={renombrar}
      globalEstado={ctx.estado}
      setPiso={(setPisoSpy ?? (() => () => {})) as never}
    />,
  );
}

/** Stub mínimo: la tabla solo lee clas.zonasAlmacenamiento y el estado para saber quién es ★. */
function ctxStub(ctxEstado: ReturnType<typeof ejemploVerificacion>): RciCtx {
  return {
    estado: ctxEstado,
    R: null,
    tips: null,
    edit: false,
    editar: () => {},
  } as unknown as RciCtx;
}

it('almacenamiento inicia vacío y un piso vinculado puede abrir sus propias zonas', async () => {
  const base = ejemploVerificacion();
  base.pisos.rows.forEach((p, i) => {
    p.planId = `plano-${i}`;
  });
  base.pisos.rows[0].pisoTipo = 'A';
  base.pisos.rows[0].almacen = 'Sí';
  base.pisos.rows[2].almacen = '';
  base.clas.zonasAlmacenamiento = [{ id: 'base', piso: 'plano-0', nombre: 'Archivo' }];
  const st = asignarTipo(base, 1, 'A');
  const r = await montarTabla(
    ctxStub(st),
    filasTipologias(st, clasificar(st)),
    vi.fn(),
    () => null,
  );
  try {
    const buscarBoton = (raiz: ParentNode, texto: string) =>
      Array.from(raiz.querySelectorAll('button')).find((b) => b.textContent?.trim() === texto);
    buscarBoton(r.container, 'EDITAR')!.click();
    await r.flush();
    const select = r.container.querySelector<HTMLSelectElement>(
      `[aria-label="Almacenamiento de ${st.pisos.rows[2].nombre}"]`,
    )!;
    expect(select.value).toBe('');
    expect(select.selectedOptions[0].textContent).toBe('');
    expect(
      Array.from(select.options)
        .filter((o) => !o.disabled)
        .map((o) => o.value),
    ).toEqual(['No', 'Sí']);

    const celda = r.container.querySelector('[data-campo="piso:1:zonas"]')!;
    buscarBoton(celda, '1 zona')!.click();
    await r.flush();
    const modal = document.querySelector('[aria-label="Zonas de almacenamiento"]')!;
    expect(modal.textContent).toContain('Archivo');
    expect(buscarBoton(modal, 'Agregar zona')?.disabled).toBe(false);
  } finally {
    await r.unmount();
  }
});

it('Nivel tipo: nace vacío, se escribe en MAYÚSCULA y se confirma al salir', async () => {
  const st = ejemploVerificacion();
  const filas = filasTipologias(st, clasificar(st))
    .slice(0, 2)
    .map((f, i) => ({ ...f, planta: `P${i + 1}`, pisoTipo: i === 0 ? 'A' : '' }));
  const asignar = vi.fn();
  const ctx = ctxStub(st);
  const r = await montarTabla(ctx, filas, asignar, () => null);

  const usoAntes = r.container.querySelector('input.ds-px-84') as HTMLInputElement | null;
  expect(usoAntes?.readOnly).toBe(true);
  const editar = Array.from(r.container.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === 'EDITAR',
  );
  expect(editar).toBeTruthy();
  editar!.click();
  await r.flush();

  const inputs = Array.from(r.container.querySelectorAll('input')).filter((el) =>
    el.getAttribute('aria-label')?.startsWith('Nivel tipo'),
  ) as HTMLInputElement[];
  expect(inputs).toHaveLength(2);
  expect(inputs[0].readOnly).toBe(false);
  expect(inputs[0].value).toBe('A');
  expect(inputs[1].value).toBe('');
  expect(r.container.textContent).toContain('Nivel tipo pendiente');

  escribir(inputs[1], 'b');
  expect(inputs[1].value).toBe('B'); // borrador ya en mayúscula
  expect(asignar).not.toHaveBeenCalled(); // aún NO se aplica
  salir(inputs[1]);
  expect(asignar).toHaveBeenCalledWith(1, 'B');
  await r.unmount();
});

it('Escape cancela el borrador: onBlur NO confirma el valor escrito', async () => {
  const st = ejemploVerificacion();
  const filas = filasTipologias(st, clasificar(st)).slice(0, 2);
  const asignar = vi.fn();
  const r = await montarTabla(ctxStub(st), filas, asignar, () => null);
  const editar = Array.from(r.container.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === 'EDITAR',
  );
  editar!.click();
  await r.flush();
  const input = Array.from(r.container.querySelectorAll('input')).find(
    (el) => el.getAttribute('aria-label') === `Nivel tipo de ${st.pisos.rows[0].nombre}`,
  ) as HTMLInputElement;
  escribir(input, 'ZZZ');
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  salir(input);
  expect(asignar).not.toHaveBeenCalled();
  expect(input.value).toBe('');
  await r.unmount();
});

it('Asignación lista el nivel tipo y el piso base sin estrella ni ids del motor', async () => {
  const st = ejemploVerificacion();
  const filas = filasTipologias(st, clasificar(st)).slice(0, 2);
  const r = await montarTabla(
    ctxStub(st),
    filas,
    () => {},
    () => null,
  );
  const sel = Array.from(r.container.querySelectorAll('select')).find((s) =>
    s.getAttribute('aria-label')?.startsWith('Asignación'),
  ) as HTMLSelectElement | undefined;
  expect(sel).toBeTruthy();
  const opciones = Array.from(sel!.options).map((o) => o.textContent);
  expect(opciones[0]).toBe('Auto');
  expect(opciones).toContain('A · P3');
  expect(opciones.join(' ')).not.toContain('★');
  await r.unmount();
});

it('Editar el nombre en el ★ Propaga el renombre a todo el tipo', async () => {
  const st = ejemploVerificacion();
  st.pisos.rows[0].pisoTipo = 'A';
  st.pisos.tipoRep = { A: st.pisos.rows[0].nombre };
  const filas = filasTipologias(st, clasificar(st)).slice(0, 2);
  const renombrar = vi.fn(() => null);
  const r = await montarTabla(ctxStub(st), filas, () => {}, renombrar);
  const editar = Array.from(r.container.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === 'EDITAR',
  );
  editar!.click();
  await r.flush();
  const input = Array.from(r.container.querySelectorAll('input')).find(
    (el) => el.getAttribute('aria-label') === `Nivel tipo de ${st.pisos.rows[0].nombre}`,
  ) as HTMLInputElement;
  escribir(input, 'oficinas');
  salir(input);
  expect(renombrar).toHaveBeenCalledWith('A', 'OFICINAS');
  await r.unmount();
});

it('ficha huérfana: aviso con el conteo y reasignación explícita', async () => {
  const st = ejemploVerificacion();
  st.pisos.rows.forEach((p, i) => {
    p.planId = `plano-${i}`;
  });
  st.clas.zonasAlmacenamiento = [
    { id: 'ok', piso: 'plano-0', nombre: 'Archivo' },
    { id: 'h1', piso: 'plano-borrado', nombre: 'Vieja' },
    { id: 'h2', piso: '', nombre: 'Sin piso' },
  ];
  const r = await montarTabla(
    ctxStub(st),
    filasTipologias(st, clasificar(st)),
    vi.fn(),
    () => null,
  );
  try {
    const aviso = r.container.querySelector('[data-campo="zonas-reasignar"]');
    expect(aviso?.textContent).toContain('2 ficha(s)');
    const boton = Array.from(r.container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reasignar zonas',
    );
    boton!.click();
    await r.flush();
    const modal = document.querySelector('[aria-label="Zonas de almacenamiento"]');
    expect(modal?.textContent).toContain('Por reasignar');
    expect(modal?.textContent).toContain('Vieja');
    expect(modal?.textContent).toContain('Sin piso');
  } finally {
    await r.unmount();
  }
});

it('la columna «H techo (m)» vuelve entre Sistema y Techo y edita piso.htecho (ped. 2026-12-03)', async () => {
  const st = ejemploVerificacion();
  st.pisos.rows[0].htecho = 5.3;
  const r = await montarTabla(
    ctxStub(st),
    filasTipologias(st, clasificar(st)),
    vi.fn(),
    () => null,
  );
  try {
    const etiquetas = Array.from(r.container.querySelectorAll('thead tr:nth-child(2) th')).map(
      (th) => th.textContent || '',
    );
    const iSistema = etiquetas.findIndex((t) => t.startsWith('Sistema'));
    expect(etiquetas[iSistema + 1]).toContain('H techo (m)');
    expect(etiquetas[iSistema + 2]).toContain('Techo');
    /* Cabecera de 2 niveles: «Clasificación NFPA 13» cubre 6 columnas otra vez. */
    const grupos = Array.from(r.container.querySelectorAll('thead tr:first-child th')).map(
      (th) => [th.textContent, Number(th.getAttribute('colSpan'))] as const,
    );
    expect(grupos.find(([t]) => t === 'Clasificación NFPA 13')?.[1]).toBe(6);
    const celda = r.container.querySelector('[data-campo="piso:0:htecho"]');
    expect(celda).not.toBeNull();
    expect(celda!.querySelector('input')?.getAttribute('aria-label')).toBe(
      'Altura de techo del piso',
    );
    expect(
      r.container.querySelector<HTMLInputElement>('[data-campo="piso:0:htecho"] input')?.value,
    ).toBe('5,30');
  } finally {
    await r.unmount();
  }
});

it('tooltips de columna: InfoPopover compartido (sin title nativo blanco en los th)', async () => {
  const st = ejemploVerificacion();
  const r = await montarTabla(
    ctxStub(st),
    filasTipologias(st, clasificar(st)),
    vi.fn(),
    () => null,
  );
  try {
    const ths = Array.from(r.container.querySelectorAll('thead tr:nth-child(2) th'));
    /* Ningún th conserva el title nativo (fondo blanco del navegador). */
    expect(ths.every((th) => !th.hasAttribute('title'))).toBe(true);
    /* Cada rótulo con ayuda es un disparador .tip-label del InfoPopover compartido; la
     * segunda línea «Ver ayuda» va SOLO en las columnas con panel (Techo, Pend., Ocultos,
     * Salidas) — el resto muestra su tooltip al pasar el ratón. */
    const disparadores = Array.from(r.container.querySelectorAll('thead button.tip-label'));
    expect(disparadores.length).toBeGreaterThanOrEqual(15);
    expect(disparadores.filter((b) => (b.textContent || '').includes('Ver ayuda'))).toHaveLength(4);
    expect(
      disparadores.some(
        (b) =>
          (b.textContent || '').startsWith('QR') && !(b.textContent || '').includes('Ver ayuda'),
      ),
    ).toBe(true);
    expect(r.container.textContent).toContain('Nivel de Piso Terminado. Necesario para el perfil');
  } finally {
    await r.unmount();
  }
});

/* «Listo» con puerta (ped. usuario): con un campo obligatorio vacío (excepto Zonas) no se
 * sale de la edición y sale el aviso con el detalle; completo sí sale. */
it('LISTO bloqueado si falta un obligatorio (H techo); completo sale', async () => {
  const st = ejemploVerificacion();
  const completo = {
    uso: 'Oficinas',
    almacen: 'No',
    riesgo: 'Riesgo leve',
    sistema: 'Húmedo',
    htecho: '5.3',
    constr: 'No combustible / no obstruida',
    techoIncl: 'No',
    ocultoComb: 'No',
    qr: 'Sí',
    K: '5.6',
    Pmin: '7',
    S: '3',
    L: '3',
    salida: 'Ninguna',
    vreg: 'Auto',
    vrp: 'Auto',
  };
  const boton = (raiz: ParentNode, texto: string) =>
    Array.from(raiz.querySelectorAll('button')).find((b) => b.textContent?.trim() === texto);

  const filasIncompletas = filasTipologias(st, clasificar(st)).map((f) => ({
    ...f,
    ...completo,
    pisoTipo: '',
    htecho: '',
  }));
  const r1 = await montarTabla(ctxStub(st), filasIncompletas, vi.fn(), () => null);
  try {
    boton(r1.container, 'EDITAR')!.click();
    await r1.flush();
    boton(r1.container, 'LISTO')!.click();
    await r1.flush();
    /* Sigue en edición y el aviso nombra el faltante. */
    expect(boton(r1.container, 'LISTO')).toBeTruthy();
    expect(r1.container.textContent).toContain('No se puede guardar');
    expect(r1.container.textContent).toContain('H techo (m)');
  } finally {
    await r1.unmount();
  }

  const filasCompletas = filasTipologias(st, clasificar(st)).map((f) => ({
    ...f,
    ...completo,
    pisoTipo: '',
  }));
  const r2 = await montarTabla(ctxStub(st), filasCompletas, vi.fn(), () => null);
  try {
    boton(r2.container, 'EDITAR')!.click();
    await r2.flush();
    boton(r2.container, 'LISTO')!.click();
    await r2.flush();
    expect(boton(r2.container, 'EDITAR')).toBeTruthy();
  } finally {
    await r2.unmount();
  }
});

/* Foco en numérico (ped. usuario: «no se pueden editar ni poner decimales ni coma»):
 * `celdaEditable` pisaba el onFocus del campo y el valor formateado (5,60) nunca pasaba
 * a crudo — al teclear, el formato se imponía tecla a tecla. Ahora compone handlers:
 * enfocado se muestra el crudo guardado y se puede teclear coma/decimales. */
it('foco en K muestra el crudo y acepta coma decimal al teclear', async () => {
  const st = ejemploVerificacion();
  const filas = filasTipologias(st, clasificar(st)).map((f) => ({ ...f, K: '5.6' }));
  const escritos: string[] = [];
  const setPisoSpy = (_i: number, k: string) => (v: string) => {
    if (k === 'K') escritos.push(v);
  };
  const r = await montarTabla(ctxStub(st), filas, vi.fn(), () => null, setPisoSpy);
  try {
    Array.from(r.container.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'EDITAR')!
      .click();
    await r.flush();
    const input = Array.from(r.container.querySelectorAll<HTMLInputElement>('tbody input')).find(
      (el) => el.value === '5,60',
    )!;
    expect(input, 'K se muestra con coma a 2 decimales sin foco').toBeTruthy();
    input.focus();
    await r.flush();
    expect(input.value).toBe('5.6');
    escribir(input, '5,8');
    await r.flush();
    /* El tecleo con coma llega a setPiso tal cual (num() lo parsea al calcular). */
    expect(escritos).toContain('5,8');
    salir(input);
    await r.flush();
    expect(input.value).toBe('5,60');
  } finally {
    await r.unmount();
  }
});

/* H-01/H-03: interpretación COMPLETA con num() en S (rango leve: 1,8–4,6). */
const botonEditar = (raiz: ParentNode): HTMLButtonElement =>
  Array.from(raiz.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === 'EDITAR',
  ) as HTMLButtonElement;
const celdaS = (raiz: ParentNode): HTMLInputElement =>
  raiz.querySelectorAll<HTMLInputElement>('tbody input.ds-px-40')[0];

it('H-01: «3abc»/«3,2,1»/«3.5,2» no persisten en S; «3,50» sí y el blur normaliza lo editado', async () => {
  const st = ejemploVerificacion();
  const filas = filasTipologias(st, clasificar(st))
    .slice(0, 1)
    .map((f) => ({ ...f, S: '3.456' }));
  const escritos: string[] = [];
  const setPisoSpy = (_i: number, k: string) => (v: string) => {
    if (k === 'S') escritos.push(v);
  };
  const r = await montarTabla(ctxStub(st), filas, vi.fn(), () => null, setPisoSpy);
  try {
    botonEditar(r.container).click();
    await r.flush();
    const input = celdaS(r.container);
    input.focus();
    await r.flush();
    for (const invalido of ['3abc', '3,2,1', '3.5,2']) {
      escribir(input, invalido);
      await r.flush();
      expect(escritos, `"${invalido}" no debe persistir`).toEqual([]);
      expect(input.value).toBe(invalido); // borrador visible, sin guardar
      expect(r.container.textContent).toContain('Fuera de rango');
    }
    escribir(input, '3,50');
    await r.flush();
    expect(escritos).toEqual(['3,50']);
    escribir(input, '3,5');
    await r.flush();
    salir(input);
    await r.flush();
    expect(escritos).toEqual(['3,50', '3,5', '3,50']); // blur normaliza lo tecleado
  } finally {
    await r.unmount();
  }
});

it('H-03: clic+blur sin teclear no modifica el «3.456» guardado (solo lectura ni en edición)', async () => {
  const st = ejemploVerificacion();
  const filas = filasTipologias(st, clasificar(st))
    .slice(0, 1)
    .map((f) => ({ ...f, S: '3.456' }));
  const escritos: string[] = [];
  const setPisoSpy = (_i: number, k: string) => (v: string) => {
    if (k === 'S') escritos.push(v);
  };
  const r = await montarTabla(ctxStub(st), filas, vi.fn(), () => null, setPisoSpy);
  try {
    const input = celdaS(r.container);
    input.focus();
    salir(input);
    await r.flush();
    expect(escritos).toEqual([]); // jamás «3,46»: precisión guardada intacta
    botonEditar(r.container).click();
    await r.flush();
    const inputEd = celdaS(r.container);
    inputEd.focus();
    await r.flush();
    salir(inputEd);
    await r.flush();
    expect(escritos).toEqual([]); // clic+blur sin teclear, tampoco en edición
  } finally {
    await r.unmount();
  }
});

it('H-01: K inválido queda como borrador sin persistir; válido persiste y el blur normaliza', async () => {
  const st = ejemploVerificacion();
  const filas = filasTipologias(st, clasificar(st))
    .slice(0, 1)
    .map((f) => ({ ...f, K: '5.6' }));
  const escritos: string[] = [];
  const setPisoSpy = (_i: number, k: string) => (v: string) => {
    if (k === 'K') escritos.push(v);
  };
  const r = await montarTabla(ctxStub(st), filas, vi.fn(), () => null, setPisoSpy);
  try {
    botonEditar(r.container).click();
    await r.flush();
    const input = Array.from(r.container.querySelectorAll<HTMLInputElement>('tbody input')).find(
      (el) => el.value === '5,60',
    )!;
    input.focus();
    await r.flush();
    escribir(input, '5abc');
    await r.flush();
    expect(escritos).toEqual([]);
    expect(input.value).toBe('5abc'); // borrador visible
    escribir(input, '5,8');
    await r.flush();
    salir(input);
    await r.flush();
    expect(escritos).toEqual(['5,8', '5,80']); // tecleo válido + blur normaliza lo editado
  } finally {
    await r.unmount();
  }
});

it('muestra aviso de Copiar elementos al asignar tipología existente por Asignación o Nivel tipo', async () => {
  const st = ejemploVerificacion();
  st.pisos.rows[0].pisoTipo = 'A';
  st.pisos.rows[1].pisoTipo = '';
  st.pisos.rows[2].pisoTipo = 'B';
  st.pisos.tipoRep = { A: st.pisos.rows[0].nombre, B: st.pisos.rows[2].nombre };
  const nombreBaseA = st.pisos.rows[0].nombre;
  const nombrePiso2 = st.pisos.rows[1].nombre;
  const nombreBaseB = st.pisos.rows[2].nombre;
  const asignar = vi.fn();
  const tipos = [
    { tipo: 'A', rep: nombreBaseA, count: 1 },
    { tipo: 'B', rep: nombreBaseB, count: 1 },
  ];
  const r = await renderEnJsdom(
    <TablaPisos
      ctx={ctxStub(st)}
      filas={filasTipologias(st, clasificar(st))}
      nota="3 piso(s)"
      tipos={tipos}
      asignar={asignar}
      renombrar={() => null}
      globalEstado={st}
      setPiso={(() => () => {}) as never}
    />,
  );
  try {
    botonEditar(r.container).click();
    await r.flush();
    const sel = r.container.querySelector<HTMLSelectElement>(
      `[aria-label="Asignación de ${nombrePiso2}"]`,
    )!;
    sel.value = 'A';
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    await r.flush();
    expect(asignar).toHaveBeenCalledWith(1, 'A');
    const modal = r.container.querySelector<HTMLDialogElement>(
      'dialog[aria-label="Copiar elementos del piso base"]',
    );
    expect(modal?.open).toBe(true);
    expect(modal?.textContent).toContain(nombrePiso2);
    expect(modal?.textContent).toContain(nombreBaseA);
    expect(modal?.textContent).toContain('ramales');
    expect(modal?.textContent).toContain('montantes');
    expect(modal?.textContent).toContain('accesorios');
    expect(modal?.textContent).toContain('Copiar elementos');

    const entendido = Array.from(modal!.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Entendido',
    );
    entendido!.click();
    await r.flush();
    expect(
      r.container.querySelector('dialog[aria-label="Copiar elementos del piso base"]'),
    ).toBeNull();

    // Asignar por Nivel tipo también abre el aviso cuando la tipología ya existe
    const input = r.container.querySelector<HTMLInputElement>(
      `[aria-label="Nivel tipo de ${nombrePiso2}"]`,
    )!;
    escribir(input, 'b');
    salir(input);
    await r.flush();
    expect(asignar).toHaveBeenCalledWith(1, 'B');
    const modalB = r.container.querySelector<HTMLDialogElement>(
      'dialog[aria-label="Copiar elementos del piso base"]',
    );
    expect(modalB?.open).toBe(true);
    expect(modalB?.textContent).toContain(nombreBaseB);
    expect(modalB?.textContent).toContain('B');
  } finally {
    await r.unmount();
  }
});

it('vuelve a mostrar el aviso al cambiar de una tipología a otra y no lo muestra en Auto ni en el base', async () => {
  const st = ejemploVerificacion();
  st.pisos.rows[0].pisoTipo = 'A';
  st.pisos.rows[1].pisoTipo = 'A';
  st.pisos.rows[2].pisoTipo = 'B';
  st.pisos.tipoRep = { A: st.pisos.rows[0].nombre, B: st.pisos.rows[2].nombre };
  const nombreBaseA = st.pisos.rows[0].nombre;
  const nombrePiso2 = st.pisos.rows[1].nombre;
  const nombreBaseB = st.pisos.rows[2].nombre;
  const asignar = vi.fn();
  const tipos = [
    { tipo: 'A', rep: nombreBaseA, count: 2 },
    { tipo: 'B', rep: nombreBaseB, count: 1 },
  ];
  const r = await renderEnJsdom(
    <TablaPisos
      ctx={ctxStub(st)}
      filas={filasTipologias(st, clasificar(st))}
      nota="3 piso(s)"
      tipos={tipos}
      asignar={asignar}
      renombrar={() => null}
      globalEstado={st}
      setPiso={(() => () => {}) as never}
    />,
  );
  try {
    botonEditar(r.container).click();
    await r.flush();
    const sel2 = r.container.querySelector<HTMLSelectElement>(
      `[aria-label="Asignación de ${nombrePiso2}"]`,
    )!;
    // Quitar tipología (Auto) → sin aviso
    sel2.value = 'auto';
    sel2.dispatchEvent(new Event('change', { bubbles: true }));
    await r.flush();
    expect(
      r.container.querySelector('dialog[aria-label="Copiar elementos del piso base"]'),
    ).toBeNull();

    // Cambiar de A a B → muestra aviso para B y su base
    sel2.value = 'B';
    sel2.dispatchEvent(new Event('change', { bubbles: true }));
    await r.flush();
    const modal = r.container.querySelector<HTMLDialogElement>(
      'dialog[aria-label="Copiar elementos del piso base"]',
    );
    expect(modal?.open).toBe(true);
    expect(modal?.textContent).toContain(nombreBaseB);
    Array.from(modal!.querySelectorAll('button'))
      .find((b) => b.textContent?.trim() === 'Entendido')!
      .click();
    await r.flush();

    // Reasignar una tipología NUEVA en un piso distinto → se convierte en base, sin aviso
    const input2 = r.container.querySelector<HTMLInputElement>(
      `[aria-label="Nivel tipo de ${nombrePiso2}"]`,
    )!;
    escribir(input2, 'c');
    salir(input2);
    await r.flush();
    expect(
      r.container.querySelector('dialog[aria-label="Copiar elementos del piso base"]'),
    ).toBeNull();

    // Reasignar el piso base de A hacia B (existente, otra base) vía Asignación → sí avisa
    const sel0 = r.container.querySelector<HTMLSelectElement>(
      `[aria-label="Asignación de ${nombreBaseA}"]`,
    )!;
    sel0.value = 'B';
    sel0.dispatchEvent(new Event('change', { bubbles: true }));
    await r.flush();
    const modal0 = r.container.querySelector<HTMLDialogElement>(
      'dialog[aria-label="Copiar elementos del piso base"]',
    );
    expect(modal0?.open).toBe(true);
    expect(modal0?.textContent).toContain(nombreBaseA);
    expect(modal0?.textContent).toContain(nombreBaseB);
  } finally {
    await r.unmount();
  }
});
