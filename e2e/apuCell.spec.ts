import { expect, test } from '@playwright/test';

/** Celda APU (Análisis de Precios Unitarios) sobre el fixture mínimo apuCell.html: el padre
 *  real monta UN selector a la vez y aquí la aserción es el FOCO tras Enter/Escape/Tab. El
 *  modo `?volatil` simula que la fila desmonta al cerrar (paginación) y el foco cae al body. */

test.beforeEach(async ({ page }) => {
  await page.goto('/e2e/apuCell.html');
});

test('muestra el APU asignado y el estado vacío sin montar selectores', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'APU de Ítem i1' })).toContainText('A-1');
  await expect(page.getByRole('button', { name: 'APU de Ítem i2' })).toContainText('sin APU');
  await expect(page.getByRole('combobox')).toHaveCount(0);
});

test('Enter monta y enfoca un solo selector', async ({ page }) => {
  await page.getByRole('button', { name: 'APU de Ítem i1' }).press('Enter');
  const selector = page.getByRole('combobox');
  await expect(selector).toHaveCount(1);
  await expect(selector).toBeFocused();
  await expect(page.getByRole('button', { name: 'APU de Ítem i2' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'APU de Ítem i3' })).toBeVisible();
});

test('Escape conserva el valor y devuelve el foco a la fila', async ({ page }) => {
  const fila = page.getByRole('button', { name: 'APU de Ítem i1' });
  await fila.click();
  await expect(page.getByRole('combobox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await expect(fila).toBeFocused();
  await expect(fila).toContainText('A-1');
});

test('Escape permite que la fila salga de la página', async ({ page }) => {
  await page.goto('/e2e/apuCell.html?volatil');
  const fila = page.getByRole('button', { name: 'APU de Ítem i1' });
  await fila.click();
  await expect(page.getByRole('combobox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await expect(fila).toHaveCount(0);
  await expect(page.locator('body')).toBeFocused();
});

test('Tab cierra el selector y enfoca el siguiente control', async ({ page }) => {
  await page.getByRole('button', { name: 'APU de Ítem i3' }).click();
  await expect(page.getByRole('combobox')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Control siguiente' })).toBeFocused();
});

test('elegir un APU guarda su valor y deja el foco fuera de la fila', async ({ page }) => {
  const fila = page.getByRole('button', { name: 'APU de Ítem i2' });
  await fila.click();
  const selector = page.getByRole('combobox');
  await expect(selector).toHaveCount(1);
  await selector.selectOption('a2');
  await expect(selector).toHaveCount(0);
  await expect(fila).toContainText('A-2');
  await expect(fila).not.toBeFocused();
});
