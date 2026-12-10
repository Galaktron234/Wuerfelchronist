import { abenteuerAnlegen, bereichOeffnen } from './abenteuer-kontext';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const BASE = process.env.WUERFELCHRONIST_URL ?? 'http://127.0.0.1:3000';

async function anmelden(page: Page, user = 'galak', pw = 'geheim-1234') {
  await page.goto(BASE);
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await page.getByLabel('Benutzername').fill(user);
  await page.getByLabel('Passwort').fill(pw);
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
}

/** Prüft die Seite mit axe (WCAG 2.1 AA) und meldet schwere Verstöße mit Fundstellen. */
async function barrierefrei(page: Page, bereich: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const schwer = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  const text = schwer.map((v) => `${bereich}: ${v.id} (${v.impact}) ${v.help}\n  ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join('\n  ')}`).join('\n');
  expect(schwer, text).toEqual([]);
}

test('M4: Barrierefreiheit der Hauptbereiche', async ({ page }) => {
  test.setTimeout(180_000);
  await anmelden(page);
  await abenteuerAnlegen(page, 'M4 Barrierefreiheit', 'dsa5', 'Barrierefreiheit');
  for (const [knopf, ueberschrift] of [
    ['Abenteuer', 'Barrierefreiheit'],
    ['Bibliothek', 'Bibliothek'],
    ['Begegnungen', 'Begegnungen'],
    ['Helden', 'Helden'],
    ['Logbuch', 'Logbuch'],
    ['Einstellungen', 'Einstellungen'],
    ['Spieltisch', null],
  ] as const) {
    await bereichOeffnen(page, knopf);
    if (ueberschrift) await expect(page.getByRole('heading', { name: ueberschrift, level: 1 })).toBeVisible();
    await page.waitForTimeout(400);
    await barrierefrei(page, knopf);
  }
});

test('M4: Leistung von Suche und Spieltisch', async ({ page }) => {
  await anmelden(page);
  // Etwa 4.700 Regeleinträge (SRD + Optolith) liegen in der Bibliothek.
  const zeiten: number[] = [];
  for (const [system, q] of [['dsa5', 'adler'], ['dsa5', 'schwert'], ['dnd2024', 'goblin'], ['dnd2024', 'fire'], ['dsa5', 'a']] as const) {
    const t0 = Date.now();
    const r = await page.request.get(`${BASE}/api/library?system=${system}&q=${q}&limit=50`);
    zeiten.push(Date.now() - t0);
    expect(r.ok()).toBe(true);
  }
  zeiten.sort((a, b) => a - b);
  console.log(`Suche: Median ${zeiten[2]} ms, max ${zeiten.at(-1)} ms`);
  expect(zeiten[2]!).toBeLessThan(100);

  await abenteuerAnlegen(page, 'M4 Leistung', 'dnd2024', 'Leistungstest');
  const t0 = Date.now();
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Spieltisch', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Spieltisch', level: 1, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Spielabend beginnen', exact: true })).toBeVisible();
  const cockpit = Date.now() - t0;
  console.log(`Spieltisch: ${cockpit} ms`);
  expect(cockpit).toBeLessThan(1000);

  const t1 = Date.now();
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
  console.log(`Neu laden bis Navigation: ${Date.now() - t1} ms`);
  expect(Date.now() - t1).toBeLessThan(3000);
});

test('M4: Konten und Sicherungen verwalten', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const bea = `bea${Date.now() % 100000}`;
  await anmelden(page);
  await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Einstellungen' }).click();

  const konten = page.getByRole('region', { name: 'Spielleiter-Konten' });
  await konten.getByLabel('Benutzername').fill(bea);
  await konten.getByLabel('Anzeigename').fill('Bea');
  await konten.getByLabel('Startpasswort (mind. 10 Zeichen)').fill('bea-start-123');
  await konten.getByRole('button', { name: 'Konto anlegen' }).click();
  await expect(konten.getByText(`Konto „${bea}“ angelegt.`, { exact: false })).toBeVisible();
  await expect(konten.getByRole('listitem').filter({ hasText: bea })).toBeVisible();

  const sich = page.getByRole('region', { name: 'Sicherungen auf dem Server' });
  await sich.getByRole('button', { name: 'Jetzt sichern' }).click();
  await expect(sich.getByText(/Sicherung wuerfelchronist-.*angelegt/)).toBeVisible();
  await expect(sich.getByRole('link', { name: 'Herunterladen' }).first()).toBeVisible();
  const dl = page.waitForEvent('download');
  await sich.getByRole('link', { name: 'Herunterladen' }).first().click();
  expect((await dl).suggestedFilename()).toMatch(/^wuerfelchronist-.*\.db\.gz$/);
  await page.screenshot({ path: 'e2e/out/m4-einstellungen.png', fullPage: true });

  // Bea meldet sich an, sieht keine Verwaltung und ändert ihr Passwort.
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const p2 = await ctx.newPage();
  await anmelden(p2, bea, 'bea-start-123');
  await p2.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Einstellungen' }).click();
  await expect(p2.getByRole('region', { name: 'Spielleiter-Konten' })).toHaveCount(0);
  const konto = p2.getByRole('region', { name: 'Mein Konto' });
  await konto.getByLabel('Aktuelles Passwort').fill('bea-start-123');
  await konto.getByLabel('Neues Passwort (mind. 10 Zeichen)').fill('bea-eigenes-pw');
  await konto.getByLabel('Neues Passwort wiederholen').fill('bea-eigenes-pw');
  await konto.getByRole('button', { name: 'Passwort ändern' }).click();
  await expect(konto.getByText('Passwort geändert.', { exact: false })).toBeVisible();
  // Bea sieht keine Abenteuer von Galak.
  await p2.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Kampagnen & Abenteuer', exact: true }).click();
  await expect(p2.getByText('Hexerpfade')).toHaveCount(0);
  await ctx.close();
});

test('M4: Beispielabenteuer mit einem Klick laden', async ({ page }) => {
  await anmelden(page);
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await nav.getByRole('button', { name: /Kein Abenteuer gewählt|Abenteuer/ }).first().click();
  const wechseln = page.getByRole('button', { name: 'Abenteuer wechseln' });
  if (await wechseln.isVisible()) await wechseln.click();
  const imp = page.getByRole('region', { name: 'Abenteuer aus Datei importieren' });
  await imp.getByRole('button', { name: 'D&D 2024: Die Mine von Eschental' }).click();
  await expect(imp.getByRole('heading', { name: 'Die Mine von Eschental', level: 3, exact: true })).toBeVisible();
  await imp.getByRole('button', { name: 'Importieren' }).click();
  await expect(page.getByRole('heading', { name: 'Die Mine von Eschental', level: 1, exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Szenen' }).click();
  await expect(page.getByRole('navigation', { name: 'Szenen' }).getByRole('button', { name: /^\d+ · / })).toHaveCount(5);
  await page.getByRole('tab', { name: 'NSCs' }).click();
  await expect(page.getByRole('button', { name: 'Krasz' })).toBeVisible();
});
