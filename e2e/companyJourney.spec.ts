import { expect, test } from '@playwright/test';

/** Recorrido de EQUIPO sobre el fixture de compra (`?fixture=equipo`): el beforeEach aborta
 *  toda petición fuera del origen local y siembra la sesión falsa; el spec alterna claves
 *  `fixture-e2e-*` (error de lectura de un solo uso, cupo reducido) y dispara `focus` para
 *  forzar la revalidación, como al volver a la pestaña. Ej: cupo=1 → «Sin acceso por cupo». */

test.beforeEach(async ({ page, baseURL }) => {
  const origen = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origen ? route.continue() : route.abort(),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    sessionStorage.setItem('fixture-e2e-sesion', '1');
  });
});

test('el titular recupera el equipo, asigna lectura y ve el efecto de la reducción', async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('fixture-e2e-error-lectura', '1');
  });

  await page.goto('/e2e/purchase.html?fixture=equipo');
  await expect(page.getByRole('alert')).toContainText('No pudimos cargar el equipo.');
  await expect(page.getByText('Aún no hay miembros asignados.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText('Aún no hay miembros asignados.')).toBeVisible();
  await expect(
    page.getByText(/todos tus proyectos de Civil Flow, incluidos los nuevos/),
  ).toBeVisible();
  await expect(page.getByText(/1 de 3 puestos en uso · 2 libres/)).toBeVisible();

  await expect(page.getByRole('radio', { name: 'Solo lectura' })).toBeChecked();
  await page.getByRole('textbox', { name: 'Correo del miembro' }).fill('ana@example.test');
  await page.getByRole('button', { name: 'Asignar puesto' }).click();
  await expect(page.getByText('Puesto asignado con rol solo lectura.')).toBeVisible();
  expect(await page.evaluate(() => window.__e2eAsignacionPuesto)).toEqual({
    p_suscripcion_id: 1,
    p_email: 'ana@example.test',
    p_puede_editar: false,
  });
  await expect(page.getByText(/2 de 3 puestos en uso/)).toBeVisible();
  const rol = page.getByRole('group', { name: /Permiso de ana@example\.test/ });
  await rol.getByRole('radio', { name: 'Editor' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Solo el titular puede administrar este equipo.',
  );
  await expect(rol.getByRole('radio', { name: 'Solo lectura' })).toBeChecked();
  await expect(rol.getByRole('radio', { name: 'Editor' })).not.toBeChecked();

  await page.evaluate(() => {
    sessionStorage.setItem('fixture-e2e-cupo', '1');
    window.dispatchEvent(new Event('focus'));
  });
  await expect(page.getByText('Sin acceso por cupo', { exact: true })).toBeVisible();
  await expect(page.getByText(/quedó sin acceso por cupo desde el 3\/12\/2026/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ampliar puestos' })).toHaveAttribute(
    'href',
    '/pricing?modulo=flow&tipo=ampliacion',
  );
});

test('puede asignar edición y conserva el rol si el servidor rechaza el cambio', async ({
  page,
}) => {
  await page.goto('/e2e/purchase.html?fixture=equipo');
  await page.getByRole('textbox', { name: 'Correo del miembro' }).fill('ana@example.test');
  await page.getByRole('radio', { name: 'Editor' }).click();
  await page.getByRole('button', { name: 'Asignar puesto' }).click();
  const rol = page.getByRole('group', { name: /Permiso de ana@example\.test/ });
  await expect(rol.getByRole('radio', { name: 'Editor' })).toBeChecked();
  expect(await page.evaluate(() => window.__e2eAsignacionPuesto)).toEqual({
    p_suscripcion_id: 1,
    p_email: 'ana@example.test',
    p_puede_editar: true,
  });
  await rol.getByRole('radio', { name: 'Solo lectura' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'Solo el titular puede administrar este equipo.',
  );
  await expect(rol.getByRole('radio', { name: 'Editor' })).toBeChecked();
});
