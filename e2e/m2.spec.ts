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

test('M2: Abenteuer vorbereiten und am Tisch leiten (DSA5)', async ({ page }) => {
  test.setTimeout(120_000);
  await anmelden(page);
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });

  // Held und Gegner bereitstellen
  await nav.getByRole('button', { name: 'Helden' }).click();
  await page.getByLabel('Aus Optolith importieren').setInputFiles('e2e/fixtures/optolith-held.json');
  await expect(page.getByText(/„TEst“ (importiert|aktualisiert)\./)).toBeVisible();

  await nav.getByRole('button', { name: 'Bibliothek' }).click();
  await page.getByRole('button', { name: 'DSA5' }).click();
  await page.getByRole('button', { name: 'Werteblock einfügen' }).click();
  await page.getByLabel('Kopierter Text').fill('Räuber\nMU 12 KL 10 IN 12 CH 10 FF 12 GE 13 KO 12 KK 13\nLeP 30 AsP – KaP – INI 13+1W6\nVW 6 SK 1 ZK 1 GS 8\nSäbel: AT 13 PA 7 TP 1W6+3 RW mittel\nRS/BE 1/0\nTypus: Kulturschaffender');
  await page.getByRole('button', { name: 'Werte erkennen' }).click();
  await page.getByLabel('Quelle (Buch oder Webseite)').fill('Regelwiki: Räuber');
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText('Gespeichert.')).toBeVisible();

  // Kampagne und Abenteuer
  await nav.getByRole('button', { name: /Kein Abenteuer gewählt|Abenteuer/ }).first().click();
  await page.getByLabel('Neue Kampagne').fill('Hexerpfade');
  await page.getByRole('button', { name: 'Anlegen' }).first().click();
  const kampagne = page.getByRole('region', { name: 'Hexerpfade' });
  await kampagne.getByLabel('Neues Abenteuer').fill('Abend 1: Die Prüfung');
  await kampagne.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('heading', { name: 'Abend 1: Die Prüfung' })).toBeVisible();
  await expect(nav.getByText('Hexerpfade · DSA5')).toBeVisible();

  // Einstellungen: Held zuordnen, Theme wählen
  await page.getByRole('tab', { name: 'Einstellungen' }).click();
  await page.getByRole('checkbox', { name: 'TEst' }).check();
  await page.getByRole('radio', { name: /Finsterwald/ }).check();
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();

  // Szenen
  await page.getByRole('tab', { name: 'Szenen' }).click();
  await page.getByRole('button', { name: '+ Szene anlegen' }).click();
  await page.getByLabel('Titel').fill('Das Lager');
  await page.getByLabel('Ort', { exact: true }).fill('Lager am Fluss');
  await page.getByLabel('Vorlesetext').fill('Der Regen trommelt auf die Planen. Ein Bote mit nassem Mantel tritt ans Feuer.');
  await page.getByLabel('Was passiert').fill('@Bogdan bittet die Helden um Hilfe.');
  await page.getByRole('searchbox', { name: 'Talent' }).fill('Sinnessch');
  await page.getByRole('option', { name: /Sinnesschärfe/ }).getByRole('button').click();
  await page.getByLabel('Mod.', { exact: true }).fill('-1');
  await page.getByRole('button', { name: 'Probe hinzufügen' }).click();
  await expect(page.getByText(/Sinnesschärfe · KL\/IN\/IN/)).toBeVisible();
  await page.getByLabel('Geheim · nur SL').fill('Der Bote lügt über seinen Auftraggeber.');

  await page.getByRole('button', { name: '+ Szene anlegen' }).click();
  await page.getByLabel('Titel').fill('Rotfurt');
  await page.getByLabel('Letzte Szene (braucht keinen Ausgang)').check();
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();
  // Szene 1 führt automatisch zu Szene 2
  await page.getByRole('navigation', { name: 'Szenen' }).getByRole('button', { name: '1 · Das Lager' }).click();
  await expect(page.locator('.editor-side').getByText('2 · Rotfurt')).toBeVisible();
  await page.screenshot({ path: 'e2e/out/m2-szene.png', fullPage: true });

  // NSC
  await page.getByRole('tab', { name: 'NSCs' }).click();
  await page.getByRole('button', { name: '+ NSC anlegen' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Bogdan');
  await page.getByLabel('Rolle').fill('Dorfvorsteher');
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();

  // Quest ohne Ziel → Prüfung meldet es; SL-Entscheid schaltet ab
  await page.getByRole('tab', { name: 'Quests' }).click();
  await page.getByRole('button', { name: '+ Quest anlegen' }).click();
  await page.getByLabel('Titel').fill('Die Mittagsfrau');
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();
  await page.getByRole('tab', { name: 'Prüfung' }).click();
  await expect(page.getByText('Quest „Die Mittagsfrau“ hat noch kein Ziel.')).toBeVisible();
  await page.getByLabel(/Begründung: Quest/).fill('Ziele kommen am Abend');
  await page.getByRole('button', { name: 'Als SL entscheiden' }).click();
  await expect(page.getByText('Keine Hinweise. Das Abenteuer ist vollständig verknüpft.')).toBeVisible();

  // Begegnung
  await nav.getByRole('button', { name: 'Begegnungen' }).click();
  await page.getByRole('button', { name: '+ Begegnung anlegen' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Überfall am Lager');
  await page.getByRole('searchbox', { name: 'Gegner aus der Bibliothek' }).fill('Räub');
  await page.getByRole('option', { name: /Räuber/ }).getByRole('button').click();
  await page.getByLabel('Räuber Anzahl').fill('2');
  await expect(page.getByText('2× Räuber')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'TEst' })).toBeVisible();
  await page.screenshot({ path: 'e2e/out/m2-begegnung.png', fullPage: true });
  await page.getByRole('button', { name: 'Kampf am Spieltisch starten' }).click();

  // Spieltisch: Szene, Probe, Kampf
  await expect(page.getByText(/Sitzung läuft/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Das Lager' })).toBeVisible();
  await page.getByRole('button', { name: /Sinnesschärfe · KL\/IN\/IN · −1/ }).click();
  await page.getByLabel('Wurf 1 (KL)').fill('5');
  await page.getByLabel('Wurf 2 (IN)').fill('7');
  await page.getByLabel('Wurf 3 (IN)').fill('3');
  await expect(page.locator('.probe-ergebnis')).toContainText('Gelungen');
  await page.getByRole('button', { name: 'Ins Protokoll' }).click();

  const kampf = page.locator('aside.kampf');
  await expect(kampf.getByText('Kampf · Runde 1')).toBeVisible();
  await expect(kampf.getByRole('button', { name: 'Räuber 1', exact: true })).toBeVisible();
  await kampf.getByLabel('INI TEst').fill('14');
  await kampf.getByLabel('INI Räuber 1').fill('16');
  await kampf.getByLabel('INI Räuber 2').fill('9');
  await expect(kampf.locator('li.kaempfer').first()).toContainText('Räuber 1');
  await kampf.getByRole('button', { name: 'Erste Runde beginnen' }).click();
  await expect(kampf.locator('li.kaempfer.dran')).toContainText('Räuber 1');
  await kampf.getByRole('button', { name: 'Räuber 1', exact: true }).click();
  await kampf.getByLabel('TP Räuber 1').fill('8');
  await kampf.getByRole('button', { name: 'Treffer' }).click();
  await expect(kampf.getByText('8 TP − RS 1 → 7 SP')).toBeVisible();
  await expect(kampf.getByText('LeP 23/30')).toBeVisible();
  await kampf.getByRole('button', { name: 'Nächster Zug' }).click();
  await expect(kampf.locator('li.kaempfer.dran')).toContainText('TEst');
  await page.screenshot({ path: 'e2e/out/m2-spieltisch.png', fullPage: true });

  // Weiter zur nächsten Szene, Schnellnotiz per Taste N
  await page.getByRole('button', { name: '2 · Rotfurt' }).click();
  await expect(page.getByRole('heading', { name: 'Rotfurt' })).toBeVisible();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('n');
  await page.keyboard.type('Helden haben den Boten durchschaut');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Schnellnotiz (N)')).toHaveValue('');

  // Druckansicht des Abenteuers mit Gegnerkarten
  await nav.getByRole('button', { name: 'Abenteuer', exact: true }).click();
  await page.getByRole('button', { name: 'Drucken …' }).click();
  const druck = page.getByRole('dialog', { name: 'Abend 1: Die Prüfung' });
  await expect(druck.getByRole('heading', { name: '1 · Das Lager' })).toBeVisible();
  await expect(druck.getByText('Der Bote lügt über seinen Auftraggeber.')).toBeVisible();
  await expect(druck.locator('.gegner-karte').getByRole('heading', { name: /Räuber/ })).toBeVisible();
  await druck.getByLabel('Geheimes mitdrucken').uncheck();
  await expect(druck.getByText('Der Bote lügt über seinen Auftraggeber.')).toHaveCount(0);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: 'e2e/out/m2-abenteuer-druck.pdf', format: 'A4' });
  await page.emulateMedia({ media: 'screen' });
  await page.screenshot({ path: 'e2e/out/m3-druckansicht.png', fullPage: false });
  await druck.getByRole('button', { name: 'Schließen' }).click();
  await expect(druck).toHaveCount(0);
  // Alles auf dem Server, bevor das Gerät zugeklappt wird
  await expect(nav.getByText('Alles abgeglichen')).toBeVisible({ timeout: 30_000 });
});
