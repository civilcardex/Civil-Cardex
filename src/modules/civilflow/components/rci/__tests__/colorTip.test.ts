/** Los «Nivel tipo» (ids TTn) deben tener color DISTINTO del grupo automático del mismo orden
 *  (Tn): antes `+id.slice(1)` daba NaN y todos los tipos se pintaban igual. */
import { expect, it } from 'vitest';
import { colorTip } from '../RCISvgTheme.tsx';

it('colorTip distingue T1 de TT1 y T2 de TT2', () => {
  expect(colorTip('TT1')).not.toBe(colorTip('T1'));
  expect(colorTip('TT2')).not.toBe(colorTip('T2'));
  expect(colorTip('T11')).toBe(colorTip('T1'));
  expect(colorTip('TT3')).not.toBe(colorTip('TT2'));
});
