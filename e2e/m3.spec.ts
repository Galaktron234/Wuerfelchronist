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


test('M3: spontan leiten und danach das Logbuch füllen', async ({ page }) => {
  test.setTimeout(120_000);
  await anmelden(page);
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });

  await nav.getByRole('button', { name: /Kein Abenteuer gewählt|Abenteuer/ }).first().click();
  const wechseln = page.getByRole('button', { name: 'Abenteuer wechseln' });
  if (await wechseln.isVisible()) await wechseln.click();
  await page.getByLabel('Neue Kampagne').fill('Gassen von Gareth');
  await page.getByRole('button', { name: 'Anlegen' }).first().click();
  const kampagne = page.getByRole('region', { name: 'Gassen von Gareth' });
  await kampagne.getByLabel('Neues Abenteuer').fill('Ohne Plan');
  await kampagne.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('heading', { name: 'Ohne Plan' })).toBeVisible();

  // Ohne vorbereitete Szene starten: alles entsteht am Tisch
  await nav.getByRole('button', { name: 'Spieltisch' }).click();
  await page.getByRole('button', { name: 'Spielabend beginnen' }).click();
  await expect(page.getByText('Dieses Abenteuer hat noch keine Szene.')).toBeVisible();
  await page.getByLabel('Titel der neuen Szene').fill('Taverne zum Keiler');
  await page.getByRole('button', { name: '+ Spontane Szene' }).click();
  await page.getByLabel('Vorlesetext').fill('Rauch hängt unter der Decke.');
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();
  await page.getByRole('button', { name: '✓ Fertig bearbeitet' }).click();
  await expect(page.getByRole('heading', { name: 'Taverne zum Keiler' })).toBeVisible();
  await expect(page.getByText('Rauch hängt unter der Decke.')).toBeVisible();

  // Freie Probe, danach in die Szene übernehmen
  await page.getByRole('button', { name: '+ Freie Probe' }).click();
  await page.getByRole('searchbox', { name: 'Talent' }).fill('Sinnessch');
  await page.getByRole('option', { name: /Sinnesschärfe/ }).getByRole('button').click();
  await page.getByRole('button', { name: 'Probe hinzufügen' }).click();
  await expect(page.getByText('Probe auf Sinnesschärfe')).toBeVisible();
  await page.getByRole('button', { name: 'In diese Szene übernehmen' }).click();
  await expect(page.getByRole('button', { name: /Sinnesschärfe · KL\/IN\/IN · ±0/ })).toBeVisible();

  // Spontaner NSC
  await page.getByLabel('Spontaner NSC: Name').fill('Wirt Alrik');
  await page.getByLabel('Spontaner NSC: Rolle').fill('Wirt');
  await page.getByRole('button', { name: '+ Neuer NSC' }).click();
  await expect(page.getByText('Wirt Alrik (Wirt)')).toBeVisible();

  // Die Spieler laufen woanders hin
  await page.getByLabel('Titel der neuen Szene').fill('Verfolgung über die Dächer');
  await page.getByRole('button', { name: '+ Spontane Szene' }).click();
  await expect(page.getByRole('button', { name: '✓ Fertig bearbeitet' })).toBeVisible();
  await page.getByRole('button', { name: '✓ Fertig bearbeitet' }).click();
  await expect(page.getByRole('heading', { name: 'Verfolgung über die Dächer' })).toBeVisible();
  await page.getByLabel('Szene wechseln').selectOption({ label: '1 · Taverne zum Keiler' });
  await expect(page.getByRole('button', { name: '2 · Verfolgung über die Dächer' })).toBeVisible();
  await page.getByRole('button', { name: '2 · Verfolgung über die Dächer' }).click();

  // Kampf mit frei eingetragenem Gegner und Kopie
  const kampf = page.locator('aside.kampf');
  await kampf.getByRole('button', { name: 'Kampf beginnen' }).click();
  await kampf.getByLabel('Freier Kämpfer: Name').fill('Schläger');
  await kampf.getByLabel('Freier Kämpfer: LeP').fill('20');
  await kampf.getByLabel('Freier Kämpfer: RS').fill('1');
  await kampf.getByRole('button', { name: 'Hinzufügen' }).last().click();
  await kampf.getByRole('button', { name: 'Schläger', exact: true }).click();
  await kampf.getByRole('button', { name: 'Kopie' }).click();
  await expect(kampf.getByRole('button', { name: 'Schläger 2', exact: true })).toBeVisible();
  await kampf.getByLabel('RS Schläger', { exact: true }).fill('2');
  await expect(kampf.getByText('LeP 20/20 · RS 2')).toBeVisible();

  // Quest entsteht am Tisch
  const quests = page.getByRole('complementary', { name: 'Quests' });
  await quests.getByLabel('Neue Quest').fill('Den Dieb fassen');
  await quests.getByRole('button', { name: 'Hinzufügen' }).click();
  await quests.getByLabel('Neues Ziel Den Dieb fassen').fill('Dieb stellen');
  await quests.getByRole('button', { name: '+' }).click();
  await quests.getByRole('checkbox', { name: 'Dieb stellen' }).check();
  await expect(quests.getByRole('checkbox', { name: 'Dieb stellen' })).toBeChecked();
  await quests.getByLabel('Status Den Dieb fassen').selectOption('erledigt');
  await page.screenshot({ path: 'e2e/out/m3-spieltisch-flexibel.png', fullPage: true });

  // Ende: Logbuch füllen
  await page.getByRole('button', { name: 'Spielabend beenden' }).click();
  await page.getByRole('button', { name: 'Spielabend beenden' }).click();
  await expect(page.getByRole('heading', { name: 'Logbuch' })).toBeVisible();
  const werte = async () => page.locator('.zeitleiste input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  await expect.poll(werte).toContain('Taverne zum Keiler (spontan)');
  expect(await werte()).toEqual(expect.arrayContaining(['Spontaner NSC: Wirt Alrik (Wirt)', 'Neue Quest: Den Dieb fassen', 'Den Dieb fassen: ✓ Dieb stellen', 'Den Dieb fassen: erledigt']));
  await page.getByLabel('Titel des Spielabends').fill('Abend in Gareth');
  await page.getByLabel('Zusammenfassung').fill('Die Helden jagten einen Dieb über die Dächer.');
  await page.getByRole('button', { name: '+ Faden' }).click();
  await page.getByLabel('Offene Fäden für nächstes Mal').fill('Wer war der Auftraggeber?');
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();
  await page.getByRole('button', { name: 'Logbuch abschließen' }).click();
  await expect(page.getByRole('button', { name: 'Wieder bearbeiten' })).toBeVisible();
  await page.screenshot({ path: 'e2e/out/m3-logbuch.png', fullPage: true });

  await page.getByRole('tab', { name: 'Kampagnen-Chronik' }).click();
  await expect(page.getByRole('heading', { name: 'Abend in Gareth' })).toBeVisible();
  await page.getByLabel('Filtern (NSC, Ort, Quest …)').fill('alrik');
  await expect(page.getByRole('heading', { name: 'Abend in Gareth' })).toBeVisible();
  await page.getByLabel('Filtern (NSC, Ort, Quest …)').fill('drache');
  await expect(page.getByText('Nichts gefunden.')).toBeVisible();

  await page.getByRole('button', { name: 'Chronik drucken …' }).click();
  const druck = page.getByRole('dialog', { name: 'Gassen von Gareth · Kampagnen-Chronik' });
  await expect(druck.getByRole('heading', { name: 'Abend in Gareth' })).toBeVisible();
  await expect(druck.getByText('Die Helden jagten einen Dieb über die Dächer.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(druck).toHaveCount(0);
});
