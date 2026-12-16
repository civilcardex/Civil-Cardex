/**
 * Carga Vercel Insights solo fuera de localhost.
 *
 * Va en un ARCHIVO (no inline en index.html) porque la CSP de producción lleva
 * `script-src 'self'` sin `'unsafe-inline'`, y un script inline exige ese token
 * (que anula la restricción). En dev este mismo archivo se sirve desde public/,
 * pero la comprobación de hostname va DENTRO: en localhost/127.0.0.1 no pide
 * `/_vercel/insights/script.js` (que en dev daría 404 en consola).
 */
(function () {
  if (!['localhost', '127.0.0.1'].includes(location.hostname)) {
    var s = document.createElement('script');
    s.defer = true;
    s.fetchPriority = 'low';
    s.src = '/_vercel/insights/script.js';
    document.head.appendChild(s);
  }
})();
