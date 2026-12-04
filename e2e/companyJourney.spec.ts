import { expect, test } from '@playwright/test';

test('el titular recupera el equipo, asigna lectura y ve el efecto de la reducción', async ({
  page,
  baseURL,
}) => {
  const origen = new URL(baseURL!).origin;
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origen ? route.continue() : route.abort(),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    sessionStorage.setItem('fixture-e2e-sesion', '1');
    sessionStorage.setItem('fixture-e2e-error-lectura', '1');
  });

  await page.goto('/e2e/purchase.html?fixture=equipo');
  await expect(page.getByRole('alert')).toContainText('No pudimos cargar el equipo.');
  await expect(page.getByText('Aún no hay miembros asignados.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByText('Aún no hay miembros asignados.')).toBeVisible();

  await expect(page.getByRole('radio', { name: 'Solo lectura' })).toBeChecked();
  await page.getByRole('textbox', { name: 'Correo del miembro' }).fill('ana@example.test');
  await page.getByRole('button', { name: 'Asignar puesto' }).click();
  await expect(page.getByText('Puesto asignado con rol solo lectura.')).toBeVisible();
  await expect(page.getByText(/2 de 3 puestos en uso/)).toBeVisible();
  const rol = page.getByRole('checkbox', { name: /puede editar/i });
  await rol.click();
  await expect(page.getByRole('alert')).toContainText(
    'Solo el titular puede administrar este equipo.',
  );
  await expect(rol).not.toBeChecked();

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
