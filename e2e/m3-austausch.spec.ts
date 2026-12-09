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


test('M3: Abenteuer exportieren, als Kopie importieren, Backup', async ({ page }) => {
  test.setTimeout(120_000);
  await anmelden(page);
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await expect(nav.getByText('Alles abgeglichen')).toBeVisible({ timeout: 20_000 });
  await nav.getByRole('button', { name: /Kein Abenteuer gewählt|Abenteuer/ }).first().click();
  const wechseln = page.getByRole('button', { name: 'Abenteuer wechseln' });
  if (await wechseln.isVisible()) await wechseln.click();

  const hexer = page.getByRole('region', { name: 'Hexerpfade' });
  const zeile = hexer.getByRole('listitem').filter({ hasText: 'Abend 1: Die Prüfung' });
  const [download] = await Promise.all([page.waitForEvent('download'), zeile.getByRole('button', { name: 'Exportieren' }).click()]);
  expect(download.suggestedFilename()).toBe('abend-1-die-prufung.wuerfelchronist.json');
  const pfad = 'e2e/out/abend-1.wuerfelchronist.json';
  await download.saveAs(pfad);
  const inhalt = JSON.parse(require('node:fs').readFileSync(pfad, 'utf8'));
  expect(inhalt.format).toBe('wuerfelchronist');
  expect(inhalt.docs.map((d: { type: string }) => d.type)).toEqual(expect.arrayContaining(['kampagne', 'abenteuer', 'szene', 'nsc', 'quest', 'begegnung', 'held', 'sitzung']));
  expect(inhalt.bibliothek.map((e: { name: string }) => e.name)).toContain('Räuber');

  // Fremde Datei wird abgelehnt
  const importBereich = page.getByRole('region', { name: 'Abenteuer aus Datei importieren' });
  await importBereich.getByLabel('Datei wählen (.wuerfelchronist.json)').setInputFiles({ name: 'falsch.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"foundry"}') });
  await expect(importBereich.getByText('Das ist keine Würfelchronist-Datei (oder eine neuere Version).')).toBeVisible();

  await importBereich.getByLabel('Datei wählen (.wuerfelchronist.json)').setInputFiles(pfad);
  await importBereich.getByLabel('In Kampagne').selectOption({ label: 'Hexerpfade' });
  await importBereich.getByRole('button', { name: 'Importieren' }).click();
  await expect(page.getByRole('heading', { name: 'Abend 1: Die Prüfung' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Szenen' }).getByRole('button', { name: '1 · Das Lager' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Szenen' }).getByRole('button', { name: '1 · Das Lager' }).click();
  await expect(page.locator('.editor-side').getByText('2 · Rotfurt')).toBeVisible();
  await page.getByRole('button', { name: 'Abenteuer wechseln' }).click();
  await expect(hexer.getByRole('listitem').filter({ hasText: 'Abend 1: Die Prüfung' })).toHaveCount(2);

  // Komplett-Backup
  await nav.getByRole('button', { name: 'Einstellungen' }).click();
  const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Backup herunterladen' }).click()]);
  const bpfad = 'e2e/out/backup.wuerfelchronist.json';
  await backup.saveAs(bpfad);
  await page.getByLabel('Backup einspielen (.wuerfelchronist.json)').setInputFiles(bpfad);
  await expect(page.getByText(/„Würfelchronist Backup .*“ vom .*: \d+ Einträge\./)).toBeVisible();
  await page.getByRole('button', { name: 'Einspielen', exact: true }).click();
  await expect(page.getByText(/Eingespielt: 0 Einträge, \d+ schon vorhanden und übersprungen\./)).toBeVisible();
});
