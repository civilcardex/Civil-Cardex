// @vitest-environment jsdom
/** Resumen de accesorios por diámetro en RCI (Red Contra Incendio): separa colgantes/riostras
 *  hacia «Soportes por diámetro» y resuelve el Ø calculado en modo Auto. */
import { beforeEach, expect, it, vi } from 'vitest';
import { renderEnJsdom } from '../../../../test/render.tsx';
import { saveToStorage } from '../../services/storageService.ts';
import { HYDRO_DATA_STORAGE_KEY } from '../../constants/storage-keys.ts';
import AccesoriosDiamPage from '../FittingsDiamPage.tsx';

const plan = { id: '1', name: 'P1', nivel: 0, npt: 0, status: 'confirmed' };

vi.mock('../../context/TramosContext.tsx', () => ({
  useTramos: () => ({ tramosSan: [], tramosLl: [], tramosAf: [], tramosAc: [] }),
}));

vi.mock('../../context/PlansContext.tsx', () => ({
  usePlans: () => ({ plans: [plan] }),
}));

beforeEach(() => {
  localStorage.clear();
});

it('RCI en Auto: muestra Ø resuelto y mueve Colgante transversal fuera del resumen superior', async () => {
  saveToStorage('trazos_1', {
    ramales: [
      {
        id: 'RRCI2-P1',
        net: 'rci',
        tipo: 'ramal',
        label: 'RRCI2-P1',
        diametro: 'auto',
        pts: [
          [0, 0],
          [50, 0],
          [50, 50],
        ],
      },
    ],
    bajantes: [],
  });
  saveToStorage(HYDRO_DATA_STORAGE_KEY, {
    'rci_RRCI2-P1_1': { accesorios: { colganteTransversal: 1 } },
  });
  const rciResult = {
    edif: {
      groups: [{ id: 'T1', planta: '1', pisos: [0] }],
      typ: {
        T1: {
          rd: {
            rams: [{ r: { id: '1|RRCI2-P1', dn: 'auto' }, res: { valid: true, dn: '1″' } }],
            tramos: [],
          },
        },
      },
    },
  } as never;

  const { container, unmount } = await renderEnJsdom(
    <AccesoriosDiamPage net="rci" rciResult={rciResult} />,
  );
  try {
    const tables = [...container.querySelectorAll('table')];
    expect(tables).toHaveLength(2);
    const resumenRows = [...tables[0].tBodies[0].rows].map((tr) =>
      [...tr.cells].map((td) => td.textContent?.trim()),
    );
    expect(resumenRows).toEqual([['1"', 'Codo medio 90°', '1']]);

    const soporteRows = [...tables[1].tBodies[0].rows].map((tr) =>
      [...tr.cells].map((td) => td.textContent?.trim()),
    );
    expect(soporteRows).toEqual([['1"', '1', '—', '—', '—', '—', '1']]);
  } finally {
    await unmount();
  }
});
