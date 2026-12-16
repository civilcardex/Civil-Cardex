// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { REDIRECT_TO_PERMITIDOS, retornoAuth } from '../../context/AuthContext.tsx';

/**
 * Destinos explícitos de las cartas de auth (Fase 6.3): recuperación → /restablecer y
 * confirmación → /login, siempre en el origen actual (donde nació el enlace). Los enlaces
 * históricos de www siguen resolviendo en www porque cada origen procesa su propio
 * código/fragmento en el navegador: sin redirecciones indiscriminadas.
 */
describe('retornoAuth (redirectTo permitidos explícitos)', () => {
  it('recuperación apunta al origen actual + /restablecer (app o www según el build)', () => {
    expect(retornoAuth('/restablecer')).toBe(`${window.location.origin}/restablecer`);
  });

  it('confirmación apunta al origen actual + /login', () => {
    expect(retornoAuth('/login')).toBe(`${window.location.origin}/login`);
  });

  it('una ruta fuera de la lista cae al destino seguro /login', () => {
    expect(retornoAuth('/perfil')).toBe(`${window.location.origin}/login`);
    expect(retornoAuth('https://evil.example/restablecer')).toBe(`${window.location.origin}/login`);
    expect(retornoAuth('')).toBe(`${window.location.origin}/login`);
  });

  it('la lista solo contiene las dos rutas de auth', () => {
    expect(REDIRECT_TO_PERMITIDOS).toEqual(['/restablecer', '/login']);
  });
});
