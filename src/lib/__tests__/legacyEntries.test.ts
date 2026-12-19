import { describe, expect, it } from 'vitest';
import { clasificarRecovery, destinoDocs } from '../legacyEntries.ts';
import { DOC_CATEGORIES, docsPath } from '../../seo/routeMeta.ts';

describe('entradas históricas de www', () => {
  it('conserva el índice y los fragmentos ajenos a las categorías', () => {
    expect(destinoDocs('/docs', '', '')).toBe('/');
    expect(destinoDocs('/docs/gas', '?origen=correo', '#tabla')).toBe(
      '/flow/gas?origen=correo#tabla',
    );
  });

  for (const { id, slug } of DOC_CATEGORIES)
    it('conserva la guía ' + id, () => {
      for (const alias of [id, slug]) {
        expect(destinoDocs('/docs/' + alias, '', '')).toBe(docsPath(id));
        expect(destinoDocs('/docs', '', '#' + alias)).toBe(docsPath(id));
      }
    });

  it('distingue solicitudes nuevas de las respuestas de recuperación', () => {
    expect(clasificarRecovery('?origen=correo', '').tipo).toBe('sin-link');
    expect(clasificarRecovery('?code=ejemplo', '').tipo).toBe('recovery');
    expect(clasificarRecovery('', '#type=recovery&access_token=ejemplo')).toEqual({
      tipo: 'recovery',
    });
    expect(clasificarRecovery('?error_code=otp_expired', '').tipo).toBe('invalido');
    expect(clasificarRecovery('', '#error=denied&error_description=Caducado')).toEqual({
      tipo: 'invalido',
      razon: 'Caducado',
    });
  });
});
