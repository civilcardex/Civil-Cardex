// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { renderEnJsdom } from '../../../../../test/render.tsx';
import { useAparatosPropagation } from '../useAparatosPropagation.ts';
import { useDiameterEdits } from '../useDiameterEdits.ts';
import { EV_STORAGE } from '../../../utils/fixtureEvents.ts';
import { propagarAparatosPresion } from '../../../utils/propagation';
import { writeDiametroToDrawing } from '../../../utils/writeDiameterToDrawing.ts';
import { avisarDiametroInvalido } from '../../../utils/diameterValidation.ts';

// Caracterización de los hooks extraídos de WaterNetworkDesign (extracción verbatim): la
// re-propagación de aparatos por firma de disco y las ediciones de diámetro/presión de la tabla.
// La propagación real toca libros en localStorage y el motor de dibujo: aquí se controlan.
vi.mock('../../../utils/propagation', () => ({ propagarAparatosPresion: vi.fn() }));
vi.mock('../../../utils/writeDiameterToDrawing.ts', () => ({ writeDiametroToDrawing: vi.fn() }));
vi.mock('../../../utils/diameterValidation.ts', () => ({
  avisarDiametroInvalido: vi.fn(() => false),
}));

const LIBRO_KEY = 'civilflow_aparatos_by_tramo_v2';
const libroDe = (n: number): string => JSON.stringify({ [`RAF1_p${n}`]: { lvm: n } });

function PropagationProbe({ networkType }: { networkType: 'af' | 'ac' }) {
  const { propTick } = useAparatosPropagation(networkType);
  return <span aria-label="tick">{propTick}</span>;
}

function DiamProbe({
  opts,
  nominal,
  updTramo,
}: {
  opts: Array<{ pulg: number; nominal: string; label: string; dInt: number }>;
  nominal: string;
  updTramo: (id: string, field: string, val: string | number | boolean) => void;
}) {
  const d = useDiameterEdits({ diamOpts: opts, networkType: 'af', plans: [], updTramo });
  return (
    <div>
      <button
        type="button"
        aria-label="cambiar"
        onClick={() => d.handleDiamChange('RAF1', nominal)}
      />
      <button type="button" aria-label="p-ini" onClick={() => d.setPresIni('RAF1', 15)} />
      <button
        type="button"
        aria-label="p-ini-del"
        onClick={() => d.setPresIni('RAF1', undefined)}
      />
      <button type="button" aria-label="p-fin" onClick={() => d.setPresFin('RAF1', 8.5)} />
      <span aria-label="int">{d.diamIntMap['RAF1'] ?? ''}</span>
      <span aria-label="nom">{d.diamNomMap['RAF1'] ?? ''}</span>
      <span aria-label="pini">{String(d.presIniEdit.get('RAF1') ?? '')}</span>
      <span aria-label="pfin">{String(d.presFinEdit.get('RAF1') ?? '')}</span>
    </div>
  );
}

async function click(container: HTMLElement, ariaLabel: string): Promise<void> {
  const el = container.querySelector(`[aria-label="${ariaLabel}"]`);
  await act(async () => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await Promise.resolve();
  });
}

async function dispatchStorage(): Promise<void> {
  await act(async () => {
    window.dispatchEvent(new Event(EV_STORAGE));
    await Promise.resolve();
  });
}

describe('useAparatosPropagation', () => {
  let unmount: (() => Promise<void>) | null = null;

  beforeEach(() => {
    localStorage.removeItem(LIBRO_KEY);
    vi.mocked(propagarAparatosPresion).mockClear();
  });

  afterEach(async () => {
    if (unmount) await unmount();
    unmount = null;
  });

  it('el montaje re-corre la propagación exactamente una vez con la red propia', async () => {
    localStorage.setItem(LIBRO_KEY, libroDe(1));
    const r = await renderEnJsdom(<PropagationProbe networkType="af" />);
    unmount = r.unmount;
    await r.flush();
    expect(propagarAparatosPresion).toHaveBeenCalledTimes(1);
    expect(propagarAparatosPresion).toHaveBeenCalledWith('af');
    // La corrida inicial no despacha EV_STORAGE (mock sin escritura) → el tick sigue en 0.
    expect(r.container.querySelector('[aria-label="tick"]')!.textContent).toBe('0');
  });

  it('EV_STORAGE con la misma firma NO re-corre (guarda anti-loop), solo sube el tick', async () => {
    localStorage.setItem(LIBRO_KEY, libroDe(2));
    const r = await renderEnJsdom(<PropagationProbe networkType="af" />);
    unmount = r.unmount;
    await r.flush();
    await dispatchStorage();
    await r.flush();
    expect(propagarAparatosPresion).toHaveBeenCalledTimes(1);
    expect(r.container.querySelector('[aria-label="tick"]')!.textContent).toBe('1');
  });

  it('EV_STORAGE con firma nueva en disco SÍ re-corre la propagación', async () => {
    localStorage.setItem(LIBRO_KEY, libroDe(1));
    const r = await renderEnJsdom(<PropagationProbe networkType="ac" />);
    unmount = r.unmount;
    await r.flush();
    localStorage.setItem(LIBRO_KEY, libroDe(3));
    await dispatchStorage();
    await r.flush();
    expect(propagarAparatosPresion).toHaveBeenCalledTimes(2);
    expect(propagarAparatosPresion).toHaveBeenLastCalledWith('ac');
    // El segundo evento vuelve a ver la firma ya actualizada → no re-corre.
    await dispatchStorage();
    await r.flush();
    expect(propagarAparatosPresion).toHaveBeenCalledTimes(2);
  });

  it('localStorage que lanza (modo privado) aborta la corrida sin propagar', async () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      const r = await renderEnJsdom(<PropagationProbe networkType="af" />);
      unmount = r.unmount;
      await r.flush();
      expect(propagarAparatosPresion).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('useDiameterEdits', () => {
  const OPTS = [
    { pulg: 0.75, nominal: '3/4"', label: '3/4"', dInt: 21.4 },
    { pulg: 1, nominal: '1"', label: '1"', dInt: 27.2 },
  ];
  type UpdTramoFn = (id: string, field: string, val: string | number | boolean) => void;
  let updTramo: ReturnType<typeof vi.fn<UpdTramoFn>>;
  let unmount: (() => Promise<void>) | null = null;

  beforeEach(() => {
    updTramo = vi.fn<(id: string, field: string, val: string | number | boolean) => void>();
    vi.mocked(writeDiametroToDrawing).mockReset();
    vi.mocked(avisarDiametroInvalido).mockClear();
  });

  afterEach(async () => {
    if (unmount) await unmount();
    unmount = null;
  });

  it('diámetro válido: escribe al dibujo, actualiza el Tramo y guarda los maps', async () => {
    vi.mocked(writeDiametroToDrawing).mockReturnValue({ ok: true } as never);
    const r = await renderEnJsdom(<DiamProbe opts={OPTS} nominal='3/4"' updTramo={updTramo} />);
    unmount = r.unmount;
    await click(r.container, 'cambiar');
    expect(writeDiametroToDrawing).toHaveBeenCalledWith('RAF1', 'af', '3/4"', []);
    expect(updTramo).toHaveBeenCalledWith('RAF1', 'diamDisPulg', 0.75);
    expect(r.container.querySelector('[aria-label="int"]')!.textContent).toBe('21.4');
    expect(r.container.querySelector('[aria-label="nom"]')!.textContent).toBe('3/4"');
  });

  it('accesorio más ancho avisado (alert aceptado): aborta sin tocar el Tramo', async () => {
    vi.mocked(writeDiametroToDrawing).mockReturnValue({
      ok: false,
      reason: 'accessory-larger',
      accessoryEnd: 'fin',
      accessoryDiam: '1"',
    } as never);
    vi.mocked(avisarDiametroInvalido).mockReturnValue(true);
    const r = await renderEnJsdom(<DiamProbe opts={OPTS} nominal='3/4"' updTramo={updTramo} />);
    unmount = r.unmount;
    await click(r.container, 'cambiar');
    expect(avisarDiametroInvalido).toHaveBeenCalledTimes(1);
    expect(updTramo).not.toHaveBeenCalled();
    expect(r.container.querySelector('[aria-label="nom"]')!.textContent).toBe('');
  });

  it('nominal inexistente en la tabla: no-op silencioso', async () => {
    const r = await renderEnJsdom(<DiamProbe opts={OPTS} nominal='2"' updTramo={updTramo} />);
    unmount = r.unmount;
    await click(r.container, 'cambiar');
    expect(writeDiametroToDrawing).not.toHaveBeenCalled();
    expect(updTramo).not.toHaveBeenCalled();
  });

  it('overrides de presión: set guarda y undefined borra (maps de edición)', async () => {
    const r = await renderEnJsdom(<DiamProbe opts={OPTS} nominal='3/4"' updTramo={updTramo} />);
    unmount = r.unmount;
    await click(r.container, 'p-ini');
    await click(r.container, 'p-fin');
    expect(r.container.querySelector('[aria-label="pini"]')!.textContent).toBe('15');
    expect(r.container.querySelector('[aria-label="pfin"]')!.textContent).toBe('8.5');
    await click(r.container, 'p-ini-del');
    expect(r.container.querySelector('[aria-label="pini"]')!.textContent).toBe('');
    // El override de Pfin no se toca: borrar Pin no borra Pfin.
    expect(r.container.querySelector('[aria-label="pfin"]')!.textContent).toBe('8.5');
  });
});
