# CivilCardex · Migración de Vercel a Cloudflare Pages

Plan del 16 de diciembre de 2026. Pendiente de ejecución. Objetivo comercial: conservar
el dominio, los enlaces indexados, las sesiones y el correo, con una vuelta ensayada a Vercel.

## Decisiones y responsabilidades

- Hostinger conserva el registro, la titularidad y la renovación de civilcardex.com.
- Cloudflare Pages alojará el frontend estático. GitHub Actions construirá el sitio y lo
  publicará con Wrangler mediante Direct Upload. Esta elección requiere crear otro proyecto
  si después se quiere usar la integración Git nativa de Pages.
- Producción seguirá en https://www.civilcardex.com. El dominio raíz redirigirá a www.
  Supabase, las funciones de backend y Paddle conservan sus entornos y direcciones actuales.
- El responsable de la cuenta conserva el control de accesos, credenciales, delegación DNS,
  aprobación del corte y cancelación de servicios. El asistente prepara código, pruebas,
  automatización y comparaciones. Un conector MCP es opcional.
- Alternativa si se quiere conservar también el DNS en Hostinger: asociar solo www a Pages
  y usar un CNAME externo. Antes de retirar Vercel hay que comprobar por separado que
  el dominio raíz sirve HTTPS válido y redirige ruta y parámetros sin depender de Vercel.
  Si falta esa garantía, seguir el procedimiento principal.

## 0 · Inventario y punto de retorno

- [ ] Identificar el commit desplegado y su artefacto, revisar los cambios locales pendientes
  y seleccionar una versión aprobada. Evitar mezclar la migración con cambios de producto.
- [ ] En hPanel guardar una copia de la zona completa y capturas de servidores de nombres,
  DNSSEC y redirecciones. Incluir raíz, www, A, AAAA, CNAME, MX, TXT, SPF, DKIM, DMARC,
  CAA, SRV, verificaciones de Google y subdominios. Identificar al proveedor de correo.
  No subir credenciales ni exportaciones privadas al repositorio.
- [ ] Referencia pública observada: athena.dns-parking.com y apollo.dns-parking.com.
  www apunta a 1fc019829d62a567.vercel-dns-017.com. Confirmar de nuevo antes del corte
  y anotar el destino exacto del dominio raíz. La consulta pública no sustituye al inventario.
- [ ] Medir respuestas actuales por ruta (estado, Location, canonical, robots, caché y
  seguridad), anotar métricas de Search Console y comprobar envío y recepción de correo.
- [ ] Revisar plan comercial, límites y soporte requeridos. El último dist inspeccionado
  tenía 435 archivos y un máximo aproximado de 7 MiB. Validar de nuevo contra los límites
  vigentes de Pages antes de publicar. Mantener Vercel operativo durante la transición.

## 1 · Preparación técnica sin tráfico real

- [ ] Crear un proyecto Pages Direct Upload en la cuenta de la empresa. Usar una rama
  de prueba y limitar su acceso. Proteger también el hostname principal pages.dev frente
  a indexación o redirigirlo a www tras el corte. No propagar noindex al dominio público.
- [ ] Comparar las variables de producción de Vercel con GitHub Actions por nombre y entorno.
  Verificar VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_SUSCRIPCIONES,
  VITE_PADDLE_CLIENT_TOKEN, VITE_PADDLE_ENVIRONMENT y VITE_PADDLE_SANDBOX_USER_ID.
  Conservar flags y ausencias intencionales. Ningún secreto privado debe llevar VITE_.
- [ ] Configurar CLOUDFLARE_ACCOUNT_ID y CLOUDFLARE_API_TOKEN en el entorno protegido
  de GitHub. Token limitado a Pages Edit en la cuenta elegida, sin permisos DNS.
  Guardar el nombre del proyecto como variable. Nunca pegar tokens en el chat.
- [ ] Mantener las validaciones de .github/workflows/ci.yml, los trabajos ci y e2e,
  y scripts/schemaGate.mjs antes de producción. Conservar el despliegue Vercel recuperable.
  Fijar versión de Wrangler compatible con Node del CI. No habilitar publicaciones de
  producción desde ramas de prueba ni exponer secretos a solicitudes de cambio externas.
- [ ] Ejecutar npm ci y npm run build con las variables verificadas. Preparar una copia
  destinada a Pages de dist, excluyendo dist-ssr. Mantener npm run bundle:budget sobre
  dist y trasladar el cálculo de huella de .vercel/output/static al directorio final de Pages.
  Calcular la huella después de transformar rutas y cabeceras. Publicar esa misma copia.

## 2 · Contrato de URLs, seguridad y analítica

- [ ] Convertir las 20 redirecciones de vercel.json a _redirects y probar cada origen,
  destino y estado permanente. Priorizar rutas específicas sobre comodines. Cubrir
  /aprende/hunter-ntc-1500 directamente hasta /aprender/metodo-hunter, sin cadena.
- [ ] scripts/prerender.mjs crea ruta/index.html y sobrescribe la portada. En la copia
  para Pages convertir las rutas públicas a ruta.html salvo la raíz, manteniendo los
  subdirectorios necesarios. Comprobar especialmente /docs y /docs/flow-manual-de-usuario,
  /aprender y sus artículos. Si una carpeta gana sobre un HTML, bloquear el corte hasta
  resolverlo. Conservar sitemap, canonical y enlaces sin barra final.
- [ ] Traducir las 17 reescrituras según su función. Preservar la portada y guardar
  la plantilla de aplicación previa al prerender para las rutas de React. Usar reglas
  200 explícitas para las rutas cliente y sus subrutas admitidas. Añadir 404.html en
  la raíz para que las URLs desconocidas y los recursos ausentes devuelvan 404 real.
  Evitar una regla global que entregue la portada a cualquier URL.
- [ ] Traducir las 6 reglas de cabeceras a _headers. Expandir las alternativas privadas
  y cubrir rutas base y descendientes con X-Robots-Tag. Conservar CSP, HSTS, protección
  contra marcos y demás cabeceras. Evitar cabeceras globales duplicadas. La política
  CSP actual mide 1.137 caracteres de valor. Comprobar el límite por línea y el total.
- [ ] Mantener revalidación de HTML y caché larga para activos con huella. Revisar rutas
  estables de imágenes, fuentes y modelos. Probar una actualización sin caché obsoleta.
- [ ] Sustituir la carga de /_vercel/insights/script.js solo en Pages. Decidir si activar
  Cloudflare Web Analytics tras revisar privacidad y probar su script y conexión con CSP.
  No relajar la política global. Adaptar cspStatic.test.ts y pruebas de navegador.

## 3 · Aceptación en la URL temporal

- [ ] Comparar las 42 rutas públicas del build actual, o el total del manifiesto si cambia.
  Todas deben responder 200 en la URL prevista con contenido propio en HTML sin JavaScript,
  título, canonical de producción, datos estructurados y sitemap coherentes.
- [ ] Verificar redirecciones antiguas, barra final, consultas, robots.txt, sitemap.xml,
  URL inexistente y activo inexistente. Verificar /civilterrain por el antecedente de
  soft 404. Una respuesta 200 por sí sola no comprueba indexación.
- [ ] Recargar directamente /login, /perfil, /empresa, /welcome y ambos espacios de
  trabajo. Probar inicio y cierre de sesión, recuperación, OAuth si aplica, apertura de
  planos, guardado y recarga de un proyecto de prueba, PDF y modelos 3D en móvil y escritorio.
- [ ] Usar cuentas y datos de prueba. Autorizar solo callbacks temporales exactos si
  se necesitan. Probar retornos con parámetros y pagos en sandbox separado si procede.
  No habilitar suscripciones ni realizar cobros reales como parte de la migración.
- [ ] Ensayar la restauración en pruebas y registrar artefacto, responsables y resultados.
  Con cualquier fallo de rutas críticas, privacidad, correo o autenticación, detener el corte.

## 4 · Delegar DNS en Cloudflare manteniendo Vercel

- [ ] Añadir civilcardex.com como zona en Cloudflare. Comparar manualmente cada registro
  con la copia de Hostinger. Conservar los destinos de Vercel en modo DNS only durante
  este paso. Correo y servicios incompatibles con proxy deben seguir en DNS only.
- [ ] Si DNSSEC está activo, coordinar la retirada del DS anterior en el registrador
  y comprobar que ya no se publica antes de cambiar servidores. Revisar restricciones CAA.
- [ ] En Hostinger, abrir Dominios → Portafolio → civilcardex.com → DNS / Nameservers.
  Copiar únicamente los dos servidores asignados a esta zona por Cloudflare. Guardar.
- [ ] Esperar zona activa y verificar delegación desde varios resolutores, HTTPS en raíz y
  www, correo de entrada y salida y verificaciones. Mantener la zona anterior disponible.
  Reactivar DNSSEC con el nuevo DS en Hostinger y validar la cadena cuando esté estable.
  No cambiar alojamiento durante la propagación.

## 5 · Cambio de alojamiento y vuelta atrás

- [ ] Con aprobación del titular, asociar www.civilcardex.com desde Pages → Custom domains.
  Coordinar la sustitución del CNAME anterior sin dejar registros incompatibles.
  Esperar validación del dominio y certificado activo. Comprobar www antes de cambiar la raíz.
- [ ] Configurar la raíz con registro proxificado válido en Cloudflare y certificado activo.
  Crear una regla para civilcardex.com que envíe HTTP y HTTPS a https://www.civilcardex.com
  conservando ruta y consulta. Probar temporalmente con 302 y pasar a 301 tras validación.
  Verificar también HTTP de www hacia HTTPS. Evitar reglas contradictorias.
- [ ] Repetir la matriz de aceptación en producción. Vigilar errores, accesos, correo y
  rendimiento durante el corte, a las 24 y 72 horas y a los 7 días. Revisar Search Console
  sin solicitar cambio de dirección, puesto que el dominio canónico permanece igual.
- [ ] Volver atrás ante fallo de TLS, login, guardado, exposición de rutas privadas,
  errores 5xx sostenidos o redirecciones circulares. Si falla el artefacto, restaurar el
  despliegue Pages conocido. Si falla el proveedor, desactivar la regla nueva de raíz,
  desvincular los dominios Pages que lo requieran y restaurar en Cloudflare los destinos
  exactos anteriores de raíz y www en DNS only. Verificar Vercel y correo. La caché DNS
  puede retrasar la recuperación. No cambiar de nuevo los nameservers por un fallo web.
- [ ] Tras al menos 7 días estables y aprobación, retirar el trabajo de despliegue Vercel,
  tokens y callbacks temporales. Revisar facturación y retirar el proyecto anterior solo
  cuando ya no sea necesario para volver atrás. Mantener el registro en Hostinger.

## Estado al 2026-12-16 (cutover ejecutado)

- Zona `civilcardex.com` **active** en Cloudflare; NS en Hostinger =
  `alexandra.ns.cloudflare.com` + `stanley.ns.cloudflare.com`. Los 12 registros
  espejados responden desde CF (MX Zoho, SPF/DMARC/DKIM, verificación Google).
  Sin registro DS en la raíz (DNSSEC no estaba publicado; reactivarlo es opcional).
- Dominios Pages `www.civilcardex.com` y `civilcardex.com` **active**; ambos
  apuntan proxied a `civilcardex.pages.dev`. www sirve el artefacto desplegado
  por Wrangler (direct upload), apex redirige al canónico. Minutos tras el cambio
  DNS hubo 522 intermitentes hasta que la verificación del dominio quedó `active`;
  se resolvió sin tocar nada.
- **Rollback exacto** (en Cloudflare DNS, sin tocar nameservers): `www` CNAME →
  `1fc019829d62a567.vercel-dns-017.com`; raíz A `216.198.79.1`. Desvincular antes
  los dominios personalizados en Pages si el cambio no propaga.
- Analytics: el loader de `/_vercel/insights/script.js` salió (404 en Pages);
  `public/scripts/analytics.js` quedó no-op. El token de Web Analytics no se pudo
  crear por API (token sin permiso Analytics → 404); pendiente crearlo en el
  dashboard y sumar `static.cloudflareinsights.com` al CSP.
- CI: el job `deploy` ya es Wrangler (`wrangler@3.114.3 pages deploy dist`) en el
  working tree. Falta: secrets `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID` en
  GitHub y autorización de commit/push para activarlo.
- Pendiente del usuario: enviar/recibir correo Zoho y login + PDF + 3D en `www`.
- No retirar Vercel antes del **2026-12-23** (7 días de observación).
- Plan de retirada completa de Vercel: `docs/plan-vercel-retirement.md`
  (inventario archivo por archivo; borrar el proyecto es el paso final).

## Referencias oficiales

- [Hostinger · servidores de nombres](https://www.hostinger.com/support/1696789-how-to-change-nameservers-at-hostinger/)
- [Cloudflare · delegación completa](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/)
- [Pages · dominios personalizados](https://developers.cloudflare.com/pages/configuration/custom-domains/)
- [Pages · Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
- [Pages · resolución de rutas](https://developers.cloudflare.com/pages/configuration/serving-pages/)
- [Pages · redirecciones](https://developers.cloudflare.com/pages/configuration/redirects/)
- [Pages · cabeceras](https://developers.cloudflare.com/pages/configuration/headers/)
- [Pages · límites](https://developers.cloudflare.com/pages/platform/limits/)
