import { describe, expect, it } from 'vitest';
import { resolverBombaSeleccionada } from '../pumpSelection.ts';

// Caracterización del filtro de la página de bomba AR: la elegida manda si sigue en el
// diseño; si se borró (o aún no hay elección) queda la primera; sin bombas, ''.
describe('resolverBombaSeleccionada', () => {
  const equipos = [{ code: 'B1' }, { code: 'B2' }, { code: 'B3' }];

  it('conserva la bomba elegida si sigue disponible', () => {
    expect(resolverBombaSeleccionada(equipos, 'B2')).toBe('B2');
  });

  it('sin elección previa muestra la primera', () => {
    expect(resolverBombaSeleccionada(equipos, '')).toBe('B1');
  });

  it('si la elegida se retiró del diseño vuelve a la primera', () => {
    expect(resolverBombaSeleccionada(equipos, 'B9')).toBe('B1');
  });

  it('sin equipos devuelve cadena vacía', () => {
    expect(resolverBombaSeleccionada([], 'B1')).toBe('');
  });
});
