import { expect, test } from '@playwright/test';

/**
 * RECORRIDO DE SOLO LECTURA (H-03): RequireModule real sobre el fixture readOnly.html.
 * Antes, cualquier aviso (vencido, solo lectura) ponía `inert` en TODO el proyecto y el
 * lector ni navegaba ni exportaba. Ahora el proyecto queda navegable y WriteGuard bloquea
 * la edición (ratón y teclado) sin retirar la consulta.
 */

test('lector: navega, exporta y no edita ni con ratón ni con teclado', async ({ page }) => {
  await page.goto('/e2e/readOnly.html?caso=lector');
  await expect(page.getByRole('button', { name: 'Ir a tablas' })).toBeVisible();
  await expect(page.locator('main')).toHaveAttribute('data-puede-editar', 'no');

  // Navegación y exportación (data-lectura) siguen vivas.
  await page.getByRole('button', { name: 'Ir a tablas' }).click();
  await expect(page.getByText('Tablas abiertas')).toBeVisible();
  await page.getByRole('button', { name: 'Exportar' }).click();
  await expect(page.getByText('Exportado')).toBeVisible();

  // Ratón: el botón de edición no dispara.
  await page.getByRole('button', { name: 'Agregar aparato' }).click();
  await expect(page.getByText('Ediciones: 0')).toBeVisible();

  // Teclado: Enter sobre el botón tampoco dispara.
  await page.getByRole('button', { name: 'Agregar aparato' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Ediciones: 0')).toBeVisible();

  // Teclado: escribir en el campo no llega al estado.
  const nombre = page.getByLabel('Nombre');
  await nombre.focus();
  await page.keyboard.type('hola');
  await expect(nombre).toHaveValue('');
  await expect(page.getByText('Nombre: (vacío)')).toBeVisible();
});

test('editor: el mismo contenido sí se edita', async ({ page }) => {
  await page.goto('/e2e/readOnly.html?caso=editor');
  await expect(page.locator('main')).toHaveAttribute('data-puede-editar', 'si');
  await page.getByRole('button', { name: 'Agregar aparato' }).click();
  await expect(page.getByText('Ediciones: 1')).toBeVisible();
  await page.getByLabel('Nombre').fill('hola');
  await expect(page.getByText('Nombre: hola')).toBeVisible();
});

test('titular vencido: consulta el proyecto pero no edita', async ({ page }) => {
  await page.goto('/e2e/readOnly.html?caso=vencido');
  await expect(page.locator('main')).toHaveAttribute('data-puede-editar', 'no');
  // El aviso de vencimiento es visible y el contenido NO está inert (se consulta).
  await expect(page.getByRole('alert')).toContainText('venció');
  await expect(page.getByRole('button', { name: 'Agregar aparato' })).toBeVisible();
  await page.getByRole('button', { name: 'Agregar aparato' }).click();
  await expect(page.getByText('Ediciones: 0')).toBeVisible();
  await page.getByRole('button', { name: 'Exportar' }).click();
  await expect(page.getByText('Exportado')).toBeVisible();
});
