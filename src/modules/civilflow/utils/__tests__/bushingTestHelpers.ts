// Fábricas compartidas de los tests de bushing (bushingAccesorios.test.ts y hermanos).
// Sin estado mutable: cada llamada construye objetos nuevos y `registrar()` crea una
// lista de llamadas fresca por test, así que ningún caso contamina a otro.

import type { RamalDibujo, BajanteDibujo } from '../accessoriesTable/collection.ts';
import type { AddAcc } from '../accessoriesTable/counting.ts';

export type Llamada = [string, string, number];

export const registrar = () => {
  const calls: Llamada[] = [];
  const addAcc: AddAcc = (diam, accId, count) => calls.push([diam, accId, count]);
  return { calls, addAcc };
};

export const veces = (calls: Llamada[], diam: string, accId: string) =>
  calls.filter(([d, a]) => d === diam && a === accId).reduce((s, [, , n]) => s + n, 0);

export const ramal = (over: Partial<RamalDibujo> = {}): RamalDibujo =>
  ({
    id: 'RS1',
    label: 'RS1',
    diametro: '2"',
    pts: [
      [0, 0],
      [10, 0],
    ],
    planId: 'p1',
    ...over,
  }) as RamalDibujo;

export const bajante = (over: Partial<BajanteDibujo> = {}): BajanteDibujo =>
  ({ id: 'BAN1', diametro: '4"', x: 0, y: 0, net: 'san', planId: 'p1', ...over }) as BajanteDibujo;
