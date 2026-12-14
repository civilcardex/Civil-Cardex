import { salidasDeBajante } from '../../fixturesStorage';
import { agregarCargaDeBajante } from '../bajanteAggregate';
import type { EspejosArgs } from '../fixtureMirrorsTypes';

/** Pisos P1/P2 confirmados que comparten las suites de herencia san entre pisos. Ej: asociar el BAN1 de P2 con el de P1 pasando PLANS. */
export const PLANS = [
  { id: '1', name: 'P1', nivel: 0, npt: 0, status: 'confirmed' },
  { id: '2', name: 'P2', nivel: 1, npt: 320, status: 'confirmed' },
] as never;

export type Eng = {
  _loadedPlanId: string;
  zoom: number;
  scaleM: number;
  nivelActual?: { label: string };
  bajantes: Array<Record<string, unknown>>;
  ramales: Array<Record<string, unknown>>;
  crossFloorGhosts: Array<Record<string, unknown>>;
  updateElementById: (id: string, f: Record<string, unknown>) => void;
  triggerAlert: () => void;
  render: () => void;
  _markDirty: () => void;
  _emitStatus: () => void;
  _emitSelect: () => void;
};

/** Arma los argumentos de los espejos (correrEspejos) leyendo el disco de aparatos en cada llamada. Ej: const args = crearArgs(disk); correrEspejos(args(eng, '2')); */
export function crearArgs(disk: () => Record<string, Record<string, number>>) {
  return (eng: Eng, planId: string): EspejosArgs => {
    const counts = () => disk();
    return {
      engineRef: { current: eng } as never,
      loadingPlanRef: { current: false } as never,
      netId: 'san',
      planId,
      plans: PLANS,
      planLoadedTick: 0,
      targetId: null,
      counts: counts() as never,
      setCounts: () => {},
      hidroData: {},
      setHidroData: () => {},
      agregadoBajante: (bajId: string) =>
        agregarCargaDeBajante({
          bajId,
          counts: counts() as never,
          netId: 'san',
          planId,
          sanConnectivity: null,
          tramosPiso: [],
          exits: salidasDeBajante(eng as never, bajId),
          engineRef: { current: eng } as never,
        }),
      exitsDeBajante: (bajId: string) => salidasDeBajante(eng as never, bajId),
    } as never;
  };
}
