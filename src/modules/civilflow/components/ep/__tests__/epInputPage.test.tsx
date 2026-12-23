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

it.each(['red', 'cisterna'])('Ir al dato abre el selector de potencia en %s', async (modo) => {
  localStorage.setItem(
    'civilflow_ep',
    JSON.stringify({
      ...EP_DEFAULTS,
      modo,
      qac: '12',
      hfac: '5',
      pred: '5',
      zbomba: '0',
      ztop: '35',
      zcis: '-2',
      hfcis: '1',
      potSel: '1',
    }),
  );
  const r = await renderEnJsdom(
    <ProjectProvider>
      <ProjectNav />
    </ProjectProvider>,
  );
  try {
    const checks = Array.from(r.container.querySelectorAll<HTMLButtonElement>('nav button')).find(
      (b) => b.textContent === 'Verificaciones',
    );
    await act(async () => checks!.click());
    const ir = Array.from(r.container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) =>
        b.textContent === 'Ir al dato' &&
        b.parentElement?.textContent?.includes('no cubre la calculada'),
    );
    expect(ir).toBeDefined();
    vi.useFakeTimers();
    await act(async () => ir!.click());
    const selector = r.container.querySelector<HTMLSelectElement>(
      'select[aria-label="Potencia comercial"]',
    );
    expect(selector).not.toBeNull();
    selector!.scrollIntoView = vi.fn();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });
    expect(selector!.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
  } finally {
    vi.useRealTimers();
    await r.unmount();
  }
});

it('la barra superior aparece en las 5 páginas del EPC (red)', async () => {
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
      'Diámetros y montaje',
      'Control y tanque',
      'Verificaciones',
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
