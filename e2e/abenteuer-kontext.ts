import { expect, type Page } from '@playwright/test';

export async function bereichOeffnen(page: Page, name: string) {
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await expect(nav).toBeVisible();
  const target = nav.getByRole('button', { name, exact: true, includeHidden: true });
  await target.waitFor({ state: 'attached' });
  const menu = nav.getByRole('button', { name: 'Bereiche', exact: true });
  if (await menu.isVisible() && await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
  if (!await target.isVisible()) {
    const preparation = nav.locator('details.nav-preparation');
    if (await preparation.isVisible() && await preparation.getAttribute('open') === null) await preparation.locator('summary').click();
  }
  await target.click();
}

export async function abenteuerAnlegen(page: Page, kampagne: string, system: 'dsa5' | 'dnd2024', titel: string) {
  await bereichOeffnen(page, 'Kampagnen & Abenteuer');
  await page.getByRole('button', { name: 'Neue Kampagne', exact: true }).click();
  await page.getByLabel('Neue Kampagne').fill(kampagne);
  await page.getByLabel('Regelsystem').selectOption(system);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).first().click();
  const k = page.getByRole('region', { name: kampagne });
  await k.getByRole('button', { name: 'Neues Abenteuer', exact: true }).click();
  await k.getByLabel('Neues Abenteuer').fill(titel);
  await k.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('heading', { name: titel, exact: true })).toBeVisible();
}
