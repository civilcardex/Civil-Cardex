// Config de Vite para los dos builds de package.json (`build` cliente y el SSR con --ssr):
// comparten esta config, pero el build SSR (Server-Side Rendering, renderizado en el servidor)
// no copia public/ a dist-ssr (peso muerto: corre en Node, sin navegador).
// Ej: `npm run build` deja dist/ con public/ copiado y dist-ssr/ sin esa copia (observable en disco).
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ isSsrBuild }) => ({
  cacheDir: process.env.VITE_E2E_LOCAL === 'true' ? `node_modules/.vite-${process.env.VITE_SITE_TARGET}` : undefined,
  server: {
    hmr: {
      overlay: true,
    },
  },
  // La CSP de PRODUCCIÓN (index.html + _headers) va sin 'unsafe-inline' ni 'unsafe-eval'.
  // El server de DEV necesita 'unsafe-inline' (React Refresh / HMR inyectan scripts y <style>
  // inline) y 'unsafe-eval': se relaja SOLO en desarrollo, sin tocar el HTML de producción.
  plugins: [
    react(),
    {
      name: 'csp-relajada-en-dev',
      apply: 'serve',
      transformIndexHtml(html) {
        return html
          .replace(
            /script-src 'self' 'wasm-unsafe-eval'/,
            "script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'",
          )
          .replace(/style-src 'self'/, "style-src 'self' 'unsafe-inline'")
          .replace(
            /style-src-elem 'self'([^;]*?)(?: 'sha256-[^']+')+;/,
            "style-src-elem 'self' 'unsafe-inline'$1;",
          )
          .replace(/; style-src-attr [^;]+;/, ';');
      },
    },
  ],
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    // Presupuesto de bundle (scripts/bundleBudget.mjs): con las VITE_* reales del build, el
    // SDK de Supabase dentro del entry lo empujaba a ~700 KB. Chunk propio = entry bajo el
    // tope y caché estable entre despliegues (el SDK cambia menos que la app).
    ...(isSsrBuild
      ? {}
      : {
          rolldownOptions: {
            output: {
              codeSplitting: {
                groups: [{ name: 'vendor-supabase', test: /node_modules[\\/]@supabase[\\/]/ }],
              },
            },
          },
        }),
    // El bundle SSR (Server-Side Rendering, src/seo/prerenderEntry.tsx) solo se EJECUTA en Node para producir el HTML
    // de las 13 rutas: copiarle `public/` (67 MB de PDFs de ejemplo y fuentes) al `dist-ssr` es
    // peso muerto en cada build. El bundle del cliente sigue copiando `public/` como siempre.
    copyPublicDir: !isSsrBuild,
  },
}))
