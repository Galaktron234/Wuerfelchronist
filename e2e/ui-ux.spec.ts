import AxeBuilder from '@axe-core/playwright';
import { expect, request, test, type Page } from '@playwright/test';
import { offlineOrigin } from './fixtures/offline-origin';
import { abenteuerAnlegen, bereichOeffnen } from './abenteuer-kontext';

const BASE = process.env.WUERFELCHRONIST_UI_TEST_URL ?? 'http://127.0.0.1:3001';
const PASSWORD = 'ui-test-private-2026';
const ADMIN = 'ui-review-admin';
// This suite creates disposable accounts and must never target the family VPS.
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(BASE).hostname)) throw new Error('UI tests require a disposable loopback test server.');

async function createAccount() {
  const api = await request.newContext({ baseURL: BASE });
  try {
    const setup = await api.get('/api/setup');
    if ((await setup.json()).needsSetup) {
      expect((await api.post('/api/setup', { data: { username: ADMIN, displayName: 'UI-Prüfung', password: PASSWORD } })).ok()).toBe(true);
    }
    expect((await api.post('/api/auth/login', { data: { username: ADMIN, password: PASSWORD } })).ok()).toBe(true);
    const username = `ui-${crypto.randomUUID().slice(0, 12)}`;
    expect((await api.post('/api/users', { data: { username, displayName: 'Prüfkonto', password: PASSWORD } })).ok()).toBe(true);
    return username;
  } finally { await api.dispose(); }
}

async function login(page: Page, username: string, url = BASE) {
  await page.goto(url);
  await page.getByLabel('Benutzername').fill(username);
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kampagnen und Abenteuer' })).toBeVisible();
}
const theme = (page: Page, id: string) => expect(page.locator('html')).toHaveAttribute('data-theme', id);
const savedAppearance = (page: Page) => expect(page.locator('.appearance-status')).toContainText('Darstellung mit deinem Konto abgeglichen.');
const settled = (page: Page) => expect(page.getByRole('main')).not.toHaveAttribute('aria-busy', 'true');

test('Theme bleibt bei Refresh, Navigation und parallelen Tabs korrekt; Abenteuer überschreibt nur auf Wunsch', async ({ page, context }) => {
  await login(page, await createAccount());
  await abenteuerAnlegen(page, 'Falkenwacht', 'dnd2024', 'Die alte Zollstation');
  await bereichOeffnen(page, 'Einstellungen');
  await page.getByRole('radio', { name: /Abendlicht/ }).check();
  await savedAppearance(page);
  await theme(page, 'duester');
  const settings = page.url();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  expect(page.url()).toBe(settings);
  await theme(page, 'duester');
  await bereichOeffnen(page, 'Bibliothek');
  await theme(page, 'duester');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  const other = await context.newPage();
  await other.goto(settings);
  await expect(other.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
  await theme(other, 'duester');
  await page.getByRole('radio', { name: /Pergament/ }).check();
  await theme(other, 'aventurien');
  await savedAppearance(page);
  await bereichOeffnen(page, 'Abenteuer');
  await expect(page.getByRole('button', { name: 'Abenteuer wechseln' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Einstellungen' }).click();
  await expect(page.getByRole('radio', { name: /Kontotheme/ })).toBeChecked();
  await page.getByRole('radio', { name: 'Abendlicht', exact: true }).check();
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();
  await theme(page, 'duester');
  await theme(other, 'aventurien');
  await bereichOeffnen(page, 'Bibliothek');
  await theme(page, 'duester');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible();
  await theme(page, 'duester');
  await bereichOeffnen(page, 'Einstellungen');
  await savedAppearance(page);
  await theme(page, 'aventurien');
  await expect(page.getByRole('radio', { name: /Pergament/ })).toBeChecked();
  await bereichOeffnen(page, 'Abenteuer');
  await page.getByRole('radio', { name: /Kontotheme/ }).check();
  await theme(page, 'aventurien');
  await other.close();
});

test('Konkrete Seiten und Entwürfe bleiben erhalten; Filter und frischer Einstieg werden zurückgesetzt', async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  await login(page, await createAccount());
  await abenteuerAnlegen(page, 'Nordstraße', 'dnd2024', 'Am Stadttor');
  await page.getByRole('button', { name: '+ Szene anlegen' }).click();
  await page.getByLabel('Titel', { exact: true }).fill('Das Tor von Hirschfurt');
  const scene = page.url();
  await page.reload();
  await expect(page.getByLabel('Titel', { exact: true })).toHaveValue('Das Tor von Hirschfurt');
  expect(page.url()).toBe(scene);
  await bereichOeffnen(page, 'Bibliothek');
  await page.getByRole('searchbox').fill('Goblin Warrior');
  await page.getByRole('button', { name: 'Goblin Warrior', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Goblin Warrior', exact: true })).toBeVisible();
  await settled(page);
  const entry = page.url();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Goblin Warrior', exact: true })).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveValue('');
  expect(page.url()).toBe(entry);
  await bereichOeffnen(page, 'Logbuch');
  await page.getByRole('tab', { name: 'Kampagnen-Chronik' }).click();
  await settled(page);
  const chronicle = page.url();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Kampagnen-Chronik' })).toHaveAttribute('aria-selected', 'true');
  expect(page.url()).toBe(chronicle);
  await bereichOeffnen(page, 'Bibliothek');
  await expect(page.getByRole('heading', { name: 'Goblin Warrior', exact: true })).toBeVisible();
  await bereichOeffnen(page, 'Kampagnen & Abenteuer');
  await page.getByRole('button', { name: 'Neue Kampagne', exact: true }).click();
  await page.getByLabel('Neue Kampagne', { exact: true }).fill('Noch nicht angelegte Kampagne');
  await page.reload();
  await page.getByRole('button', { name: 'Neue Kampagne', exact: true }).click();
  await expect(page.getByLabel('Neue Kampagne', { exact: true })).toHaveValue('Noch nicht angelegte Kampagne');
  await page.goto(BASE);
  await expect(page.getByRole('heading', { name: 'Kampagnen und Abenteuer' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('#/uebersicht');
});

test('Darstellung folgt dem Konto auf weiteren Geräten, übersteht Offline-Reload und bleibt von anderen Konten getrennt', async ({ page, browser, browserName }) => {
  const account = await createAccount();
  const secondDevice = await browser.newContext();
  const gateway = browserName === 'webkit' ? await offlineOrigin(BASE) : undefined;
  try {
    await login(page, account, gateway?.url);
    await bereichOeffnen(page, 'Einstellungen');
    await page.getByRole('radio', { name: /Abendlicht/ }).check();
    await savedAppearance(page);
    const second = await secondDevice.newPage();
    await login(second, account);
    await bereichOeffnen(second, 'Einstellungen');
    await savedAppearance(second);
    await theme(second, 'duester');
    await page.bringToFront();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    });
    const settings = page.url();
    if (gateway) gateway.disconnect();
    else await page.context().setOffline(true);
    expect(await page.evaluate(async () => {
      try { await fetch('/api/health', { cache: 'no-store' }); return false; }
      catch { return true; }
    })).toBe(true);
    await page.getByRole('radio', { name: /Pergament/ }).check();
    const documentStart = await page.evaluate(() => performance.timeOrigin);
    await page.reload();
    expect(await page.evaluate(() => performance.timeOrigin)).not.toBe(documentStart);
    expect(page.url()).toBe(settings);
    await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
    await theme(page, 'aventurien');
    if (gateway) {
      gateway.reconnect();
      await page.reload();
    } else await page.context().setOffline(false);
    await savedAppearance(page);
    await second.reload();
    await savedAppearance(second);
    await theme(second, 'aventurien');
    await page.getByRole('radio', { name: /Abendlicht/ }).check();
    await savedAppearance(page);
    const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
    const menu = nav.getByRole('button', { name: 'Bereiche' });
    if (await menu.isVisible() && await menu.getAttribute('aria-expanded') !== 'true') await menu.click();
    await nav.getByRole('button', { name: 'Abmelden', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
    await login(page, await createAccount(), gateway?.url);
    await bereichOeffnen(page, 'Einstellungen');
    await savedAppearance(page);
    await theme(page, 'aventurien');
    await expect(page.getByRole('radio', { name: /Pergament/ })).toBeChecked();
  } finally { await Promise.all([secondDevice.close(), gateway?.close()]); }
});

test('Desktop und Tablet: beide Themes, sichtbare Aktionen, kein Seitenüberlauf und zugängliche Hauptbereiche', async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await login(page, await createAccount());
  await abenteuerAnlegen(page, 'Fährwacht', 'dsa5', 'Am Fluss');
  const sceneTitle = 'Die Fähre am alten Zollhaus';
  const sessionTitle = 'Am nördlichen Flussufer';
  const summary = 'Die Gruppe erreicht das Zollhaus. Die Fährfrau wartet auf die Rückkehr ihres Bruders.';
  await page.getByRole('button', { name: '+ Szene anlegen' }).click();
  await page.getByLabel('Titel', { exact: true }).fill(sceneTitle);
  await page.getByLabel('Ort', { exact: true }).fill('Nordufer der Fährwacht');
  await page.getByLabel('Vorlesetext').fill('Zwischen den Weiden liegt eine leere Fähre. Am Zollhaus brennt noch Licht.');
  await page.getByLabel('Was passiert').fill('Die Fährfrau berichtet von Spuren am gegenüberliegenden Ufer.');
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();

  await bereichOeffnen(page, 'Bibliothek');
  await page.getByRole('combobox', { name: 'Kategorie', exact: true }).selectOption('zauber');
  await page.getByRole('searchbox').fill('adlerauge');
  await page.getByRole('button', { name: /Adlerauge/ }).first().click();
  await expect(page.getByRole('heading', { name: /Adlerauge/, level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Wirkung', exact: true })).toBeVisible();

  await bereichOeffnen(page, 'Spieltisch');
  await page.getByRole('button', { name: 'Spielabend beginnen', exact: true }).click();
  await expect(page.getByRole('heading', { name: sceneTitle, exact: true })).toBeVisible();
  await page.getByLabel('Schnellnotiz (N)').fill('Die Fährfrau heißt Selinde.');
  await page.getByRole('button', { name: 'Notieren', exact: true }).click();
  await expect(page.getByLabel('Schnellnotiz (N)')).toHaveValue('');
  await page.getByRole('button', { name: 'Spielabend beenden', exact: true }).click();
  await page.getByRole('button', { name: 'Spielabend beenden', exact: true }).click();
  const titleField = page.getByRole('textbox', { name: 'Titel des Spielabends', exact: true });
  const summaryField = page.getByRole('textbox', { name: 'Zusammenfassung', exact: true });
  await titleField.fill(sessionTitle);
  await summaryField.fill(summary);
  await expect(page.getByText('Automatisch gespeichert')).toBeVisible();

  for (const [mode, id] of [['Pergament', 'aventurien'], ['Abendlicht', 'duester']] as const) {
    await bereichOeffnen(page, 'Einstellungen');
    await page.getByRole('radio', { name: new RegExp(mode) }).check();
    await theme(page, id);
    for (const width of [1440, 1024, 768]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const section of ['Abenteuer', 'Bibliothek', 'Logbuch', 'Würfelkamera'] as const) {
        await bereichOeffnen(page, section);
        await settled(page);
        // Router completion does not mean that child IndexedDB/API queries are ready.
        if (section === 'Abenteuer') await expect(page.getByLabel('Titel', { exact: true })).toHaveValue(sceneTitle);
        if (section === 'Bibliothek') {
          await expect(page.getByRole('heading', { name: /Adlerauge/, level: 2 })).toBeVisible();
          await expect(page.getByRole('heading', { name: 'Wirkung', exact: true })).toBeVisible();
        }
        if (section === 'Logbuch') {
          await expect(titleField).toHaveValue(sessionTitle);
          await expect(summaryField).toHaveValue(summary);
        }
        if (section === 'Würfelkamera') await expect(page.getByRole('button', { name: 'Kamera starten', exact: true })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${mode}/${width}/${section}: horizontal overflow`).toBe(true);
        if (width === 768) {
          const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
          expect(audit.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'), `${mode}/${section}: accessibility`).toEqual([]);
        }
        if (width !== 1024) await page.screenshot({ path: testInfo.outputPath(`${id}-${width}-${section.toLowerCase()}.png`), fullPage: true });
      }
    }
  }
});

test('Navigation, Abstände und Ausrichtung in Übersicht, Sicherung und Begegnungen', async ({ page }) => {
  await login(page, await createAccount());
  const nav = page.getByRole('navigation', { name: 'Hauptnavigation' });
  await expect(nav.locator('.workspace-context')).toHaveCount(0);
  await abenteuerAnlegen(page, 'Am Fluss', 'dsa5', 'Zollbrücke');
  await bereichOeffnen(page, 'Kampagnen & Abenteuer');
  const action = page.getByRole('button', { name: 'Neues Abenteuer', exact: true });
  const measure = () => action.evaluate((el) => {
    const css = getComputedStyle(el);
    const { width, height } = el.getBoundingClientRect();
    return [css.paddingLeft, css.paddingRight, css.paddingTop, css.paddingBottom, width, height];
  });
  await action.waitFor();
  await page.evaluate(async () => { await document.fonts.ready; });
  const before = await measure();
  expect(before[0]).toBe(before[1]);
  expect(parseFloat(String(before[0]))).toBeGreaterThanOrEqual(12);
  await action.hover();
  expect(await measure()).toEqual(before);
  await bereichOeffnen(page, 'Einstellungen');
  const backup = page.locator('.backup-actions');
  await expect(backup).toBeVisible();
  expect(await backup.evaluate((el) => {
    const a = el.querySelector('button')!.getBoundingClientRect();
    const b = el.querySelector('input')!.getBoundingClientRect();
    return Math.max(Math.abs(a.top - b.top), Math.abs(a.bottom - b.bottom));
  })).toBeLessThanOrEqual(1);
  await bereichOeffnen(page, 'Begegnungen');
  const empty = page.locator('.arbeit > p.panel');
  await expect(empty).toBeVisible();
  expect(await empty.evaluate((el) => Math.abs(el.getBoundingClientRect().top -
    el.parentElement!.querySelector('nav')!.getBoundingClientRect().top))).toBeLessThanOrEqual(1);
  await bereichOeffnen(page, 'Helden');
  await expect(page.getByRole('heading', { name: 'Helden' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('tablist')).toHaveCount(0);
  await expect(page.getByRole('main').getByText(/Würfelkamera/)).toHaveCount(0);
  const menu = nav.getByRole('button', { name: 'Bereiche' });
  if (await menu.isVisible()) await menu.click();
  const group = nav.getByRole('button', { name: 'Vorbereitung' });
  await expect(group).toHaveAttribute('aria-expanded', 'true');
  await group.click();
  await bereichOeffnen(page, 'Abenteuer');
  await page.getByRole('tab', { name: 'Quests' }).click();
  await expect(page.getByRole('tab', { name: 'Quests' })).toHaveAttribute('aria-selected', 'true');
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Quests' })).toHaveAttribute('aria-selected', 'true');
  if (await menu.isVisible()) await menu.click();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await group.click();
  await expect(nav.getByRole('link', { name: 'Helden', exact: true })).toBeVisible();
});
