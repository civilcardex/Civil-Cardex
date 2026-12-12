import { expect, test } from '@playwright/test';

/** En tableta (820×620), cada red activa desplaza SOLO su hoja: la barra inferior «Redes
 *  activas» queda fija. La siembra va en addInitScript (proyecto activo, redes y tour
 *  visto) y el desbordamiento se fuerza con 60 filas sintéticas en el DOM, sin guardar.
 *  Ej: `civilflow_trazos_bomba-prueba` se siembra al llegar a la red de bomba. */

test.use({ viewport: { width: 820, height: 620 }, hasTouch: true });

test('en tableta la sección desplaza las filas sin mover la barra de redes', async ({
  page,
  baseURL,
  browserName,
}) => {
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  await page.addInitScript(() => {
    localStorage.setItem('civilflow_active_proyecto_id', 'c1a00000-1111-4111-8111-000000000001');
    localStorage.setItem(
      'civilflow_active_nets',
      JSON.stringify(['san', 'll', 'af', 'ac', 'gas', 'rci', 'bom', 'ep']),
    );
    localStorage.setItem('cardex_tour_cf_tab_redes', '1');
    sessionStorage.setItem(
      'fixture-cf-proyecto',
      JSON.stringify({
        proyecto_general: { nombre: 'Prueba de tablas', pais: 'Colombia', uso: 'Residencial' },
      }),
    );
  });
  await page.goto('/e2e/tablet.html?cf-setup=1&redes-scroll=1');
  const footer = page.getByRole('navigation', { name: 'Redes activas' });
  const chips = page.getByRole('group', { name: 'Redes', exact: true });
  await expect(footer).toBeInViewport({ ratio: 0.99 });
  const footerTop = (await footer.boundingBox())!.y;
  const touch = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;

  for (const [red, nav, label] of [
    ['Sanitaria', 'Cálculo de unidades de descarga', 'Cálculo de unidades de descarga'],
    ['Aguas lluvias', 'Chequeo bajantes', 'Chequeo de bajantes de aguas lluvias'],
    ['Agua fría', 'Diseño de red agua fría', 'Diseño de red agua fría'],
    ['Agua caliente', 'Diseño de red agua caliente', 'Diseño de red agua caliente'],
    ['Gas', 'Diseño de red', 'Diseño de red de gas'],
    ['Contra incendio', 'Hidráulica', 'Tabla de ramales del piso'],
    ['Bomba aguas residuales', '1. Datos de entrada', '1. Datos de entrada — B-01'],
    ['Equipo presión', '', '1. Caudales de diseño'],
  ]) {
    if (red === 'Bomba aguas residuales') {
      await page.evaluate(() => {
        localStorage.setItem(
          'civilflow_trazos_bomba-prueba',
          JSON.stringify({
            bajantes: [{ id: 'bomba-1', code: 'B-01', tipo: 'bomba', net: 'san' }],
          }),
        );
      });
    }
    const chip = chips.getByRole('button', { name: red, exact: true });
    await chip.tap();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    if (nav) await page.getByRole('button', { name: nav, exact: true }).tap();
    const region = page.getByRole('region', { name: label, exact: true });
    const table = region.getByRole('table').first();
    await expect(table).toBeVisible();
    // Sintético: fuerza el desbordamiento sin modificar proyectos, cálculos ni guardado.
    await table.evaluate((node) => {
      const tbody = (node as HTMLTableElement).tBodies[0];
      for (let i = 0; i < 60; i++) {
        tbody.insertRow().insertCell().textContent = `Fila de prueba ${i + 1}`;
      }
    });
    const sheet = region.locator('xpath=ancestor::*[contains(@class,"cf-network-sheet")][1]');
    expect(
      await region.evaluate((el) => el.scrollHeight - el.clientHeight),
      red,
    ).toBeLessThanOrEqual(1);
    const lastRow = table.getByRole('row').filter({ hasText: 'Fila de prueba 60' });
    await lastRow.scrollIntoViewIfNeeded();
    await expect(lastRow).toBeInViewport();
    expect(await region.evaluate((el) => el.scrollTop), red).toBe(0);
    expect(await sheet.evaluate((el) => el.scrollTop), red).toBeGreaterThan(0);
    await expect(footer).toBeInViewport({ ratio: 0.99 });
    expect((await footer.boundingBox())!.y).toBe(footerTop);
    if (red === 'Agua fría') {
      expect(await region.evaluate((el) => el.scrollWidth)).toBeGreaterThan(
        await region.evaluate((el) => el.clientWidth),
      );
      await region.evaluate((el) => (el.scrollLeft = el.scrollWidth));
      expect(await region.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    }
    if (touch && red === 'Equipo presión') {
      // El gesto queda al final para que su inercia no absorba el toque de otra pestaña.
      const firstRow = table.getByRole('row').first();
      await firstRow.scrollIntoViewIfNeeded();
      const box = (await firstRow.boundingBox())!;
      const x = Math.round((Math.max(0, box.x) + Math.min(820, box.x + box.width)) / 2);
      const y = Math.min(footerTop - 10, Math.ceil(box.y + box.height + 30));
      const sheetTop = await sheet.evaluate((el) => el.scrollTop);
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (const delta of [20, 40, 60, 80, 100]) {
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x, y: y - delta }],
        });
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(() => sheet.evaluate((el) => el.scrollTop)).toBeGreaterThan(sheetTop);
      await expect(footer).toBeInViewport({ ratio: 0.99 });
    }
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(820);
});
