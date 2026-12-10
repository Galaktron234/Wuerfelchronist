import { bereichOeffnen } from './abenteuer-kontext';
import { expect, test, type Page } from '@playwright/test';

const BASE = process.env.WUERFELCHRONIST_URL ?? 'http://127.0.0.1:3000';

async function anmelden(page: Page) {
  await page.goto(BASE);
  const setup = page.getByRole('heading', { name: 'Einrichten' });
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


test('M3: Konflikt zwischen zwei Geräten sichtbar machen und lösen', async ({ browser }) => {
  test.setTimeout(120_000);
  const laptop = await (await browser.newContext()).newPage();
  const tablet = await (await browser.newContext()).newPage();
  await anmelden(laptop);
  const navL = laptop.getByRole('navigation', { name: 'Hauptnavigation' });

  await bereichOeffnen(laptop, 'Kampagnen & Abenteuer');
  const wechseln = laptop.getByRole('button', { name: 'Abenteuer wechseln' });
  if (await wechseln.isVisible()) await wechseln.click();
  await laptop.getByRole('button', { name: 'Neue Kampagne', exact: true }).click();
  await laptop.getByLabel('Neue Kampagne').fill('Konfliktprobe');
  await laptop.getByRole('button', { name: 'Anlegen' }).first().click();
  await laptop.getByRole('region', { name: 'Konfliktprobe' }).getByRole('button', { name: 'Neues Abenteuer', exact: true }).click();
  await laptop.getByRole('region', { name: 'Konfliktprobe' }).getByLabel('Neues Abenteuer').fill('Zwei Geräte');
  await laptop.getByRole('region', { name: 'Konfliktprobe' }).getByRole('button', { name: 'Anlegen' }).click();
  await laptop.getByRole('tab', { name: 'Quests' }).click();
  await laptop.getByRole('button', { name: '+ Quest anlegen' }).click();
  await laptop.getByLabel('Titel').fill('Der Schlüssel');
  await expect(laptop.getByText('Automatisch gespeichert')).toBeVisible();
  await expect(laptop.getByText('Alles abgeglichen')).toBeVisible({ timeout: 20_000 });

  // Tablet holt den Stand und öffnet dieselbe Quest
  await anmelden(tablet);
  const navT = tablet.getByRole('navigation', { name: 'Hauptnavigation' });
  await bereichOeffnen(tablet, 'Kampagnen & Abenteuer');
  const region = tablet.getByRole('region', { name: 'Konfliktprobe' });
  await region.getByRole('listitem').filter({ hasText: 'Zwei Geräte' }).getByRole('button', { name: 'Öffnen' }).click();
  await tablet.getByRole('tab', { name: 'Quests' }).click();
  await tablet.getByRole('button', { name: 'Der Schlüssel' }).click();
  await expect(tablet.getByLabel('Titel')).toHaveValue('Der Schlüssel');

  // Beide offline ändern
  await laptop.context().setOffline(true);
  await tablet.context().setOffline(true);
  await laptop.getByLabel('Titel').fill('Der goldene Schlüssel');
  await tablet.getByLabel('Titel').fill('Der rostige Schlüssel');
  await expect(laptop.getByText('Automatisch gespeichert')).toBeVisible();
  await expect(tablet.getByText('Automatisch gespeichert')).toBeVisible();

  await laptop.context().setOffline(false);
  await expect(laptop.getByText('Alles abgeglichen')).toBeVisible({ timeout: 20_000 });
  await tablet.context().setOffline(false);
  const knopf = tablet.getByRole('button', { name: '1 Konflikt(e) lösen' });
  await expect(knopf).toBeVisible({ timeout: 20_000 });
  await knopf.click();
  const dialog = tablet.getByRole('dialog', { name: 'Abgleich-Konflikte' });
  await expect(dialog.getByRole('cell', { name: 'Der rostige Schlüssel' })).toBeVisible();
  await expect(dialog.getByRole('cell', { name: 'Der goldene Schlüssel' })).toBeVisible();
  await tablet.screenshot({ path: 'e2e/out/m3-konflikt.png' });
  await dialog.getByRole('button', { name: 'Beide behalten' }).click();
  await expect(dialog.getByText('Keine Konflikte. Alles ist abgeglichen.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Schließen' }).click();
  await expect(tablet.getByRole('navigation', { name: 'Quests' }).getByRole('button', { name: 'Der rostige Schlüssel (Kopie)' })).toBeVisible();
  await expect(tablet.getByRole('navigation', { name: 'Quests' }).getByRole('button', { name: 'Der goldene Schlüssel' })).toBeVisible();
  await expect(tablet.getByText('Alles abgeglichen')).toBeVisible({ timeout: 20_000 });

  // Laptop bekommt die Kopie beim nächsten Abgleich
  await laptop.reload();
  await bereichOeffnen(laptop, 'Vorbereitung');
  await laptop.getByRole('tab', { name: 'Quests' }).click();
  await expect(laptop.getByRole('navigation', { name: 'Quests' }).getByRole('button', { name: 'Der rostige Schlüssel (Kopie)' })).toBeVisible({ timeout: 20_000 });
});
