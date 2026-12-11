import { bereichOeffnen } from './abenteuer-kontext';
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { austauschVorlage } from './fixtures/austausch';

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
  await expect(page.getByText('Alles abgeglichen')).toBeVisible({ timeout: 20_000 });
  await bereichOeffnen(page, 'Kampagnen & Abenteuer');
  const kampagnenName = `Austauschprüfung ${crypto.randomUUID().slice(0, 8)}`;
  const vorlage = austauschVorlage(kampagnenName);
  const importBereich = page.getByRole('region', { name: 'Abenteuer aus Datei importieren' });
  await importBereich.getByLabel('Datei wählen (.wuerfelchronist.json)').setInputFiles({ name: 'vorlage.wuerfelchronist.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(vorlage)) });
  await importBereich.getByRole('button', { name: 'Importieren', exact: true }).click();
  await expect(page.getByRole('heading', { name: vorlage.titel, exact: true, level: 1 })).toBeVisible();
  await bereichOeffnen(page, 'Kampagnen & Abenteuer');

  const kampagne = page.getByRole('region', { name: kampagnenName, exact: true });
  const zeile = kampagne.getByRole('listitem').filter({ hasText: vorlage.titel });
  const [download] = await Promise.all([page.waitForEvent('download'), zeile.getByRole('button', { name: 'Exportieren' }).click()]);
  expect(download.suggestedFilename()).toBe('der-spuk-von-wolfsfurt.wuerfelchronist.json');
  const pfad = test.info().outputPath('abenteuer.wuerfelchronist.json');
  await download.saveAs(pfad);
  const inhalt = JSON.parse(readFileSync(pfad, 'utf8'));
  expect(inhalt.format).toBe('wuerfelchronist');
  expect(inhalt.docs.map((d: { type: string }) => d.type)).toEqual(expect.arrayContaining(['kampagne', 'abenteuer', 'szene', 'nsc', 'quest', 'begegnung', 'held', 'sitzung']));
  expect(inhalt.docs).toHaveLength(vorlage.docs.length);
  expect(inhalt.bibliothek.map((e: { name: string }) => e.name)).toEqual(expect.arrayContaining(vorlage.bibliothek.map((e) => e.name)));

  // Fremde Datei wird abgelehnt
  await importBereich.getByLabel('Datei wählen (.wuerfelchronist.json)').setInputFiles({ name: 'falsch.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"foundry"}') });
  await expect(importBereich.getByText('Das ist keine Würfelchronist-Datei (oder eine neuere Version).')).toBeVisible();

  await importBereich.getByLabel('Datei wählen (.wuerfelchronist.json)').setInputFiles(pfad);
  await importBereich.getByLabel('In Kampagne').selectOption({ label: kampagnenName });
  await importBereich.getByRole('button', { name: 'Importieren' }).click();
  await expect(page.getByRole('heading', { name: vorlage.titel, exact: true, level: 1 })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Szenen' }).getByRole('button', { name: '1 · Ankunft in Wolfsfurt' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Szenen' }).getByRole('button', { name: '1 · Ankunft in Wolfsfurt' }).click();
  await expect(page.locator('.editor-side').getByText('2 · Die Mühle am Bach')).toBeVisible();
  await page.getByRole('button', { name: 'Abenteuer wechseln' }).click();
  await expect(kampagne.getByRole('listitem').filter({ hasText: vorlage.titel })).toHaveCount(2);

  // Komplett-Backup
  await bereichOeffnen(page, 'Einstellungen');
  const [backup] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Backup herunterladen' }).click()]);
  const bpfad = test.info().outputPath('backup.wuerfelchronist.json');
  await backup.saveAs(bpfad);
  await page.getByLabel('Backup einspielen (.wuerfelchronist.json)').setInputFiles(bpfad);
  await expect(page.getByText(/„Würfelchronist Backup .*“ vom .*: \d+ Einträge\./)).toBeVisible();
  await page.getByRole('button', { name: 'Einspielen', exact: true }).click();
  await expect(page.getByText(/Eingespielt: 0 Einträge, \d+ schon vorhanden und übersprungen\./)).toBeVisible();
});
