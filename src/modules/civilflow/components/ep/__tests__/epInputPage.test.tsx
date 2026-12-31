// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import ProjectNav from '../../PressureEquipmentDesign.tsx';
import EPVerificationPage from '../EPVerificationPage';
import EPInputPage from '../EPInputPage.tsx';
import EPInputToolbar from '../EPInputToolbar.tsx';
import { EP_DEFAULTS, type EPData } from '../EPShared';
import { EP_UNIDADES, type EpUn } from '../epUnidades.ts';
import { ProjectProvider } from '../../../context/ProjectContext.tsx';

vi.mock('../../../services/epService.ts', () => ({
  loadEpDatos: vi.fn(async () => null),
  saveEpDatos: vi.fn(async () => {}),
  EP_EXTRA_KEYS: [],
}));
vi.mock('../../../services/storageService.ts', () => ({
  getActiveProyectoId: () => null,
  loadFromStorage: (k: string, d: unknown) => {
    const s = localStorage.getItem('civilflow_' + k);
    return s == null ? d : JSON.parse(s);
  },
  saveToStorage: (k: string, v: unknown) =>
    localStorage.setItem('civilflow_' + k, JSON.stringify(v)),
}));
vi.mock('../../../../../utils/saveToCloud.ts', () => ({ guardaConReintento: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
});

/** Monta la página de entrada del ep (Equipo de Presión) capturando las escrituras. */
async function montar(ep: EPData) {
  const escrituras: Array<[string, string]> = [];
  const updEP = (field: keyof EPData, val: EPData[keyof EPData]): void => {
    escrituras.push([field, String(val)]);
  };
  const r = await renderEnJsdom(
    <EPInputPage
      ep={ep}
      updEP={updEP}
      unidad="mca"
      onVerGuia={() => {}}
      onImportar={() => {}}
      onCisterna={() => {}}
    />,
  );
  return { ...r, escrituras };
}

describe('EPInputPage (las 3 tablas V24)', () => {
  it('en modo red muestra las 3 tablas de V24 con la succión Pred', async () => {
    const r = await montar({ ...EP_DEFAULTS });
    try {
      const texto = r.container.textContent ?? '';
      for (const titulo of [
        '1. Caudal y pérdidas',
        '2. Presiones y cotas',
        '3. Equipo sugerido. variador de frecuencia',
        'Presión en la succión',
        'Pérdidas de carga en el cuarto de bombas',
        'Bombas en trabajo',
        'Arranques por hora máximos',
      ]) {
        expect(texto).toContain(titulo);
      }
    } finally {
      await r.unmount();
    }
  });

  it('cambiar el material del cuarto carga sus velocidades sugeridas (setMat de V24)', async () => {
    const r = await montar({ ...EP_DEFAULTS });
    try {
      const sel = r.container.querySelector<HTMLSelectElement>(
        'select[aria-label="Material de la tubería del cuarto"]',
      )!;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!;
      await act(async () => {
        setter.call(sel, 'ac40');
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
      expect(r.escrituras).toContainEqual(['mat', 'ac40']);
      expect(r.escrituras).toContainEqual(['vsuc', '1.20']);
      expect(r.escrituras).toContainEqual(['vimp', '2.50']);
    } finally {
      await r.unmount();
    }
  });

  it('la tabla 3/4 tiene exactamente las 12 filas de V24 más Serie comercial del motor', async () => {
    const r = await montar({ ...EP_DEFAULTS });
    try {
      const card = [...r.container.querySelectorAll('.card')].find((c) =>
        c.querySelector('.card-t')?.textContent?.includes('Equipo sugerido'),
      )!;
      const filas = [...card.querySelectorAll('tbody th.ep-campo-label')].map((th) =>
        (th.querySelector('.tip-label')?.textContent ?? th.textContent ?? '').trim(),
      );
      expect(filas).toEqual([
        'Bombas en trabajo',
        'Bombas en reserva',
        'Margen sobre la presión mínima',
        'Banda de control del variador',
        'Caudal mínimo de parada',
        'Arranques por hora máximos',
        'Eficiencia de la bomba',
        'Eficiencia del motor y del variador',
        'Serie comercial del motor',
        'Factor de seguridad',
        'Velocidad de succión',
        'Velocidad de impulsión',
        'Tubería del cuarto',
      ]);
    } finally {
      await r.unmount();
    }
  });

  it('EDITAR activa/desactiva las celdas editables (ON/OFF como RCI)', async () => {
    const r = await montar({ ...EP_DEFAULTS });
    try {
      const qac = () =>
        r.container.querySelector<HTMLInputElement>(
          'input[aria-label="Caudal de diseño de agua fría"]',
        )!;
      expect(qac().disabled).toBe(true);
      expect(qac().className).toContain('ds-si-off');
      const editar = [...r.container.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'EDITAR',
      )!;
      await act(async () => editar.click());
      expect(qac().disabled).toBe(false);
      expect(qac().className).not.toContain('ds-si-off');
    } finally {
      await r.unmount();
    }
  });

  it('en modo cisterna oculta la succión Pred (muestra z_cis) y usa los datos de cisterna', async () => {
    const r = await montar({ ...EP_DEFAULTS, modo: 'cisterna', qac: '12.8', hfotros: '8' });
    try {
      const texto = r.container.textContent ?? '';
      expect(texto).not.toContain('Presión en la succión');
      expect(texto).toContain('3. Cisterna');
      expect(texto).not.toContain('Equipo sugerido');
      expect(texto).toContain('Usos y geometría ▸');
      expect(texto).not.toContain('Usos y geometría ▸ (');
      expect(texto).toContain('Volumen construido');
      expect(texto).toContain('39.8');
      const perdida = r.container.querySelector<HTMLInputElement>(
        '[aria-label="Pérdidas de carga en el cuarto de bombas"]',
      );
      expect(perdida?.value.replace(',', '.')).toBe('1.35');
      expect(texto).toContain('Nivel mínimo de la cisterna');
    } finally {
      await r.unmount();
    }
  });
});

describe('EPInputToolbar', () => {
  const barra = (
    isRed: boolean,
    on: { upd: (f: string, v: string) => void; un: (u: EpUn) => void },
  ) =>
    renderEnJsdom(
      <EPInputToolbar
        isRed={isRed}
        updEP={(f, v) => on.upd(String(f), String(v))}
        unidad="mca"
        setUnidad={on.un}
        onGuia={() => {}}
        onAparatos={() => {}}
        onSimbologia={() => {}}
      />,
    );

  it('cambia el modo y la unidad activa', async () => {
    const escrituras: Array<[string, string]> = [];
    const unidades: EpUn[] = [];
    const r = await barra(true, {
      upd: (f, v) => escrituras.push([f, v]),
      un: (u) => unidades.push(u),
    });
    try {
      await act(async () =>
        r.container.querySelector<HTMLButtonElement>('[data-modo="cisterna"]')!.click(),
      );
      expect(escrituras).toContainEqual(['modo', 'cisterna']);
      await act(async () =>
        r.container.querySelectorAll<HTMLButtonElement>('.ep-un-seg button')[1]!.click(),
      );
      expect(unidades).toEqual([EP_UNIDADES[1]]);
    } finally {
      await r.unmount();
    }
  });

  it('ya no muestra el botón Cisterna (se abre desde la tabla 3 y su modal)', async () => {
    const r = await barra(false, { upd: () => {}, un: () => {} });
    try {
      const txt = [...r.container.querySelectorAll('button')].map((b) => b.textContent?.trim());
      expect(txt).not.toContain('Cisterna');
    } finally {
      await r.unmount();
    }
  });
});

it('el botón Simbología abre el glosario con los términos nuevos del proyecto', async () => {
  const r = await renderEnJsdom(
    <ProjectProvider>
      <ProjectNav />
    </ProjectProvider>,
  );
  try {
    const btn = [...r.container.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Simbología',
    )!;
    await act(async () => btn.click());
    const texto = r.container.textContent ?? '';
    for (const termino of [
      'Simbología del módulo EPC',
      'NPSHr',
      'Margen NPSH',
      'Serie motor',
      'P_eje',
      'Vu',
    ])
      expect(texto).toContain(termino);
    // Textos limpios: ya no queda la puntuación rara del reemplazo de «·».
    expect(texto).not.toContain('Eficiencia de la bomba. eficiencia');
    expect(texto).not.toContain('Nt. Nr');
  } finally {
    await r.unmount();
  }
});

it('la barra de navegación y el toolbar siguen en las 3 páginas del EPC', async () => {
  const r = await renderEnJsdom(
    <ProjectProvider>
      <ProjectNav />
    </ProjectProvider>,
  );
  try {
    const nav = [...r.container.querySelectorAll('nav button')] as HTMLButtonElement[];
    expect(nav.map((b) => b.textContent)).toEqual([
      'Datos y equipo',
      'Hidráulica y potencia',
      'Control y tanque',
    ]);
    for (const b of nav) {
      await act(async () => b.click());
      expect(r.container.querySelector('.ep-un-seg')).not.toBeNull();
      expect(r.container.querySelector('[data-modo="red"]')).not.toBeNull();
    }
  } finally {
    await r.unmount();
  }
});

it('no muestra el banner de avisos/verificaciones en la pantalla EPC (vive en Informes)', async () => {
  localStorage.setItem('civilflow_ep', JSON.stringify({ ...EP_DEFAULTS, npshr: '30' }));
  const r = await renderEnJsdom(
    <ProjectProvider>
      <ProjectNav />
    </ProjectProvider>,
  );
  try {
    expect(r.container.querySelector('[aria-label="Diagnósticos del cálculo EPC"]')).toBeNull();
    expect(r.container.textContent ?? '').not.toContain('✗ No cumple');
  } finally {
    await r.unmount();
  }
});

it.each([
  ['cisterna', 'params', [4, 5, 6]],
  ['cisterna', 'control', [7, 8]],
  ['red', 'params', [4, 5, 6]],
  ['red', 'control', [7]],
] as const)('distribuye los bloques de %s en %s', async (modo, section, numeros) => {
  const r = await renderEnJsdom(
    <EPVerificationPage
      section={section}
      ep={{ ...EP_DEFAULTS, modo }}
      updEP={() => {}}
      unidad="mca"
    />,
  );
  try {
    const texto = r.container.textContent ?? '';
    expect(
      Array.from(
        texto.matchAll(
          /([4-8])\. (?=Equipo sugerido|Parámetros de diseño|Altura|Bombas y potencia|Control con variador)/g,
        ),
        (m) => Number(m[1]),
      ),
    ).toEqual(numeros);
    if (modo === 'cisterna' && section === 'params')
      expect(texto).toContain(
        '6. Altura. HMT = P objetivo + Hf_otros + (z_bomba − z_cis) + Hf_suc',
      );
  } finally {
    await r.unmount();
  }
});

const epRef = {
  ...EP_DEFAULTS,
  qac: '12.80',
  hfac: '11.90',
  pred: '10.00',
  pmin: '5.62',
  zbomba: '-2.50',
  ztop: '31.70',
  pmax: '50.0',
  poffmax: '63.6',
  zcis: '-4.00',
  hfcis: '0.50',
  usos: '[{"k":0,"c":192,"d":150}]',
};

it('Motor comercial: las mismas opciones del HTML V24 en red y en cisterna', async () => {
  const casos = [
    [
      'red',
      'params',
      ['5 HP', '5.5 HP', '7.5 HP', '10 HP', '12.5 HP', '15 HP', '20 HP', '25 HP', '30 HP', '40 HP'],
    ],
    [
      'cisterna',
      'control',
      ['7.5 HP', '10 HP', '12.5 HP', '15 HP', '20 HP', '25 HP', '30 HP', '40 HP', '50 HP', '60 HP'],
    ],
  ] as const;
  for (const [modo, section, esperado] of casos) {
    const r = await renderEnJsdom(
      <EPVerificationPage
        section={section}
        ep={{ ...epRef, modo }}
        updEP={() => {}}
        unidad="mca"
      />,
    );
    try {
      const sel = r.container.querySelector<HTMLSelectElement>(
        'select[aria-label="Potencia comercial"]',
      )!;
      expect([...sel.options].map((o) => o.textContent)).toEqual(esperado);
      expect(sel.value).toBe('10');
    } finally {
      await r.unmount();
    }
  }
});

it('Motor comercial en serie IEC: opciones en kW de la serie normalizada', async () => {
  const r = await renderEnJsdom(
    <EPVerificationPage
      section="params"
      ep={{ ...epRef, seriePot: 'iec' }}
      updEP={() => {}}
      unidad="mca"
    />,
  );
  try {
    const sel = r.container.querySelector<HTMLSelectElement>(
      'select[aria-label="Potencia comercial"]',
    )!;
    expect([...sel.options].map((o) => o.textContent)).toEqual([
      '4 kW',
      '5.5 kW',
      '7.5 kW',
      '11 kW',
      '15 kW',
      '18.5 kW',
      '22 kW',
      '30 kW',
      '37 kW',
      '45 kW',
    ]);
    expect(sel.value).toBe('7.5');
  } finally {
    await r.unmount();
  }
});

it('Motor comercial con datos incompletos: 10 opciones en NEMA e IEC y sin texto NaN', async () => {
  for (const [seriePot, primera] of [
    ['nema', '0.25 HP'],
    ['iec', '0.18 kW'],
  ] as const) {
    const r = await renderEnJsdom(
      <EPVerificationPage
        section="params"
        ep={{ ...EP_DEFAULTS, seriePot }}
        updEP={() => {}}
        unidad="mca"
      />,
    );
    try {
      const sel = r.container.querySelector<HTMLSelectElement>(
        'select[aria-label="Potencia comercial"]',
      )!;
      expect(sel.options.length).toBe(10);
      expect(sel.options[0].textContent).toBe(primera);
      expect(r.container.textContent ?? '').not.toContain('NaN');
    } finally {
      await r.unmount();
    }
  }
});

it('bloques de resultados con las filas del HTML V24 y los diámetros adoptados', async () => {
  const etiquetas = (c: HTMLElement) =>
    [...c.querySelectorAll('table tbody th')].map((th) =>
      (th.querySelector('.tip-label')?.textContent ?? th.textContent ?? '').trim(),
    );
  const r = await renderEnJsdom(
    <EPVerificationPage
      section="params"
      ep={{ ...EP_DEFAULTS, qac: '12.8' }}
      updEP={() => {}}
      unidad="mca"
    />,
  );
  try {
    expect(etiquetas(r.container)).toEqual([
      'Caudal de diseño',
      'Presión mínima en la descarga',
      'Presión de parada máxima admisible',
      'Presión mínima en la succión',
      'Altura neta positiva de succión disponible',
      'Presión máxima del sistema',
      'Cota de la descarga',
      'Bombas de reserva',
      'Desnivel geométrico entre el aparato crítico y la descarga',
      'Presión mínima en la descarga',
      'Pérdidas de carga en el cuarto de bombas',
      'Presión disponible en la succión',
      'Altura manométrica total de selección (por bomba a la presión objetivo)',
      'Altura a caudal cero (necesaria para llegar a la parada)',
      'Altura neta positiva de succión disponible',
      'Presión de vapor del agua',
      'Succión del colector (Qd)',
      'Impulsión del colector (Qd)',
      'Succión por bomba (Qb)',
      'Impulsión por bomba (Qb)',
      'Bombas en trabajo + reserva',
      'Caudal por bomba',
      'P al freno por bomba',
      'Potencia sugerida (× F.S.)',
      'Motor comercial',
      'Colector de succión',
      'Colector de impulsión',
    ]);
  } finally {
    await r.unmount();
  }
  const c = await renderEnJsdom(
    <EPVerificationPage
      section="control"
      ep={{ ...EP_DEFAULTS, qac: '12.8' }}
      updEP={() => {}}
      unidad="mca"
    />,
  );
  try {
    expect(etiquetas(c.container)).toEqual([
      'Presión de arranque (mayor o igual a la mínima más el margen)',
      'Presión objetivo del variador (setpoint)',
      'Presión de parada (arranque más banda)',
      'Precarga de nitrógeno (0.9 del arranque)',
      'Caudal mínimo de parada y tiempo de ciclo',
      'Factor de entrega del tanque (ley de Boyle con precarga)',
      'Volumen total del tanque hidroneumático',
    ]);
  } finally {
    await c.unmount();
  }
});
