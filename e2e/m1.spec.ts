import { abenteuerAnlegen, bereichOeffnen } from './abenteuer-kontext';
import { expect, test } from '@playwright/test';

const BASE = process.env.WUERFELCHRONIST_URL ?? 'http://127.0.0.1:3000';

test('M1: Einrichtung, Bibliothek, Werteblock mit SL-Entscheid, Theme', async ({ page }) => {
  await page.goto(BASE);
  await expect(page.getByRole('heading', { name: 'Einrichten' })).toBeVisible();
  await page.getByLabel('Benutzername').fill('galak');
  await page.getByLabel('Anzeigename').fill('Galak');
  await page.getByLabel('Passwort').fill('geheim-1234');
  await page.getByRole('button', { name: 'Konto anlegen' }).click();

  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await expect(nav.getByRole('link', { name: 'Kampagnen & Abenteuer', exact: true })).toBeVisible();
  for (const name of ['Bibliothek', 'Helden', 'Begegnungen', 'Spieltisch', 'Logbuch', 'Würfelkamera']) await expect(nav.getByRole('link', { name, exact: true, includeHidden: true })).toHaveCount(0);
  await abenteuerAnlegen(page, 'M1 D&D', 'dnd2024', 'Regeltest D&D');
  await bereichOeffnen(page, 'Bibliothek');
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Suchen …' }).fill('goblin');
  await page.getByRole('button', { name: 'Goblin Warrior', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Goblin Warrior', exact: true })).toBeVisible();
  await expect(page.getByText('Geprüft')).toBeVisible();
  await page.screenshot({ path: 'e2e/out/bibliothek-dnd.png', fullPage: true });

  await abenteuerAnlegen(page, 'M1 DSA', 'dsa5', 'Regeltest DSA');
  await bereichOeffnen(page, 'Bibliothek');
  await expect(page.getByRole('option', { name: 'Klassen', exact: true })).toHaveCount(0);
  await expect(page.getByRole('option', { name: 'Liturgien', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Werteblock einfügen' }).click();
  await page.getByLabel('Kopierter Text').fill('Ilka, die Mittagsfrau\nLeP 22 AsP 34\nSichel: AT 14 TP 1W6+3\nZauber: Horriphobus 10, Duplicatus 10\nTypus: Geist (niederer)');
  await page.getByRole('button', { name: 'Werte erkennen' }).click();
  await expect(page.getByText(/INI fehlt/)).toBeVisible();
  await page.getByLabel('Quelle (Buch oder Webseite)').fill('Abend 1, NSCs und Monster');
  await page.getByLabel('Begründung').fill('Werte laut Abenteuer');
  await page.getByRole('button', { name: 'Mit SL-Entscheid speichern' }).click();
  await expect(page.getByText('Gespeichert.')).toBeVisible();
  await expect(page.getByLabel('Suche', { exact: false }).first()).toHaveValue('');
  await expect(page.getByText(/\d+ SL-Entscheide/).first()).toBeVisible();
  await expect(page.getByText('1 Treffer')).toBeVisible();
  await page.screenshot({ path: 'e2e/out/werteblock-dsa5.png', fullPage: true });

  await page.getByRole('combobox', { name: 'Kategorie', exact: true }).selectOption('zauber');
  await page.getByRole('searchbox').fill('adlerauge');
  await page.getByRole('button', { name: /Adlerauge/ }).first().click();
  await expect(page.getByText('KL/IN/FF')).toBeVisible();
  await expect(page.getByText('Elfen, Druiden')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Wirkung' })).toBeVisible();
  await page.screenshot({ path: 'e2e/out/dsa5-zauber.png', fullPage: true });

  await page.getByRole('combobox', { name: 'Kategorie', exact: true }).selectOption('waffe');
  await page.getByRole('searchbox').fill('dolch');
  await expect(page.getByRole('button', { name: /^Dolch/ }).first()).toHaveText('Dolch');
  await page.getByRole('button', { name: /^Dolch/ }).first().click();
  await expect(page.getByText('1W6+1')).toBeVisible();
  await page.screenshot({ path: 'e2e/out/dsa5-waffe.png', fullPage: true });

  await bereichOeffnen(page, 'Helden');
  await expect(page.getByText(/Noch keine Helden/)).toBeVisible();
  await page.getByLabel('Aus Optolith importieren').setInputFiles('e2e/fixtures/optolith-held.json');
  await expect(page.getByText('„TEst“ importiert.')).toBeVisible();
  await expect(page.getByText('Menschen (Thorwaler) · Thorwaler · Söldner – Leichtgerüsteter')).toBeVisible();
  await expect(page.getByText('Partisanenkampf', { exact: false })).toBeVisible();
  await page.screenshot({ path: 'e2e/out/held-optolith.png', fullPage: true });
  // Zweiter Import desselben Helden aktualisiert statt zu verdoppeln
  await page.getByLabel('Aus Optolith importieren').setInputFiles('e2e/fixtures/optolith-held.json');
  await expect(page.getByText('„TEst“ aktualisiert.')).toBeVisible();
  await expect(page.locator('.hero-list li')).toHaveCount(1);

  await bereichOeffnen(page, 'Kampagnen & Abenteuer');
  await page.getByRole('button', { name: 'Abenteuer schließen', exact: true }).click();
  for (const name of ['Bibliothek', 'Helden', 'Begegnungen', 'Spieltisch', 'Logbuch', 'Würfelkamera']) await expect(nav.getByRole('link', { name, exact: true, includeHidden: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Kampagnen und Abenteuer' })).toBeVisible();
  await bereichOeffnen(page, 'Einstellungen');
  await page.getByRole('radio', { name: /Abendlicht/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'duester');
  await expect(page.getByText('Aktuell angezeigt:', { exact: false })).toContainText('Abendlicht');
  await page.screenshot({ path: 'e2e/out/einstellungen-abendlicht.png', fullPage: true });
});
