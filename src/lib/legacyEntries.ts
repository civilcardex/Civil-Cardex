import { categoriaDocsDeRuta, docsPath } from '../seo/routeMeta.ts';

/** Conserva la categoría de un enlace antiguo, incluso si venía en el fragmento de /docs#gas. */
export function destinoDocs(pathname: string, search: string, hash: string) {
  const categoria = categoriaDocsDeRuta(pathname, hash);
  const fragmento = categoriaDocsDeRuta('/', hash) === categoria && categoria ? '' : hash;
  return (categoria ? docsPath(categoria) : '/') + search + fragmento;
}

/** El enlace del correo se procesa en su origen. Ej. un error de caducidad no debe viajar a app. */
export function clasificarRecovery(search: string, hash: string) {
  const parametros = [new URLSearchParams(hash.slice(1)), new URLSearchParams(search)];
  for (const p of parametros) {
    if (p.has('error') || p.has('error_code')) {
      return {
        tipo: 'invalido',
        razon: p.get('error_description') || 'El enlace no es válido o ya fue utilizado.',
      } as const;
    }
  }
  const retorno = parametros.some(
    (p) =>
      p.get('type') === 'recovery' || p.has('code') || p.has('access_token') || p.has('token_hash'),
  );
  return { tipo: retorno ? 'recovery' : 'sin-link' } as const;
}
