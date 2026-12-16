/**
 * Analytics en Cloudflare Pages — PENDIENTE beacon.
 *
 * El loader anterior pedía un script de analítica que en Pages da 404.
 * Este archivo queda no-op a propósito hasta que exista el token de Cloudflare
 * Web Analytics (Dashboard → Analytics & Logs → Web Analytics → Add a site →
 * Manual setup): con ese token se inyecta aquí el beacon oficial
 * (https://static.cloudflareinsights.com/beacon.min.js con data-cf-beacon)
 * y se suma ese origen a la CSP (script-src/connect-src) de index.html y
 * public/_headers. Sin token no hay analytics, pero la app funciona igual.
 */
(function () {})();
