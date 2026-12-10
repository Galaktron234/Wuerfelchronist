import { expect, type Page } from '@playwright/test';

export async function abenteuerAnlegen(page: Page, kampagne: string, system: 'dsa5' | 'dnd2024', titel: string) {
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Kampagnen & Abenteuer', exact: true }).click();
  await page.getByLabel('Neue Kampagne').fill(kampagne);
  await page.getByLabel('Regelsystem').selectOption(system);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).first().click();
  const k = page.getByRole('region', { name: kampagne });
  await k.getByLabel('Neues Abenteuer').fill(titel);
  await k.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('heading', { name: titel, exact: true })).toBeVisible();
}
