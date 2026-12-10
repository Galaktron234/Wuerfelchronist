import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { bereichOeffnen } from './abenteuer-kontext';

/**
 * Abnahme M4: je ein Testabenteuer für DSA5 und D&D 2024 mit 5 Szenen, 4 NSCs und
 * 3 Begegnungen, komplett über die Oberfläche angelegt. Die exportierten Dateien
 * liegen als Beispielabenteuer in apps/web/public/beispiele/ und lassen sich in der
 * App mit einem Klick laden.
 */

const BASE = process.env.WUERFELCHRONIST_URL ?? 'http://127.0.0.1:3000';
const ZIEL = process.env.WUERFELCHRONIST_BEISPIELE ?? 'e2e/out/beispiele';

async function anmelden(page: Page) {
  await page.goto(BASE);
  const setup = page.getByRole('heading', { name: 'Einrichten' });
  await expect(setup.or(page.getByRole('heading', { name: 'Anmelden' }))).toBeVisible();
  await page.getByLabel('Benutzername').fill('galak');
  if (await setup.isVisible()) {
    await page.getByLabel('Anzeigename').fill('Galak');
    await page.getByLabel('Passwort').fill('geheim-1234');
    await page.getByRole('button', { name: /Einrichten|Konto anlegen/ }).click();
  } else {
    await page.getByLabel('Passwort').fill('geheim-1234');
    await page.getByRole('button', { name: 'Anmelden' }).click();
  }
  await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Hauptnavigation' });
const gespeichert = (page: Page) => expect(page.getByText('Automatisch gespeichert').first()).toBeVisible();

async function abenteuerAnlegen(page: Page, kampagne: string, system: 'dsa5' | 'dnd2024', titel: string) {
  await nav(page).getByRole('button', { name: /Kein Abenteuer gewählt|Abenteuer/ }).first().click();
  const wechseln = page.getByRole('button', { name: 'Abenteuer wechseln' });
  if (await wechseln.isVisible()) await wechseln.click();
  await page.getByRole('button', { name: 'Neue Kampagne', exact: true }).click();
  await page.getByLabel('Neue Kampagne').fill(kampagne);
  await page.getByLabel('Regelsystem').selectOption(system);
  await page.getByRole('button', { name: 'Anlegen' }).first().click();
  const k = page.getByRole('region', { name: kampagne });
  await k.getByRole('button', { name: 'Neues Abenteuer', exact: true }).click();
  await k.getByLabel('Neues Abenteuer').fill(titel);
  await k.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByRole('heading', { name: titel })).toBeVisible();
}

interface Szene {
  titel: string;
  ort: string;
  vorlesen: string;
  passiert: string;
  geheim?: string;
  haengt?: string;
  belohnung?: string;
  probe: (page: Page) => Promise<void>;
  ende?: boolean;
}

async function szenenAnlegen(page: Page, szenen: Szene[]) {
  await page.getByRole('tab', { name: 'Szenen' }).click();
  for (const s of szenen) {
    await page.getByRole('button', { name: '+ Szene anlegen' }).click();
    await page.getByLabel('Titel').fill(s.titel);
    await page.getByLabel('Ort', { exact: true }).fill(s.ort);
    await page.getByLabel('Vorlesetext').fill(s.vorlesen);
    await page.getByLabel('Was passiert').fill(s.passiert);
    if (s.haengt) await page.getByLabel('Wenn es hängt').fill(s.haengt);
    if (s.geheim) await page.getByLabel('Geheim · nur SL').fill(s.geheim);
    if (s.belohnung) await page.getByLabel('Belohnung').fill(s.belohnung);
    await s.probe(page);
    if (s.ende) await page.getByLabel('Letzte Szene (braucht keinen Ausgang)').check();
    await gespeichert(page);
  }
}

async function dsaProbe(page: Page, talent: string, mod: string) {
  await page.getByRole('searchbox', { name: 'Talent' }).fill(talent);
  await page.getByRole('option', { name: new RegExp(`^${talent}`) }).first().getByRole('button').click();
  await page.getByLabel('Mod.', { exact: true }).fill(mod);
  await page.getByRole('button', { name: 'Probe hinzufügen' }).click();
}

async function dndProbe(page: Page, fertigkeit: string, sg: string) {
  await page.getByLabel('Art').selectOption('fertigkeit');
  await page.getByRole('combobox', { name: 'Fertigkeit', exact: true }).selectOption(fertigkeit);
  await page.getByRole('spinbutton', { name: 'SG' }).fill(sg);
  await page.getByRole('button', { name: 'Probe hinzufügen' }).click();
}

interface Nsc { name: string; rolle: string; beschreibung: string; geheim?: string; werte?: string }

async function nscsAnlegen(page: Page, nscs: Nsc[]) {
  await page.getByRole('tab', { name: 'NSCs' }).click();
  for (const n of nscs) {
    await page.getByRole('button', { name: '+ NSC anlegen' }).click();
    await page.getByLabel('Name', { exact: true }).fill(n.name);
    await page.getByLabel('Rolle').fill(n.rolle);
    await page.getByLabel('Beschreibung').fill(n.beschreibung);
    if (n.geheim) await page.getByLabel('Geheim · nur SL').fill(n.geheim);
    if (n.werte) {
      await page.getByRole('searchbox', { name: 'Werte aus der Bibliothek' }).fill(n.werte);
      await page.getByRole('option', { name: new RegExp(n.werte) }).first().getByRole('button').click();
    }
    await gespeichert(page);
  }
}

interface Begegnung { name: string; szene: string; gegner: [string, number][]; taktik: string }

async function begegnungenAnlegen(page: Page, liste: Begegnung[]) {
  await bereichOeffnen(page, 'Begegnungen');
  for (const b of liste) {
    await page.getByRole('button', { name: '+ Begegnung anlegen' }).click();
    await page.getByLabel('Name', { exact: true }).fill(b.name);
    await page.getByRole('combobox', { name: /^Szene/ }).selectOption({ label: b.szene });
    for (const [gegner, anzahl] of b.gegner) {
      await page.getByRole('searchbox', { name: 'Gegner aus der Bibliothek' }).fill(gegner);
      await page.getByRole('option', { name: new RegExp(`^${gegner}`) }).first().getByRole('button').click();
      await page.getByLabel(`${gegner} Anzahl`).fill(String(anzahl));
    }
    await page.getByLabel('Taktik und Notizen').fill(b.taktik);
    await gespeichert(page);
  }
}

async function pruefenUndExportieren(page: Page, kampagne: string, titel: string, datei: string) {
  await nav(page).getByRole('button', { name: new RegExp(kampagne) }).first().click();
  await page.getByRole('tab', { name: 'Prüfung' }).click();
  await expect(page.getByText('Keine Hinweise. Das Abenteuer ist vollständig verknüpft.')).toBeVisible();
  await expect(nav(page).getByText('Alles abgeglichen')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Abenteuer wechseln' }).click();
  const zeile = page.getByRole('region', { name: kampagne }).getByRole('listitem').filter({ hasText: titel });
  const [download] = await Promise.all([page.waitForEvent('download'), zeile.getByRole('button', { name: 'Exportieren' }).click()]);
  mkdirSync(ZIEL, { recursive: true });
  await download.saveAs(`${ZIEL}/${datei}`);
}

test('M4: Testabenteuer DSA5 über die Oberfläche anlegen', async ({ page }) => {
  test.setTimeout(150_000);
  await anmelden(page);

  const K = 'Beispiel: Das Schwarze Auge';
  const T = 'Der Spuk von Wolfsfurt';
  await abenteuerAnlegen(page, K, 'dsa5', T);

  // Gegner für die Begegnungen als Werteblöcke in die Bibliothek
  await bereichOeffnen(page, 'Bibliothek');
  for (const [block, quelle] of [
    ['Waldwolf\nMU 12 KL 2 IN 13 CH 8 FF 4 GE 13 KO 13 KK 12\nLeP 23 AsP – KaP – INI 13+1W6\nVW 7 SK 0 ZK 1 GS 10\nBiss: AT 12 PA – TP 1W6+2 RW kurz\nRS/BE 1/0\nTypus: Tier', 'Beispielabenteuer'],
    ['Wegelagerer\nMU 12 KL 10 IN 12 CH 10 FF 12 GE 13 KO 12 KK 13\nLeP 30 AsP – KaP – INI 13+1W6\nVW 6 SK 1 ZK 1 GS 8\nSäbel: AT 13 PA 7 TP 1W6+3 RW mittel\nRS/BE 1/0\nTypus: Kulturschaffender', 'Beispielabenteuer'],
    ['Höhlenspinne\nMU 14 KL 1 IN 12 CH 6 FF 10 GE 14 KO 14 KK 13\nLeP 35 AsP – KaP – INI 14+1W6\nVW 6 SK 3 ZK 3 GS 6\nBiss: AT 13 PA – TP 1W6+4 RW kurz\nRS/BE 2/0\nTypus: Tier', 'Beispielabenteuer'],
  ] as const) {
    if (!(await page.getByLabel('Kopierter Text').isVisible())) await page.getByRole('button', { name: 'Werteblock einfügen' }).click();
    await page.getByLabel('Kopierter Text').fill(block);
    await page.getByRole('button', { name: 'Werte erkennen' }).click();
    await page.getByLabel('Quelle (Buch oder Webseite)').fill(quelle);
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.getByText('Gespeichert.')).toBeVisible();
  }

  await nav(page).getByRole('button', { name: 'Abenteuer', exact: true }).click();
  await nscsAnlegen(page, [
    { name: 'Vogt Ulfried', rolle: 'Auftraggeber', beschreibung: 'Grauer Bart, müde Augen, hält Wolfsfurt mit Mühe zusammen.', geheim: 'Hat Schulden beim Müller und schweigt deshalb über die Diebstähle.' },
    { name: 'Alrike', rolle: 'Kräuterfrau am Waldrand', beschreibung: 'Spricht in Rätseln, kennt jeden Pfad im Wald.', geheim: 'Sie hat das „Heulen“ selbst erfunden, um Leute vom Wald fernzuhalten.' },
    { name: 'Müller Jost', rolle: 'Zeuge', beschreibung: 'Ängstlich, mehlbestäubt, redet viel.' },
    { name: 'Grimwald', rolle: 'Anführer der Wegelagerer', beschreibung: 'Narbe über dem Auge, erstaunlich höflich.', werte: 'Wegelagerer' },
  ]);
  await szenenAnlegen(page, [
    {
      titel: 'Ankunft in Wolfsfurt', ort: 'Dorfplatz von Wolfsfurt',
      vorlesen: 'Nebel liegt über den Strohdächern. Aus dem Wald dringt ein fernes Heulen, und die Dorfbewohner schließen hastig ihre Läden.',
      passiert: '@Vogt Ulfried empfängt die Helden und bittet um Hilfe: Seit Wochen verschwinden Vorräte, und nachts heult etwas im Wald.',
      haengt: 'Ein Kind zeigt auf frische Pfotenabdrücke am Brunnen.', probe: (p) => dsaProbe(p, 'Sinnesschärfe', '0'),
    },
    {
      titel: 'Die Mühle am Bach', ort: 'Wassermühle',
      vorlesen: 'Das Mühlrad steht still. Mehlsäcke liegen aufgeschlitzt im Schlamm.',
      passiert: '@Müller Jost schwört, er habe einen riesigen Wolf gesehen. Die Spuren führen jedoch zu Stiefeln.',
      geheim: 'Die Wegelagerer tarnen ihre Diebstähle mit Wolfsfellen.', probe: (p) => dsaProbe(p, 'Fährtensuchen', '-1'),
    },
    {
      titel: 'Die Kräuterfrau', ort: 'Hütte am Waldrand',
      vorlesen: 'Rauch steigt aus einer windschiefen Hütte. Überall hängen Kräuterbündel.',
      passiert: '@Alrike weiß, wo die Diebe lagern, verrät es aber nur gegen einen Gefallen.',
      probe: (p) => dsaProbe(p, 'Menschenkenntnis', '-2'),
    },
    {
      titel: 'Der Hohlweg', ort: 'Hohlweg im Wald',
      vorlesen: 'Wurzeln ragen aus den Böschungen. Plötzlich knackt es links und rechts im Unterholz.',
      passiert: 'Hinterhalt: Wölfe oder Wegelagerer, je nachdem, wie laut die Helden waren.',
      probe: (p) => dsaProbe(p, 'Verbergen', '0'),
    },
    {
      titel: 'Die Höhle unter der Eiche', ort: 'Höhle',
      vorlesen: 'Zwischen den Wurzeln einer alten Eiche öffnet sich ein dunkler Spalt. Es riecht nach Rauch und Moder.',
      passiert: '@Grimwald und seine Leute hausen hier. Tiefer in der Höhle lauert eine Spinne, die auch die Räuber fürchten.',
      belohnung: 'Die gestohlenen Vorräte, 30 Silbertaler vom Vogt, 20 AP.', ende: true,
      probe: (p) => dsaProbe(p, 'Klettern', '-1'),
    },
  ]);
  await begegnungenAnlegen(page, [
    { name: 'Wölfe im Nebel', szene: '4 · Der Hohlweg', gegner: [['Waldwolf', 3]], taktik: 'Die Wölfe greifen das schwächste Ziel an und fliehen, wenn zwei von ihnen fallen.' },
    { name: 'Überfall im Hohlweg', szene: '4 · Der Hohlweg', gegner: [['Wegelagerer', 3]], taktik: 'Zwei halten den Weg, einer schießt von der Böschung. Sie ergeben sich, wenn Grimwald es befiehlt.' },
    { name: 'Die Spinne in der Tiefe', szene: '5 · Die Höhle unter der Eiche', gegner: [['Höhlenspinne', 1], ['Wegelagerer', 1]], taktik: 'Die Spinne lässt sich von der Decke fallen. Ein Wegelagerer läuft schreiend davon.' },
  ]);
  await pruefenUndExportieren(page, K, T, 'dsa5-der-spuk-von-wolfsfurt.wuerfelchronist.json');
});

test('M4: Testabenteuer D&D 2024 über die Oberfläche anlegen', async ({ page }) => {
  test.setTimeout(150_000);
  await anmelden(page);
  const K = 'Beispiel: D&D 2024';
  const T = 'Die Mine von Eschental';
  await abenteuerAnlegen(page, K, 'dnd2024', T);
  await nscsAnlegen(page, [
    { name: 'Bürgermeisterin Hedda', rolle: 'Auftraggeberin', beschreibung: 'Resolut, trägt immer einen Hammer am Gürtel.' },
    { name: 'Tamsin Flinkfuß', rolle: 'Halblingsführerin', beschreibung: 'Kennt die alten Stollen, hat aber Angst vor der Dunkelheit.', geheim: 'Sie hat den Goblins den Weg in die Mine verraten, unter Zwang.' },
    { name: 'Bruder Aldric', rolle: 'Priester im Dorf', beschreibung: 'Heilt gegen Spenden, erzählt gern Legenden über die Mine.' },
    { name: 'Krasz', rolle: 'Anführer der Goblins', beschreibung: 'Klein, laut, trägt eine viel zu große Krone.', werte: 'Goblin Boss' },
  ]);
  await szenenAnlegen(page, [
    {
      titel: 'Ein Hilferuf aus Eschental', ort: 'Marktplatz von Eschental',
      vorlesen: 'Die Glocke des Dorfes läutet Sturm. Bergleute stehen mit rußigen Gesichtern um einen leeren Erzkarren.',
      passiert: '@Bürgermeisterin Hedda bittet die Gruppe, die besetzte Mine zurückzuerobern. @Bruder Aldric erzählt von einem alten Grab tief im Berg.',
      probe: (p) => dndProbe(p, 'insight', '12'),
    },
    {
      titel: 'Der Pfad durch den Kiefernwald', ort: 'Bergpfad',
      vorlesen: 'Der Pfad windet sich durch dichten Kiefernwald. Zwischen den Stämmen leuchten gelbe Augen.',
      passiert: '@Tamsin Flinkfuß führt die Gruppe und kennt eine Abkürzung.',
      haengt: 'Ein Wolf heult; die Spur führt direkt zum Mineneingang.', probe: (p) => dndProbe(p, 'survival', '13'),
    },
    {
      titel: 'Der Mineneingang', ort: 'Mineneingang',
      vorlesen: 'Ein Holzgerüst überspannt den Stolleneingang. Darüber kichert jemand.',
      passiert: 'Goblin-Wachen lauern auf dem Gerüst.', geheim: 'Ein lockerer Balken lässt das Gerüst einstürzen.',
      probe: (p) => dndProbe(p, 'perception', '14'),
    },
    {
      titel: 'Die Halle der Loren', ort: 'Haupthalle',
      vorlesen: 'Rostige Loren stehen kreuz und quer. In der Mitte thront ein Goblin auf einem Erzhaufen.',
      passiert: '@Krasz verhandelt, wenn er sich unterlegen fühlt.',
      probe: (p) => dndProbe(p, 'persuasion', '15'),
    },
    {
      titel: 'Das vergessene Grab', ort: 'Grabkammer',
      vorlesen: 'Kalte Luft strömt aus einer aufgebrochenen Steintür. Knochen klappern im Dunkeln.',
      passiert: 'Die Goblins haben das Grab geöffnet und die Toten geweckt.', belohnung: '200 GM vom Dorf, eine silberne Grubenlampe (leuchtet ohne Öl).', ende: true,
      probe: (p) => dndProbe(p, 'religion', '13'),
    },
  ]);
  await begegnungenAnlegen(page, [
    { name: 'Wölfe am Pfad', szene: '2 · Der Pfad durch den Kiefernwald', gegner: [['Wolf', 3]], taktik: 'Rudeltaktik: immer zu zweit an einem Ziel.' },
    { name: 'Goblins am Gerüst', szene: '3 · Der Mineneingang', gegner: [['Goblin Warrior', 4]], taktik: 'Zwei schießen vom Gerüst, zwei greifen an. Fliehen bei der Hälfte der Verluste.' },
    { name: 'Die Wächter des Grabes', szene: '5 · Das vergessene Grab', gegner: [['Skeleton', 4], ['Zombie', 1]], taktik: 'Die Skelette halten Abstand und schießen; der Zombie blockiert die Tür.' },
  ]);
  await pruefenUndExportieren(page, K, T, 'dnd-die-mine-von-eschental.wuerfelchronist.json');
});
