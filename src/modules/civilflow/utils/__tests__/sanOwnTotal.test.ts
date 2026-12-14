import { resetStorage } from '../../../../test/browserFixture.ts';
import { describe, it, expect, beforeEach } from 'vitest';
import { setLocalStorage, setup } from './sanRowsFixtures.ts';

// UD propia incluye los tributarios que REALMENTE descargan en el segmento (grafo), no los
// del `padre` declarado — tras un split el padre puede quedar aguas arriba y su UD ya no
// pertenece a la propia de ese tramo (orig. usuario: propia == total si solo hay tributarios).
describe('sanitaria — propia incluye sus tributarios', () => {
  beforeEach(() => {
    resetStorage();
    setLocalStorage('tramo_hidro_data_v3', {});
  });

  it('ramal + tributario directo: propia == total', () => {
    const { rows } = setup(
      [
        {
          id: 'RS1',
          net: 'san',
          tipo: 'ramal',
          padre: null,
          pts: [
            [0, 0],
            [100, 0],
          ],
          label: 'RS1',
        },
        {
          id: 'T1RS1',
          net: 'san',
          tipo: 'tributario',
          padre: 'RS1',
          pts: [
            [50, -40],
            [50, 0],
          ],
          label: 'T1RS1',
        },
      ],
      { san_T1RS1_1: { lv: 1 } },
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].udPropias).toBe(2);
    expect(rows[0].udAcum).toBe(2);
  });

  it('ramal partido: el tributario cuenta en el tramo aguas abajo, no en el de arriba', () => {
    const { rows, conn } = setup(
      [
        {
          id: 'RS1',
          net: 'san',
          tipo: 'ramal',
          padre: null,
          pts: [
            [0, 0],
            [50, 0],
          ],
          label: 'RS1',
        },
        {
          id: 'RS5',
          net: 'san',
          tipo: 'ramal',
          padre: null,
          pts: [
            [50, 0],
            [100, 0],
          ],
          label: 'RS5',
          mergesFrom: ['RS1', 'T1RS1'],
        },
        {
          id: 'T1RS1',
          net: 'san',
          tipo: 'tributario',
          padre: 'RS1',
          pts: [
            [50, -40],
            [50, 0],
          ],
          label: 'T1RS1',
        },
      ],
      { san_RS1_1: { lv: 1 }, san_T1RS1_1: { lv: 1 } },
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    // Tramo aguas arriba: solo lo propio (el tributario une aguas abajo).
    expect(byId.get('RS1')?.udPropias).toBe(2);
    expect(byId.get('RS1')?.udAcum).toBe(2);
    // Tramo aguas abajo: propia = tributario; total suma el tramo de arriba (visible en Otros).
    expect(byId.get('RS5')?.udPropias).toBe(2);
    expect(byId.get('RS5')?.udAcum).toBe(4);
    expect(conn.displayMap['RS5-1']).toEqual(['RS1-1']);
  });
});
