import { expect, test, type Page } from '@playwright/test';

const BASE = process.env.SLZ_URL ?? 'http://127.0.0.1:3000';

async function anmelden(page: Page) {
  await page.goto(BASE);
  const setup = page.getByRole('heading', { name: 'SL-Zentrale einrichten' });
  const login = page.getByLabel('Benutzername');
  await expect(setup.or(page.getByRole('heading', { name: 'Anmelden' }))).toBeVisible();
  if (await setup.isVisible()) {
    await login.fill('galak');
    await page.getByLabel('Anzeigename').fill('Galak');
    await page.getByLabel('Passwort').fill('geheim-1234');
    await page.getByRole('button', { name: /Einrichten|Konto anlegen/ }).click();
  } else {
    await login.fill('galak');
    await page.getByLabel('Passwort').fill('geheim-1234');
    await page.getByRole('button', { name: 'Anmelden' }).click();
  }
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
}


test('M3: D&D-Helden eintragen und importieren, am Tisch nutzen', async ({ page }) => {
  test.setTimeout(120_000);
  await anmelden(page);
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });

  // Import aus D&D-Beyond-Datei
  await nav.getByRole('button', { name: 'Helden' }).click();
  await page.getByLabel('oder JSON-Datei von D&D Beyond').setInputFiles('e2e/fixtures/dndbeyond-bobby.json');
  await expect(page.getByText(/„Bobby“ importiert\. Bitte RK mit D&D Beyond vergleichen/)).toBeVisible();
  const bobby = page.getByRole('article', { name: 'Bobby' });
  await expect(bobby.getByText('Stufe 1 · Übungsbonus +2 · Initiative +2 · Passive Wahrnehmung 11')).toBeVisible();

  // Held von Hand
  await page.getByRole('button', { name: '+ D&D-Held anlegen' }).click();
  const neu = page.getByRole('article', { name: 'Neuer Held' });
  await neu.getByLabel('Name', { exact: true }).fill('Mira');
  const mira = page.getByRole('article', { name: 'Mira' });
  await mira.getByLabel('Klasse 1').fill('Rogue');
  await mira.getByLabel('Stufe 1').fill('5');
  await mira.getByLabel('Geschicklichkeit').fill('17');
  await mira.getByLabel('TP max').fill('38');
  await mira.getByLabel('RK', { exact: true }).fill('15');
  await mira.getByLabel('Heimlichkeit').selectOption('experte');
  await mira.getByLabel('Wahrnehmung').selectOption('geuebt');
  await expect(mira.getByText('Stufe 5 · Übungsbonus +3 · Initiative +3 · Passive Wahrnehmung 13')).toBeVisible();
  await mira.getByLabel('Stärke').fill('22');
  await expect(mira.getByText(/STR über 20/)).toBeVisible();
  await mira.getByLabel('Stärke').fill('8');
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();
  await page.screenshot({ path: 'e2e/out/m3-dnd-held.png', fullPage: true });

  // Abenteuer mit beiden Helden
  await nav.getByRole('button', { name: /Kein Abenteuer gewählt|Abenteuer/ }).first().click();
  const wechseln = page.getByRole('button', { name: 'Abenteuer wechseln' });
  if (await wechseln.isVisible()) await wechseln.click();
  await page.getByLabel('Neue Kampagne').fill('Schwertküste');
  await page.getByLabel('Regelsystem').selectOption('dnd2024');
  await page.getByRole('button', { name: 'Anlegen' }).first().click();
  const k = page.getByRole('region', { name: 'Schwertküste' });
  await k.getByLabel('Neues Abenteuer').fill('Nebel über Phandalin');
  await k.getByRole('button', { name: 'Anlegen' }).click();
  await page.getByRole('tab', { name: 'Einstellungen' }).click();
  await page.getByRole('checkbox', { name: 'Mira' }).check();
  await page.getByRole('checkbox', { name: 'Bobby' }).check();
  await page.getByRole('tab', { name: 'Szenen' }).click();
  await page.getByRole('button', { name: '+ Szene anlegen' }).click();
  await page.getByLabel('Titel').fill('Der Wachposten');
  await page.getByLabel('Art').selectOption('fertigkeit');
  await page.getByRole('combobox', { name: 'Fertigkeit', exact: true }).selectOption('stealth');
  await page.getByRole('spinbutton', { name: 'SG' }).fill('15');
  await page.getByRole('button', { name: 'Probe hinzufügen' }).click();
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();

  // Am Tisch: Bonus kommt vom Helden
  await nav.getByRole('button', { name: 'Spieltisch' }).click();
  await page.getByRole('button', { name: 'Spielabend beginnen' }).click();
  await page.getByRole('button', { name: /Heimlichkeit · DEX · SG 15/ }).click();
  await page.getByRole('combobox', { name: 'Held', exact: true }).selectOption({ label: 'Mira' });
  await expect(page.getByRole('spinbutton', { name: 'Bonus' })).toHaveValue('9');
  await page.getByLabel('Wurf 1').fill('6');
  await expect(page.locator('.probe-ergebnis')).toContainText('Gesamt 15 · Erfolg');

  const kampf = page.locator('aside.kampf');
  await kampf.getByRole('button', { name: 'Kampf beginnen' }).click();
  await expect(kampf.getByText('TP 38/38 · RK 15')).toBeVisible();
  await expect(kampf.getByText('TP 16/16 · RK 14')).toBeVisible();
  await page.screenshot({ path: 'e2e/out/m3-dnd-spieltisch.png', fullPage: true });
});
