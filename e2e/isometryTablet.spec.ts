import { expect, test } from '@playwright/test';

/** Isometría táctil sobre isometry.html, en dos escenas: (1) un driver WebGL que NO activa
 *  la comparación de texturas de profundidad —se simula parcheando texParameteri antes de
 *  cargar la app— no debe emitir errores GL ni dejar el lienzo en blanco; (2) gestos de
 *  tableta por CDP (giro, pellizco, cancelación) a 744×1133 y 1180×820. Solo red local. */

test('Aparatos dibuja con sombras sin comparación de profundidad del driver', async ({
  page,
  baseURL,
}) => {
  const erroresGL: string[] = [];
  page.on('console', (msg) => {
    if (/GL_INVALID_OPERATION|Mismatch between texture format and sampler type/.test(msg.text())) {
      erroresGL.push(msg.text());
    }
  });
  const local = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === local ? route.continue() : route.abort(),
  );
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const texParameteri = proto.texParameteri;
    // Simula un driver que no activa el modo de comparación de texturas de profundidad.
    proto.texParameteri = function (target, pname, param) {
      if (pname !== this.TEXTURE_COMPARE_MODE || param !== this.COMPARE_REF_TO_TEXTURE) {
        texParameteri.call(this, target, pname, param);
      }
    };
  });
  await page.goto('/e2e/isometry.html?aparatos', { waitUntil: 'commit' });
  await expect(page.getByText(/Seleccione un aparato/)).toBeVisible({ timeout: 45_000 });
  const selector = page.getByLabel('Aparato:', { exact: true });
  const canvas = page.locator('[data-tour="iso-canvas"] canvas').first();
  let cuadroAnterior = '';
  for (const id of ['1', '5']) {
    await selector.selectOption(id);
    let cuadro = '';
    await expect
      .poll(async () => {
        cuadro = await canvas.evaluate((el: HTMLCanvasElement) => {
          const gl = el.getContext('webgl2');
          if (!gl || gl.isContextLost()) return '';
          const ancho = gl.drawingBufferWidth;
          const alto = gl.drawingBufferHeight;
          const pixels = new Uint8Array(ancho * alto * 4);
          gl.readPixels(0, 0, ancho, alto, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          for (let i = 4; i < pixels.length; i += 4) {
            if (
              pixels[i] !== pixels[0] ||
              pixels[i + 1] !== pixels[1] ||
              pixels[i + 2] !== pixels[2]
            ) {
              return el.toDataURL();
            }
          }
          return '';
        });
        return cuadro !== '' && cuadro !== cuadroAnterior;
      })
      .toBe(true);
    cuadroAnterior = cuadro;
  }
  expect(erroresGL).toEqual([]);
});

for (const [width, height] of [
  [744, 1133],
  [1180, 820],
]) {
  test.describe(`Isometría táctil ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    test('panel a demanda, giro, pellizco y recuperación tras cancelar', async ({
      page,
      baseURL,
    }) => {
      const local = new URL(baseURL!).origin;
      await page.route('**/*', (route) =>
        new URL(route.request().url()).origin === local ? route.continue() : route.abort(),
      );
      await page.goto('/e2e/isometry.html', { waitUntil: 'commit' });
      const canvas = page.locator('canvas.iso-gesture-canvas');
      await expect(canvas).toBeVisible({ timeout: 30_000 });
      await expect(page.locator('.iso-loading-overlay')).toHaveCount(0);
      const tramos = page.getByRole('button', { name: 'Tramos', exact: true });
      const sidebar = page.locator('.iso-network-sidebar');
      await expect(sidebar).toBeHidden();
      await tramos.tap();
      await expect(sidebar).toBeVisible();
      await tramos.tap();
      await expect(sidebar).toBeHidden();

      const box = (await canvas.boundingBox())!;
      expect(box.width).toBeGreaterThan(width * 0.9);
      expect(box.height).toBeGreaterThan(height * 0.5);
      const cdp = await page.context().newCDPSession(page);
      const centro = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      const a = { x: centro.x - 35, y: centro.y, id: 1 };
      const b = { x: centro.x + 35, y: centro.y, id: 2 };
      const giro = page.getByLabel('Giro horizontal');
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ ...a, x: a.x + 63, y: a.y + 15 }],
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect(giro).not.toHaveValue('45');
      await expect(page.locator('#iso-rotx + span')).toHaveText(/^-?\d+°$/);
      await expect(page.locator('#iso-rotz + span')).toHaveText(/^\d+°$/);

      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a, b] });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          { ...a, x: a.x - 25 },
          { ...b, x: b.x + 25 },
        ],
      });
      const zoom = page.getByRole('slider', { name: /Zoom/ });
      await expect.poll(async () => Number(await zoom.inputValue())).toBeGreaterThan(100);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      await expect(canvas).toHaveCSS('cursor', 'grab');
      await page.getByRole('button', { name: 'Alejar' }).tap();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await cdp.detach();
    });
  });
}
